import { Resend } from 'resend'
import { raw } from '../emails/html'
import * as templates from '../emails/templates'
import type { RenderedEmail } from '../emails/templates'
import { getConfig } from './config'
import { logger } from './logger'
import { oneClickUnsubscribeUrl, unsubscribeUrl, type UnsubscribeKind } from './tokens'

/**
 * Service d'emails unique (Resend). Gabarits : server/emails/templates.ts (valeurs échappées).
 * Les méthodes ne lèvent jamais d'exception : un échec d'envoi est journalisé et renvoie `false`,
 * pour qu'un email raté ne fasse jamais échouer l'action de l'utilisateur.
 */

export type SenderCategory = 'noReply' | 'hello' | 'mentorship' | 'events' | 'donations' | 'admin'

const SENDERS: Record<SenderCategory, { local: string, name: string }> = {
  noReply: { local: 'no-reply', name: 'CAP ALI' },
  hello: { local: 'hello', name: 'CAP ALI' },
  mentorship: { local: 'mentorship', name: 'CAP ALI Mentorat' },
  events: { local: 'events', name: 'CAP ALI Événements' },
  donations: { local: 'donations', name: 'CAP ALI Dons' },
  admin: { local: 'admin', name: 'CAP ALI Admin' },
}

/**
 * Adresse d'expédition par catégorie, sur le domaine de `NUXT_EMAIL_FROM` (qui doit être vérifié chez Resend).
 * Avec l'adresse de test `onboarding@resend.dev`, tout part de cette adresse.
 */
export function senderFor(category: SenderCategory, from = getConfig().email.from): string {
  const domain = from.match(/@([^\s>]+)>?\s*$/)?.[1]
  if (!domain) return from || 'CAP ALI <no-reply@capali.org>'
  if (domain.endsWith('resend.dev')) return from
  const { local, name } = SENDERS[category]
  return `${name} <${local}@${domain}>`
}

export interface OutgoingEmail {
  from: string
  to: string
  subject: string
  html: string
  text: string
  headers?: Record<string, string>
}

export interface SendOptions {
  /** Clé d'idempotence Resend (en-tête Idempotency-Key, gardée 24 h) : un nouvel essai n'envoie pas deux fois. */
  idempotencyKey?: string
}

export interface EmailTransport {
  /** Peut renvoyer l'identifiant attribué par le prestataire (accusé de réception). */
  send(email: OutgoingEmail, options?: SendOptions): Promise<unknown>
  sendBatch(emails: OutgoingEmail[]): Promise<void>
}

// Erreurs Resend à retenter plus tard (https://resend.com/docs/api-reference/errors) : débit ou quota dépassé,
// requête concurrente avec la même clé d'idempotence, erreur ou indisponibilité du service.
const TRANSIENT_RESEND_ERRORS = new Set([
  'concurrent_idempotent_requests', 'resource_locked', 'rate_limit_exceeded', 'daily_quota_exceeded',
  'monthly_quota_exceeded', 'application_error', 'internal_server_error', 'service_unavailable', 'dns_lookup_failed',
])

/** Échec d'envoi, avec ce qu'il faut pour décider d'un nouvel essai. Le message ne contient pas l'adresse. */
export class EmailSendError extends Error {
  constructor(message: string, readonly code: string, readonly statusCode: number | null, readonly transient: boolean) {
    super(message)
    this.name = 'EmailSendError'
  }
}

function resendError(error: { name?: string, message?: string, statusCode?: number | null }): EmailSendError {
  const code = error.name ?? 'unknown_error'
  const status = error.statusCode ?? null
  const transient = status === null || status === 429 || status >= 500 || TRANSIENT_RESEND_ERRORS.has(code)
  return new EmailSendError(`Resend: ${code} ${error.message ?? ''}`.trim(), code, status, transient)
}

class ResendTransport implements EmailTransport {
  private client: Resend
  constructor(apiKey: string) {
    this.client = new Resend(apiKey)
  }

  async send(email: OutgoingEmail, options: SendOptions = {}) {
    let response
    try {
      response = await this.client.emails.send(
        { ...email, to: [email.to] },
        options.idempotencyKey ? { idempotencyKey: options.idempotencyKey } : undefined,
      )
    }
    catch (error) {
      // Réseau coupé, délai dépassé : nouvel essai possible.
      throw new EmailSendError(`Resend: ${(error as Error).message}`, 'network_error', null, true)
    }
    if (response.error) throw resendError(response.error)
    return response.data?.id ?? null
  }

  async sendBatch(emails: OutgoingEmail[]) {
    const { error } = await this.client.batch.send(emails.map(email => ({ ...email, to: [email.to] })))
    if (error) throw new Error(`Resend batch: ${error.name} ${error.message}`)
  }
}

/** Sans clé Resend (développement) : les emails sont seulement journalisés. */
class LogTransport implements EmailTransport {
  async send(email: OutgoingEmail) {
    logger.info('email.not_sent_no_api_key', { to: email.to, subject: email.subject })
    return null
  }

  async sendBatch(emails: OutgoingEmail[]) {
    for (const email of emails) await this.send(email)
  }
}

let transport: EmailTransport | null = null

function getTransport(): EmailTransport {
  if (!transport) {
    const { resendApiKey } = getConfig().email
    transport = resendApiKey ? new ResendTransport(resendApiKey) : new LogTransport()
  }
  return transport
}

/** Pour les tests : capture les emails au lieu de les envoyer. */
export function setEmailTransport(custom: EmailTransport | null): void {
  transport = custom
}

export const ctx = () => ({ appUrl: getConfig().appUrl })

/**
 * Envoi pour la file d'attente (server/utils/emailOutbox.ts) : lève EmailSendError au lieu de renvoyer `false`,
 * et passe la clé d'idempotence. Renvoie l'identifiant de l'email chez le prestataire.
 */
export async function sendTransactional(category: SenderCategory, to: string, email: RenderedEmail, idempotencyKey: string): Promise<string | null> {
  try {
    const id = await getTransport().send({ from: senderFor(category), to, ...email }, { idempotencyKey })
    return typeof id === 'string' ? id : null
  }
  catch (error) {
    if (error instanceof EmailSendError) throw error
    throw new EmailSendError((error as Error).message, 'transport_error', null, true)
  }
}

async function deliver(category: SenderCategory, to: string, email: RenderedEmail, headers?: Record<string, string>): Promise<boolean> {
  try {
    await getTransport().send({ from: senderFor(category), to, ...email, headers })
    return true
  }
  catch (error) {
    logger.error('email.send_failed', { error, subject: email.subject })
    return false
  }
}

function unsubscribeHeaders(kind: UnsubscribeKind, subject: string): Record<string, string> {
  // RFC 8058 : désinscription en un clic depuis le client mail (Gmail, Yahoo l'exigent pour les envois en masse).
  return {
    'List-Unsubscribe': `<${oneClickUnsubscribeUrl(kind, subject)}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  }
}

export interface BulkMessage {
  to: string
  email: RenderedEmail
  headers?: Record<string, string>
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Envoi en masse : un email individuel par destinataire (aucune adresse visible des autres),
 * par lots de 100 via l'API batch de Resend, avec une pause entre les lots (limite de débit).
 */
export async function sendBulk(category: SenderCategory, messages: BulkMessage[], options: { batchSize?: number, pauseMs?: number } = {}) {
  const batchSize = Math.min(options.batchSize ?? 100, 100)
  const pauseMs = options.pauseMs ?? 600
  const from = senderFor(category)
  let sent = 0
  let failed = 0

  for (let index = 0; index < messages.length; index += batchSize) {
    const chunk = messages.slice(index, index + batchSize)
    try {
      await getTransport().sendBatch(chunk.map(message => ({ from, to: message.to, ...message.email, headers: message.headers })))
      sent += chunk.length
    }
    catch (error) {
      failed += chunk.length
      logger.error('email.batch_failed', { error, batchStart: index, batchSize: chunk.length })
    }
    if (index + batchSize < messages.length && pauseMs > 0) await sleep(pauseMs)
  }

  logger.info('email.bulk_done', { category, sent, failed })
  return { sent, failed }
}

export interface AlertRecipient {
  id: string
  email: string
}

export const emailService = {
  // ─── Compte ──────────────────────────────────────────────────────────────
  sendWelcomeEmail: (to: string, name: string) =>
    deliver('noReply', to, templates.welcomeEmail(ctx(), { name })),
  sendEmailVerification: (to: string, name: string, link: string) =>
    deliver('noReply', to, templates.emailVerificationEmail(ctx(), { name, link })),
  sendPasswordReset: (to: string, name: string, link: string) =>
    deliver('noReply', to, templates.passwordResetEmail(ctx(), { name, link })),
  sendSecurityAlert: (to: string, details: string) =>
    deliver('noReply', to, templates.securityAlertEmail(ctx(), { details })),
  sendAccountAlreadyExists: (to: string, name: string, options: { hasPassword: boolean, hasGoogle: boolean }) =>
    deliver('noReply', to, templates.accountAlreadyExistsEmail(ctx(), { name, ...options })),
  sendMemberWarning: (to: string, name: string, message: string) =>
    deliver('admin', to, templates.memberWarningEmail(ctx(), { name, message })),
  sendAccountDeleted: (to: string, name: string) =>
    deliver('noReply', to, templates.accountDeletedEmail(ctx(), { name })),

  // ─── Mentorat ────────────────────────────────────────────────────────────
  sendNewMentorshipRequest: (mentorEmail: string, menteeName: string, message: string) =>
    deliver('mentorship', mentorEmail, templates.newMentorshipRequestEmail(ctx(), { menteeName, message })),
  sendMentorshipResponse: (menteeEmail: string, mentorName: string, accepted: boolean, note?: string | null, contact?: templates.MentorshipContact | null) =>
    deliver('mentorship', menteeEmail, templates.mentorshipResponseEmail(ctx(), { mentorName, accepted, note, contact })),
  sendMentorshipContact: (mentorEmail: string, menteeName: string, contact: templates.MentorshipContact) =>
    deliver('mentorship', mentorEmail, templates.mentorshipContactEmail(ctx(), { menteeName, contact })),
  sendMentorshipExpired: (menteeEmail: string, mentorName: string) =>
    deliver('mentorship', menteeEmail, templates.mentorshipExpiredEmail(ctx(), { mentorName })),
  sendMentorshipClosed: (to: string, closedByName: string, reason?: string | null) =>
    deliver('mentorship', to, templates.mentorshipClosedEmail(ctx(), { closedByName, reason })),
  sendMentorRequestConfirmedEmail: (to: string, name: string) =>
    deliver('mentorship', to, templates.mentorApplicationAcceptedEmail(ctx(), { name })),
  sendMentorRequestRefusedEmail: (to: string, name: string, note?: string | null) =>
    deliver('mentorship', to, templates.mentorApplicationRefusedEmail(ctx(), { name, note })),
  sendMentorInfoRequestedEmail: (to: string, name: string, note: string) =>
    deliver('mentorship', to, templates.mentorApplicationInfoRequestedEmail(ctx(), { name, note })),
  sendOrientationTestResultEmail: (to: string, name: string, profileType: string, details: string) =>
    deliver('hello', to, templates.orientationResultEmail(ctx(), { name, profileType, details })),

  // ─── Dons et événements ──────────────────────────────────────────────────
  sendDonationConfirmation: (to: string, amount: string, date: string) =>
    deliver('donations', to, templates.donationConfirmationEmail(ctx(), { amount, date })),
  sendEventRegistrationConfirmation: (to: string, eventName: string, date: string, place: string, isPaid: boolean, amountEur = 0, transactionId = '') =>
    deliver('events', to, templates.eventRegistrationEmail(ctx(), { eventName, date, place, isPaid, amountEur, transactionId })),
  sendEventReminder: (to: string, eventName: string, date: string, place: string, eventId: string) =>
    deliver('events', to, templates.eventReminderEmail(ctx(), { eventName, date, place, eventId })),
  sendEventRegistrationNotice: (to: string, eventName: string, date: string, eventId: string, resumeLink: string | null) =>
    deliver('events', to, templates.eventRegistrationNoticeEmail(ctx(), { eventName, date, eventId, resumeLink })),

  // ─── Forum ───────────────────────────────────────────────────────────────
  sendForumReply: (to: string, threadTitle: string, authorName: string, threadId: string) =>
    deliver('noReply', to, templates.forumReplyEmail(ctx(), { threadTitle, authorName, threadId })),
  sendForumMention: (to: string, threadTitle: string, authorName: string, threadId: string) =>
    deliver('noReply', to, templates.forumMentionEmail(ctx(), { threadTitle, authorName, threadId })),

  // ─── Newsletter et alertes (envois en masse) ─────────────────────────────
  sendNewsletterWelcome: (to: string) =>
    deliver('hello', to, templates.newsletterWelcomeEmail(ctx(), { unsubscribeUrl: unsubscribeUrl('newsletter', to) }), unsubscribeHeaders('newsletter', to)),

  sendNewResourceAlert: (recipients: AlertRecipient[], title: string, link: string) =>
    sendBulk('hello', recipients.map(recipient => ({
      to: recipient.email,
      email: templates.newResourceAlertEmail(ctx(), { title, link, unsubscribeUrl: unsubscribeUrl('alerts', recipient.id) }),
      headers: unsubscribeHeaders('alerts', recipient.id),
    }))),

  sendNewEventAlert: (recipients: AlertRecipient[], title: string, link: string) =>
    sendBulk('events', recipients.map(recipient => ({
      to: recipient.email,
      email: templates.newEventAlertEmail(ctx(), { title, link, unsubscribeUrl: unsubscribeUrl('alerts', recipient.id) }),
      headers: unsubscribeHeaders('alerts', recipient.id),
    }))),

  /** `contentHtml` doit avoir été assaini (sanitizeRichHtml) avant l'appel. */
  sendNewsletter: (emails: string[], subject: string, contentHtml: string) =>
    sendBulk('hello', emails.map(to => ({
      to,
      email: templates.newsletterEmail(ctx(), { subject, contentHtml: raw(contentHtml), unsubscribeUrl: unsubscribeUrl('newsletter', to) }),
      headers: unsubscribeHeaders('newsletter', to),
    }))),

  // ─── Administration ──────────────────────────────────────────────────────
  sendAdminAlert: (title: string, message: string) => {
    const to = getConfig().email.adminNotificationEmail
    if (!to) {
      logger.warn('email.admin_alert_skipped_no_recipient', { title })
      return Promise.resolve(false)
    }
    return deliver('admin', to, templates.adminAlertEmail(ctx(), { title, message }))
  },
}
