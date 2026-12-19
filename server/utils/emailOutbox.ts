import { and, desc, eq, gt, inArray, lt, or, sql } from 'drizzle-orm'
import { db } from '../db'
import { emailOutbox, eventAttendees, events } from '../db/schema'
import * as templates from '../emails/templates'
import type { RenderedEmail } from '../emails/templates'
import { getConfig } from './config'
import { ctx, EmailSendError, sendTransactional, type SenderCategory } from './email'
import { formatEventDate, formatEventLocation } from './eventFormat'
import { logger, scrubText } from './logger'
import { createNotification } from './notifications'

/**
 * File d'envoi durable (P3-11) pour les emails qui ne doivent pas se perdre : rappels d'événement, billets et
 * reçus de paiement, alertes de l'équipe, expiration des demandes de mentorat.
 * - idempotence : clé de déduplication unique en base, et clé d'idempotence Resend à chaque essai ;
 * - un email ne compte comme envoyé qu'après l'accusé de réception de Resend ;
 * - erreurs temporaires (réseau, 429, 5xx) : nouvel essai après 1, 2, 4… minutes (2 h au plus), 8 essais en tout ;
 *   erreurs définitives (adresse invalide, clé refusée…) : échec immédiat, visible dans l'administration ;
 * - plusieurs instances : chaque email est réservé (FOR UPDATE SKIP LOCKED) ; un envoi interrompu par un arrêt
 *   du serveur est repris après 5 minutes, sans double envoi grâce à la clé d'idempotence (gardée 24 h par Resend).
 * Les emails porteurs d'un jeton (vérification, réinitialisation, reprise d'inscription) n'y passent jamais :
 * seuls les gabarits ci-dessous sont acceptés, et la file ne garde que leurs paramètres, pas le HTML.
 */
const OUTBOX_TEMPLATES = {
  eventReminder: { category: 'events', render: (p: Parameters<typeof templates.eventReminderEmail>[1]) => templates.eventReminderEmail(ctx(), p) },
  eventRegistrationConfirmation: { category: 'events', render: (p: Parameters<typeof templates.eventRegistrationEmail>[1]) => templates.eventRegistrationEmail(ctx(), p) },
  donationConfirmation: { category: 'donations', render: (p: Parameters<typeof templates.donationConfirmationEmail>[1]) => templates.donationConfirmationEmail(ctx(), p) },
  mentorshipExpired: { category: 'mentorship', render: (p: Parameters<typeof templates.mentorshipExpiredEmail>[1]) => templates.mentorshipExpiredEmail(ctx(), p) },
  adminAlert: { category: 'admin', render: (p: Parameters<typeof templates.adminAlertEmail>[1]) => templates.adminAlertEmail(ctx(), p) },
} satisfies Record<string, { category: SenderCategory, render: (params: never) => RenderedEmail }>

export type OutboxTemplate = keyof typeof OUTBOX_TEMPLATES
type ParamsOf<T extends OutboxTemplate> = Parameters<(typeof OUTBOX_TEMPLATES)[T]['render']>[0]

export const OUTBOX_MAX_ATTEMPTS = 8
const SEND_LEASE_MS = 5 * 60_000
// Au-delà, un essai précédent au résultat inconnu ne serait plus couvert par l'idempotence Resend (24 h).
const MAX_RETRY_AGE_MS = 20 * 3600_000
const BATCH_SIZE = 50

/** Délai avant le n-ième nouvel essai : 1, 2, 4, 8… minutes, 2 heures au plus. */
export function outboxBackoffMs(attempts: number): number {
  return Math.min(60_000 * 2 ** Math.max(0, attempts - 1), 2 * 3600_000)
}

type Executor = Pick<typeof db, 'insert'>

/** Met un email en file ; `false` s'il y était déjà (même clé de déduplication). */
export async function enqueueEmail<T extends OutboxTemplate>(
  input: { template: T, to: string, params: ParamsOf<T>, dedupeKey?: string },
  executor: Executor = db,
): Promise<boolean> {
  // Échéance fixée par l'horloge de l'application, comme la réservation (`claim`) : le `now()` de PostgreSQL, à la
  // microseconde, serait postérieur à l'heure de l'application, à la milliseconde, et l'email ne serait pas encore dû
  // pour un traitement lancé dans la même milliseconde (envoi immédiat reporté à la tâche suivante).
  const rows = await executor.insert(emailOutbox)
    .values({ template: input.template, recipient: input.to, params: input.params, dedupeKey: input.dedupeKey ?? null, nextAttemptAt: new Date() })
    .onConflictDoNothing({ target: emailOutbox.dedupeKey })
    .returning({ id: emailOutbox.id })
  return rows.length > 0
}

/** Alerte à l'équipe (adresse NUXT_ADMIN_NOTIFICATION_EMAIL), en file. */
export async function enqueueAdminAlert(title: string, message: string, dedupeKey?: string): Promise<boolean> {
  const to = getConfig().email.adminNotificationEmail
  if (!to) {
    logger.warn('email.admin_alert_skipped_no_recipient', { title })
    return false
  }
  return enqueueEmail({ template: 'adminAlert', to, params: { title, message }, dedupeKey })
}

type OutboxRow = typeof emailOutbox.$inferSelect

/** Réserve les emails à envoyer (dus, ou dont l'envoi a été interrompu) : aucune autre instance ne les prendra. */
async function claim(now: Date, limit: number): Promise<OutboxRow[]> {
  // Dates en ISO (UTC), comme les écrit Drizzle dans ces colonnes « timestamp » sans fuseau.
  const at = now.toISOString()
  const leaseUntil = new Date(now.getTime() + SEND_LEASE_MS).toISOString()
  const result = await db.execute(sql`
    UPDATE ${emailOutbox}
    SET status = 'sending', attempts = ${emailOutbox.attempts} + 1, locked_until = ${leaseUntil}::timestamp
    WHERE ${emailOutbox.id} IN (
      SELECT id FROM ${emailOutbox}
      WHERE (status = 'pending' AND next_attempt_at <= ${at}::timestamp) OR (status = 'sending' AND locked_until < ${at}::timestamp)
      ORDER BY next_attempt_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id`)
  const ids = (result.rows as Array<{ id: string }>).map(row => row.id)
  return ids.length ? db.select().from(emailOutbox).where(inArray(emailOutbox.id, ids)) : []
}

/** Met à jour l'email seulement si cette instance le détient toujours (même essai, toujours « sending »). */
const stillOwned = (row: OutboxRow) => and(eq(emailOutbox.id, row.id), eq(emailOutbox.status, 'sending'), eq(emailOutbox.attempts, row.attempts))

export interface OutboxRun { sent: number, retried: number, failed: number }

export async function processEmailOutbox(now = new Date(), limit = BATCH_SIZE): Promise<OutboxRun> {
  const run: OutboxRun = { sent: 0, retried: 0, failed: 0 }
  for (const row of await claim(now, limit)) {
    const definition = OUTBOX_TEMPLATES[row.template as OutboxTemplate]
    if (!definition) {
      await db.update(emailOutbox).set({ status: 'failed', lockedUntil: null, lastError: 'unknown_template' }).where(stillOwned(row))
      run.failed++
      continue
    }
    if (row.attempts > 1 && now.getTime() - row.createdAt.getTime() > MAX_RETRY_AGE_MS) {
      await db.update(emailOutbox).set({ status: 'failed', lockedUntil: null, lastError: 'retry_window_exceeded' }).where(stillOwned(row))
      logger.error('email.outbox_failed', { outboxId: row.id, template: row.template, code: 'retry_window_exceeded' })
      run.failed++
      continue
    }

    try {
      const email = (definition.render as (params: unknown) => RenderedEmail)(row.params)
      const providerId = await sendTransactional(definition.category, row.recipient, email, `capali-outbox-${row.id}`)
      await db.update(emailOutbox)
        .set({ status: 'sent', sentAt: new Date(), providerId: providerId ?? null, lockedUntil: null, lastError: null })
        .where(stillOwned(row))
      run.sent++
    }
    catch (error) {
      const sendError = error instanceof EmailSendError ? error : new EmailSendError((error as Error).message, 'render_error', null, false)
      const lastError = scrubText(`${sendError.code}${sendError.statusCode ? ` (${sendError.statusCode})` : ''}: ${sendError.message}`).slice(0, 500)
      if (sendError.transient && row.attempts < OUTBOX_MAX_ATTEMPTS) {
        await db.update(emailOutbox)
          .set({ status: 'pending', lockedUntil: null, lastError, nextAttemptAt: new Date(now.getTime() + outboxBackoffMs(row.attempts)) })
          .where(stillOwned(row))
        logger.warn('email.outbox_retry', { outboxId: row.id, template: row.template, attempts: row.attempts, code: sendError.code })
        run.retried++
      }
      else {
        await db.update(emailOutbox).set({ status: 'failed', lockedUntil: null, lastError }).where(stillOwned(row))
        logger.error('email.outbox_failed', { outboxId: row.id, template: row.template, attempts: row.attempts, code: sendError.code })
        run.failed++
      }
    }
  }
  if (run.sent || run.retried || run.failed) logger.info('email.outbox_run', { ...run })
  return run
}

/** Envoi immédiat après une mise en file (sans attendre la tâche planifiée) ; un échec reste en file. */
export function kickEmailOutbox(): void {
  void processEmailOutbox().catch(error => logger.error('email.outbox_kick_failed', { error }))
}

/** Rappels 48 h avant chaque événement, pour tous les inscrits confirmés (membres et invités). */
export async function queueEventReminders(now = new Date()): Promise<number> {
  // La fenêtre de 47 à 49 h tolère une exécution manquée ; la clé de déduplication empêche tout doublon.
  const upcoming = await db.select().from(events)
    .where(and(gt(events.eventDate, new Date(now.getTime() + 47 * 3600_000)), lt(events.eventDate, new Date(now.getTime() + 49 * 3600_000))))

  let queued = 0
  for (const evt of upcoming) {
    const attendees = await db.select({ email: eventAttendees.email, userId: eventAttendees.userId }).from(eventAttendees)
      .where(and(eq(eventAttendees.eventId, evt.id), inArray(eventAttendees.paymentStatus, ['paid', 'free'])))
    const params = { eventName: evt.title, date: formatEventDate(evt.eventDate), place: formatEventLocation(evt), eventId: evt.id }
    const members = new Map(attendees.filter(attendee => attendee.userId).map(attendee => [attendee.email.toLowerCase(), attendee.userId!]))
    const remindedMembers: string[] = []
    for (const email of new Set(attendees.map(attendee => attendee.email.toLowerCase()))) {
      // La clé de déduplication de l'email sert aussi à la cloche : rappel ajouté une seule fois par participant.
      if (await enqueueEmail({ template: 'eventReminder', to: email, params, dedupeKey: `event-reminder:${evt.id}:${email}` })) {
        queued++
        const userId = members.get(email)
        if (userId) remindedMembers.push(userId)
      }
    }
    if (remindedMembers.length > 0) await createNotification(remindedMembers, 'event_reminder', { link: `/events/${evt.id}`, params: { title: evt.title.slice(0, 120) } })
  }
  if (queued) logger.info('cron.event_reminders_queued', { count: queued })
  return queued
}

/** Données personnelles : emails envoyés gardés 30 jours, échecs 90 jours (diagnostic). */
export async function purgeEmailOutbox(now = new Date()): Promise<number> {
  const day = 24 * 3600_000
  const deleted = await db.delete(emailOutbox)
    .where(or(
      and(eq(emailOutbox.status, 'sent'), lt(emailOutbox.sentAt, new Date(now.getTime() - 30 * day))),
      and(eq(emailOutbox.status, 'failed'), lt(emailOutbox.createdAt, new Date(now.getTime() - 90 * day))),
    ))
    .returning({ id: emailOutbox.id })
  return deleted.length
}

/** Remet un email en échec dans la file (après correction de la cause : domaine, clé, adresse…). */
export async function retryOutboxEmail(id: string): Promise<boolean> {
  const rows = await db.update(emailOutbox)
    .set({ status: 'pending', attempts: 0, nextAttemptAt: new Date(), lockedUntil: null })
    .where(and(eq(emailOutbox.id, id), eq(emailOutbox.status, 'failed')))
    .returning({ id: emailOutbox.id })
  return rows.length > 0
}

/** Diagnostic pour l'administration : volumes par état, retard de la file, derniers échecs (adresses masquées). */
export async function outboxOverview(now = new Date()) {
  const counts = await db.select({ status: emailOutbox.status, count: sql<number>`count(*)::int` }).from(emailOutbox).groupBy(emailOutbox.status)
  const [oldest] = await db.select({ nextAttemptAt: emailOutbox.nextAttemptAt }).from(emailOutbox)
    .where(eq(emailOutbox.status, 'pending')).orderBy(emailOutbox.nextAttemptAt).limit(1)
  const problems = await db.select({
    id: emailOutbox.id,
    template: emailOutbox.template,
    recipient: emailOutbox.recipient,
    status: emailOutbox.status,
    attempts: emailOutbox.attempts,
    lastError: emailOutbox.lastError,
    nextAttemptAt: emailOutbox.nextAttemptAt,
    createdAt: emailOutbox.createdAt,
  }).from(emailOutbox)
    .where(sql`${emailOutbox.status} = 'failed' OR (${emailOutbox.status} IN ('pending', 'sending') AND ${emailOutbox.attempts} > 0)`)
    .orderBy(desc(emailOutbox.createdAt))
    .limit(50)
  return {
    counts: Object.fromEntries(['pending', 'sending', 'sent', 'failed'].map(status => [status, counts.find(row => row.status === status)?.count ?? 0])),
    oldestPendingMinutes: oldest ? Math.max(0, Math.round((now.getTime() - oldest.nextAttemptAt.getTime()) / 60_000)) : 0,
    problems: problems.map(row => ({ ...row, recipient: scrubText(row.recipient) })),
  }
}
