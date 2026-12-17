import crypto from 'node:crypto'
import { and, desc, eq, inArray, isNull, ne } from 'drizzle-orm'
import { db } from '../db'
import { donations, eventAttendees, events, paymentAttempts, paymentEvents } from '../db/schema'
import { logger } from './logger'
import { queuePaymentConfirmation } from './paymentNotifications'

/**
 * Tentatives de paiement : état, transitions et journal d'audit (docs/qa/PAYMENT_RECONCILIATION.md).
 *
 * Toutes les transitions sont des mises à jour conditionnelles (`WHERE status = …`) : le navigateur, le webhook et
 * le rapprochement peuvent traiter la même transaction en même temps, une seule écriture l'emporte et les autres
 * constatent « déjà traité ». Le don ou le billet est mis à jour dans la même transaction SQL que la tentative.
 */
export type PaymentAttempt = typeof paymentAttempts.$inferSelect
export type PaymentSource = 'browser' | 'webhook' | 'reconciliation' | 'admin' | 'system'
type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Nombre maximal de vérifications automatiques d'une tentative avant examen manuel. */
export const MAX_AUTOMATIC_CHECKS = 12

/** Délai avant la vérification suivante : 1, 2, 4… minutes, plafonné à 6 heures. */
export function nextCheckDelayMs(checkCount: number): number {
  return Math.min(60_000 * 2 ** Math.max(0, checkCount), 6 * 3600_000)
}

/** Référence interne lisible, non devinable : « PAY-» + 16 caractères base32 (80 bits). */
export function newPaymentReference(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.randomBytes(16)
  return `PAY-${[...bytes].map((byte) => alphabet[byte % 32]).join('')}`
}

export async function createPaymentAttempt(
  executor: Executor,
  input: {
    provider: 'stripe' | 'kkiapay'
    purpose: 'donation' | 'event_ticket'
    donationId?: string
    attendeeId?: string
    amount: number
    currency: 'EUR' | 'XOF'
    providerReference?: string
    nextCheckAt?: Date
  }
): Promise<PaymentAttempt> {
  const [attempt] = await executor
    .insert(paymentAttempts)
    .values({
      reference: newPaymentReference(),
      provider: input.provider,
      purpose: input.purpose,
      donationId: input.donationId ?? null,
      attendeeId: input.attendeeId ?? null,
      amount: input.amount,
      currency: input.currency,
      providerReference: input.providerReference ?? null,
      nextCheckAt: input.nextCheckAt ?? null,
    })
    .returning()
  await logPaymentEvent(executor, {
    attemptId: attempt!.id,
    source: 'system',
    type: 'created',
    detail: { amount: input.amount, currency: input.currency },
  })
  return attempt!
}

/** Journal d'audit : jamais de secret, de nom, d'email ni de téléphone dans `detail`. */
export async function logPaymentEvent(
  executor: Executor,
  entry: {
    attemptId: string | null
    source: PaymentSource
    type: string
    providerReference?: string | null
    detail?: Record<string, unknown>
  }
): Promise<void> {
  await executor.insert(paymentEvents).values({
    attemptId: entry.attemptId,
    source: entry.source,
    type: entry.type,
    providerReference: entry.providerReference ?? null,
    detail: entry.detail ?? null,
  })
}

export async function getAttempt(id: string): Promise<PaymentAttempt | null> {
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, id))
    .limit(1)
  return attempt ?? null
}

export async function findAttemptByProviderReference(
  providerReference: string
): Promise<PaymentAttempt | null> {
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.providerReference, providerReference))
    .limit(1)
  return attempt ?? null
}

export async function findAttemptByReference(reference: string): Promise<PaymentAttempt | null> {
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.reference, reference))
    .limit(1)
  return attempt ?? null
}

/** Dernière tentative d'un don ou d'une inscription (la plus récente fait foi). */
export async function latestAttemptFor(
  target: { donationId?: string; attendeeId?: string },
  provider?: 'stripe' | 'kkiapay'
): Promise<PaymentAttempt | null> {
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(
      and(
        target.donationId
          ? eq(paymentAttempts.donationId, target.donationId)
          : eq(paymentAttempts.attendeeId, target.attendeeId!),
        provider ? eq(paymentAttempts.provider, provider) : undefined
      )
    )
    .orderBy(desc(paymentAttempts.createdAt))
    .limit(1)
  return attempt ?? null
}

export type SuccessOutcome = 'completed' | 'already_completed' | 'needs_review'

export interface CompletedTarget {
  kind: 'donation' | 'event_ticket'
  id: string
}

/**
 * Paiement confirmé auprès du prestataire : la tentative passe à `succeeded` et le don (ou le billet) est réglé,
 * dans une seule transaction. Une tentative expirée ou en échec est acceptée : l'argent est arrivé (après une
 * fermeture du navigateur, ou au second essai dans le widget après un premier refus), il doit être reconnu.
 * L'appelant a vérifié que la transaction appartient bien à cette tentative.
 * Si le don ou le billet est déjà réglé par une autre transaction (double paiement), la tentative passe en
 * `needs_review` : un humain doit rembourser l'un des deux.
 */
export async function markAttemptSucceeded(
  attempt: PaymentAttempt,
  input: {
    source: PaymentSource
    providerReference: string
    providerPaymentId?: string | null
    detail?: Record<string, unknown>
  }
): Promise<SuccessOutcome> {
  const now = new Date()
  const result = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(paymentAttempts)
      .set({
        status: 'succeeded',
        providerReference: input.providerReference,
        providerPaymentId: input.providerPaymentId ?? attempt.providerPaymentId,
        confirmedAt: now,
        failureReason: null,
        nextCheckAt: null,
        lastCheckedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(paymentAttempts.id, attempt.id),
          inArray(paymentAttempts.status, ['pending', 'expired', 'failed'])
        )
      )
      .returning()
    if (!updated) return { outcome: 'already_completed' as const, target: null }

    let target: CompletedTarget | null = null
    let conflict: string | null = null
    if (updated.donationId) {
      const [donation] = await tx
        .update(donations)
        .set({ status: 'completed', transactionId: input.providerReference, updatedAt: now })
        .where(
          and(
            eq(donations.id, updated.donationId),
            inArray(donations.status, ['pending', 'failed'])
          )
        )
        .returning({ id: donations.id })
      if (donation) target = { kind: 'donation', id: donation.id }
      else conflict = 'donation_already_settled'
    } else if (updated.attendeeId) {
      const [attendee] = await tx
        .update(eventAttendees)
        .set({ paymentStatus: 'paid', transactionId: input.providerReference })
        .where(
          and(
            eq(eventAttendees.id, updated.attendeeId),
            inArray(eventAttendees.paymentStatus, ['pending', 'failed'])
          )
        )
        .returning({ id: eventAttendees.id })
      if (attendee) target = { kind: 'event_ticket', id: attendee.id }
      else conflict = 'ticket_already_settled'
    } else {
      conflict = 'target_deleted'
    }

    if (conflict) {
      await tx
        .update(paymentAttempts)
        .set({ status: 'needs_review', failureReason: conflict, updatedAt: now })
        .where(eq(paymentAttempts.id, updated.id))
      await logPaymentEvent(tx, {
        attemptId: updated.id,
        source: input.source,
        type: 'needs_review',
        providerReference: input.providerReference,
        detail: { reason: conflict, ...input.detail },
      })
      return { outcome: 'needs_review' as const, target: null }
    }

    await logPaymentEvent(tx, {
      attemptId: updated.id,
      source: input.source,
      type: 'succeeded',
      providerReference: input.providerReference,
      detail: input.detail,
    })
    return { outcome: 'completed' as const, target }
  })

  if (result.outcome === 'needs_review') {
    logger.error('payment.needs_review', { attemptId: attempt.id, reference: attempt.reference })
  }
  if (result.target) {
    logger.info('payment.succeeded', {
      attemptId: attempt.id,
      reference: attempt.reference,
      source: input.source,
    })
    await onPaymentCompleted(result.target, input.providerReference)
  }
  return result.outcome
}

/**
 * Échec ou expiration d'une tentative en attente. Le don ou le billet n'est marqué en échec que si cette tentative
 * est la plus récente : une nouvelle tentative (autre moyen de paiement) ne doit pas être annulée par l'ancienne.
 */
export async function markAttemptFailed(
  attempt: PaymentAttempt,
  input: {
    source: PaymentSource
    status: 'failed' | 'expired'
    reason: string
    providerReference?: string | null
    detail?: Record<string, unknown>
  }
): Promise<boolean> {
  const now = new Date()
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(paymentAttempts)
      .set({
        status: input.status,
        failureReason: input.reason.slice(0, 300),
        nextCheckAt: null,
        lastCheckedAt: now,
        updatedAt: now,
      })
      .where(and(eq(paymentAttempts.id, attempt.id), eq(paymentAttempts.status, 'pending')))
      .returning()
    if (!updated) return false

    const [latest] = await tx
      .select({ id: paymentAttempts.id })
      .from(paymentAttempts)
      .where(
        updated.donationId
          ? eq(paymentAttempts.donationId, updated.donationId)
          : eq(paymentAttempts.attendeeId, updated.attendeeId ?? updated.id)
      )
      .orderBy(desc(paymentAttempts.createdAt))
      .limit(1)
    if (latest?.id === updated.id) {
      if (updated.donationId) {
        await tx
          .update(donations)
          .set({ status: 'failed', updatedAt: now })
          .where(and(eq(donations.id, updated.donationId), eq(donations.status, 'pending')))
      }
      if (updated.attendeeId) {
        await tx
          .update(eventAttendees)
          .set({ paymentStatus: 'failed' })
          .where(
            and(
              eq(eventAttendees.id, updated.attendeeId),
              eq(eventAttendees.paymentStatus, 'pending')
            )
          )
      }
    }
    await logPaymentEvent(tx, {
      attemptId: updated.id,
      source: input.source,
      type: input.status,
      providerReference: input.providerReference,
      detail: { reason: input.reason, ...input.detail },
    })
    return true
  })
}

/** Rattache une transaction à une tentative encore libre. Faux si la tentative en a déjà une autre. */
export async function bindProviderReference(
  attempt: PaymentAttempt,
  providerReference: string
): Promise<'bound' | 'conflict' | 'reused'> {
  if (attempt.providerReference === providerReference) return 'bound'
  if (attempt.providerReference) return 'conflict'
  try {
    const [updated] = await db
      .update(paymentAttempts)
      .set({ providerReference, updatedAt: new Date() })
      .where(and(eq(paymentAttempts.id, attempt.id), isNull(paymentAttempts.providerReference)))
      .returning({ id: paymentAttempts.id })
    if (updated) {
      attempt.providerReference = providerReference
      return 'bound'
    }
    return 'conflict'
  } catch (error) {
    const err = error as { code?: string; cause?: { code?: string } }
    if (err?.code === '23505' || err?.cause?.code === '23505') return 'reused'
    throw error
  }
}

/** Anomalie (montant, devise…) : plus de vérification automatique, un humain doit examiner le paiement. */
export async function flagAttemptForReview(
  attempt: PaymentAttempt,
  source: PaymentSource,
  providerReference: string | null,
  reason: string,
  detail: Record<string, unknown> = {}
): Promise<void> {
  const now = new Date()
  await db
    .update(paymentAttempts)
    .set({
      status: 'needs_review',
      failureReason: reason.slice(0, 300),
      nextCheckAt: null,
      lastCheckedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(paymentAttempts.id, attempt.id),
        inArray(paymentAttempts.status, ['pending', 'expired', 'failed'])
      )
    )
  await logPaymentEvent(db, {
    attemptId: attempt.id,
    source,
    type: 'needs_review',
    providerReference,
    detail: { reason, ...detail },
  })
  logger.error('payment.needs_review', {
    attemptId: attempt.id,
    reference: attempt.reference,
    reason,
  })
}

/** Vérification à refaire plus tard (prestataire indisponible, paiement encore en cours). */
export async function scheduleRecheck(
  attempt: PaymentAttempt,
  input: {
    source: PaymentSource
    reason: string
    providerReference?: string | null
    detail?: Record<string, unknown>
  }
): Promise<void> {
  const now = new Date()
  const checks = attempt.checkCount + 1
  const exhausted = checks >= MAX_AUTOMATIC_CHECKS
  await db.transaction(async (tx) => {
    await tx
      .update(paymentAttempts)
      .set({
        checkCount: checks,
        lastCheckedAt: now,
        nextCheckAt: exhausted ? null : new Date(now.getTime() + nextCheckDelayMs(checks - 1)),
        ...(exhausted
          ? {
              status: 'needs_review' as const,
              failureReason: `verification_exhausted:${input.reason}`.slice(0, 300),
            }
          : {}),
        updatedAt: now,
      })
      .where(
        and(
          eq(paymentAttempts.id, attempt.id),
          inArray(paymentAttempts.status, ['pending', 'expired', 'failed'])
        )
      )
    await logPaymentEvent(tx, {
      attemptId: attempt.id,
      source: input.source,
      type: exhausted ? 'needs_review' : 'recheck_scheduled',
      providerReference: input.providerReference,
      detail: { reason: input.reason, checks, ...input.detail },
    })
  })
  if (exhausted)
    logger.error('payment.needs_review', {
      attemptId: attempt.id,
      reference: attempt.reference,
      reason: input.reason,
    })
}

/**
 * Montant remboursé connu du prestataire (cumulé) : remboursement total → `refunded` (le don ou le billet est
 * annulé), partiel → `partially_refunded` (le billet reste valable). Un remboursement annulé ou échoué fait
 * redescendre le montant, et l'état précédent est rétabli. Appliquer deux fois le même état ne change rien.
 */
export async function applyRefundState(
  attempt: PaymentAttempt,
  input: { source: PaymentSource; amountRefunded: number; detail?: Record<string, unknown> }
): Promise<'unchanged' | 'refunded' | 'partially_refunded' | 'restored'> {
  if (!['succeeded', 'refunded', 'partially_refunded'].includes(attempt.status)) return 'unchanged'
  const amountRefunded = Math.max(0, Math.min(input.amountRefunded, attempt.amount))
  const status =
    amountRefunded >= attempt.amount
      ? 'refunded'
      : amountRefunded > 0
        ? 'partially_refunded'
        : 'succeeded'
  if (status === attempt.status && amountRefunded === attempt.amountRefunded) return 'unchanged'

  const now = new Date()
  await db.transaction(async (tx) => {
    await tx
      .update(paymentAttempts)
      .set({ status, amountRefunded, updatedAt: now })
      .where(eq(paymentAttempts.id, attempt.id))
    if (attempt.donationId) {
      await tx
        .update(donations)
        .set({ status: status === 'refunded' ? 'refunded' : 'completed', updatedAt: now })
        .where(
          and(
            eq(donations.id, attempt.donationId),
            eq(donations.transactionId, attempt.providerReference ?? '')
          )
        )
    }
    if (attempt.attendeeId) {
      await tx
        .update(eventAttendees)
        .set({ paymentStatus: status === 'refunded' ? 'refunded' : 'paid' })
        .where(
          and(
            eq(eventAttendees.id, attempt.attendeeId),
            eq(eventAttendees.transactionId, attempt.providerReference ?? '')
          )
        )
    }
    await logPaymentEvent(tx, {
      attemptId: attempt.id,
      source: input.source,
      type: 'refund_synced',
      providerReference: attempt.providerReference,
      detail: { amountRefunded, previous: attempt.amountRefunded, status, ...input.detail },
    })
  })
  logger.info('payment.refund_synced', {
    attemptId: attempt.id,
    reference: attempt.reference,
    status,
    amountRefunded,
  })
  return status === 'succeeded' ? 'restored' : status
}

/** Emails de confirmation, une seule fois (après la transition réussie). */
async function onPaymentCompleted(
  target: CompletedTarget,
  providerReference: string
): Promise<void> {
  await queuePaymentConfirmation(target, providerReference).catch((error) =>
    logger.error('payment.notification_failed', { error, target: target.kind, id: target.id })
  )
}

/** Donations et inscriptions qui portent encore une transaction sans tentative (paiements antérieurs). */
export async function legacyTransactionOwner(
  providerReference: string,
  except: { donationId?: string | null; attendeeId?: string | null }
): Promise<boolean> {
  const [donation] = await db
    .select({ id: donations.id })
    .from(donations)
    .where(
      and(
        eq(donations.transactionId, providerReference),
        except.donationId ? ne(donations.id, except.donationId) : undefined
      )
    )
    .limit(1)
  const [attendee] = await db
    .select({ id: eventAttendees.id })
    .from(eventAttendees)
    .where(
      and(
        eq(eventAttendees.transactionId, providerReference),
        except.attendeeId ? ne(eventAttendees.id, except.attendeeId) : undefined
      )
    )
    .limit(1)
  return Boolean(donation || attendee)
}

/** Libellé de l'objet payé, pour le back-office. */
export async function attemptTargetLabel(attempt: PaymentAttempt): Promise<string> {
  if (attempt.attendeeId) {
    const [row] = await db
      .select({ title: events.title })
      .from(eventAttendees)
      .innerJoin(events, eq(events.id, eventAttendees.eventId))
      .where(eq(eventAttendees.id, attempt.attendeeId))
      .limit(1)
    return row ? `Billet : ${row.title}` : 'Billet (inscription supprimée)'
  }
  return attempt.donationId ? 'Don' : 'Don (supprimé)'
}
