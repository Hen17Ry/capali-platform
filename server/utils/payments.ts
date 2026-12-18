import Stripe from 'stripe'
import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '../db'
import { donations, eventAttendees, events, paymentAttempts } from '../db/schema'
import { getConfig } from './config'
import { emailSchema, httpError } from './http'
import { processKkiapayTransaction, type KkiapayOutcome } from './kkiapay'
import { logger } from './logger'
import {
  applyRefundState,
  createPaymentAttempt,
  findAttemptByProviderReference,
  flagAttemptForReview,
  getAttempt,
  latestAttemptFor,
  logPaymentEvent,
  markAttemptFailed,
  markAttemptSucceeded,
  type PaymentAttempt,
  type PaymentSource,
} from './paymentAttempts'


/** Taux fixe de la parité EUR/XOF (franc CFA). */
export const EUR_TO_XOF = 655.957

export function eurToXof(amountEur: number): number {
  return Math.round(amountEur * EUR_TO_XOF)
}

export function eurToCents(amountEur: number): number {
  return Math.round(amountEur * 100)
}

/** Durée pendant laquelle une inscription en attente de paiement réserve sa place (≥ expiration de la session Stripe). */
export const PENDING_PAYMENT_TTL_MS = 35 * 60 * 1000

// ─── Clients ───────────────────────────────────────────────────────────────

let stripeClient: Stripe | null = null

export function getStripe(): Stripe {
  if (stripeClient) return stripeClient
  const { secretKey } = getConfig().stripe
  if (!secretKey) throw httpError(503, 'Le paiement par carte est momentanément indisponible.', 'SERVICE_UNAVAILABLE')
  const { apiBase } = getConfig().stripe
  const endpoint = apiBase ? new URL(apiBase) : null
  stripeClient = new Stripe(secretKey, {
    maxNetworkRetries: 2,
    timeout: 15_000,
    // Tests d'API : faux service Stripe local (refusé en production par la validation de configuration).
    ...(endpoint ? { host: endpoint.hostname, port: Number(endpoint.port) || undefined, protocol: endpoint.protocol.replace(':', '') as 'http' | 'https' } : {}),
  })
  return stripeClient
}

/** Pour les tests : injecte un client Stripe simulé. */
export function setStripeClient(client: Stripe | null): void {
  stripeClient = client
}

/** Paramètres publics du widget Kkiapay, fournis par le serveur (une seule source de vérité). */
export function kkiapayWidgetConfig() {
  const { publicKey, sandbox } = getConfig().kkiapay
  if (!publicKey) throw httpError(503, 'Le paiement Mobile Money est momentanément indisponible.', 'SERVICE_UNAVAILABLE')
  return { publicKey, sandbox }
}

/**
 * Résultat d'une confirmation : `pending` = paiement pas encore confirmé par le prestataire (opérateur en cours,
 * prestataire momentanément indisponible) ; il sera confirmé automatiquement par le rapprochement.
 */
export type PaymentOutcome = 'completed' | 'already_completed' | 'needs_review' | 'pending'

const SETTLED = new Set(['succeeded', 'refunded', 'partially_refunded'])

/** Prix annoncé lors de l'inscription (inscriptions antérieures à son enregistrement : prix actuel de l'événement). */
function ticketPrice(attendee: { amountDueEur: number | null }, evt: { priceEur: number | null }): number {
  return attendee.amountDueEur ?? evt.priceEur ?? 0
}

// ─── Stripe ────────────────────────────────────────────────────────────────

function paymentIntentOf(session: Stripe.Checkout.Session): string | null {
  const pi = session.payment_intent
  return typeof pi === 'string' ? pi : pi?.id ?? null
}

/**
 * Enregistre la tentative d'une session Checkout qui vient d'être créée. Revérifiée après l'expiration de la
 * session : filet de sécurité si aucun webhook n'arrive. Le webhook a pu la créer avant nous (course bénigne).
 */
export async function recordStripeCheckout(session: Stripe.Checkout.Session, target: { donationId?: string, attendeeId?: string, amountCents: number }): Promise<void> {
  const attempt = await stripeAttemptFor(session, target)
  if (attempt.status === 'pending' && !attempt.nextCheckAt) {
    await db.update(paymentAttempts).set({ nextCheckAt: stripeRecheckAt(session.expires_at) }).where(eq(paymentAttempts.id, attempt.id))
  }
}

/** Tentative d'une session Checkout ; pour une session créée avant les tentatives, elle est créée à la volée. */
async function stripeAttemptFor(session: Stripe.Checkout.Session, target: { donationId?: string, attendeeId?: string, amountCents: number }): Promise<PaymentAttempt> {
  const existing = await findAttemptByProviderReference(session.id)
  if (existing) return existing
  try {
    return await createPaymentAttempt(db, {
      provider: 'stripe',
      purpose: target.donationId ? 'donation' : 'event_ticket',
      donationId: target.donationId,
      attendeeId: target.attendeeId,
      amount: target.amountCents,
      currency: 'EUR',
      providerReference: session.id,
    })
  }
  catch (error) {
    const again = await findAttemptByProviderReference(session.id)
    if (again) return again
    throw error
  }
}

async function settleStripeSession(session: Stripe.Checkout.Session, attempt: PaymentAttempt, source: PaymentSource): Promise<PaymentOutcome> {
  if (SETTLED.has(attempt.status)) return 'already_completed'
  if (attempt.status === 'needs_review') return 'needs_review'
  if (session.payment_status !== 'paid') throw httpError(402, 'Le paiement n\'est pas finalisé.', 'PAYMENT_ERROR')
  if (session.currency !== 'eur' || session.amount_total !== attempt.amount) {
    logger.warn('payment.amount_mismatch', { attemptId: attempt.id, expected: attempt.amount, received: session.amount_total })
    await flagAttemptForReview(attempt, source, session.id, 'amount_mismatch', { expected: attempt.amount, received: session.amount_total, currency: session.currency })
    throw httpError(400, 'Le montant payé ne correspond pas au paiement attendu.', 'PAYMENT_ERROR')
  }
  return markAttemptSucceeded(attempt, {
    source,
    providerReference: session.id,
    providerPaymentId: paymentIntentOf(session),
    detail: { amount: session.amount_total, currency: session.currency },
  })
}

/**
 * Vérifie une session Stripe Checkout de don : elle doit être celle créée pour ce don (même id stocké),
 * payée, en euros et du bon montant.
 */
export async function confirmStripeDonation(session: Stripe.Checkout.Session, source: PaymentSource = 'browser'): Promise<PaymentOutcome> {
  const donationId = session.client_reference_id
  if (!donationId || session.metadata?.type !== 'donation') {
    throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
  }
  const [donation] = await db.select().from(donations).where(eq(donations.id, donationId)).limit(1)
  if (!donation || donation.method !== 'stripe' || donation.transactionId !== session.id) {
    throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
  }
  // Don réglé avant l'existence des tentatives : rien à créer.
  if (donation.status === 'completed' && !await findAttemptByProviderReference(session.id)) return 'already_completed'
  const attempt = await stripeAttemptFor(session, { donationId, amountCents: eurToCents(donation.amount) })
  return settleStripeSession(session, attempt, source)
}

async function loadPayableAttendee(attendeeId: string, eventId?: string) {
  const [row] = await db
    .select({ attendee: eventAttendees, event: events })
    .from(eventAttendees)
    .innerJoin(events, eq(events.id, eventAttendees.eventId))
    .where(eq(eventAttendees.id, attendeeId))
    .limit(1)
  if (!row || (eventId && row.event.id !== eventId)) throw httpError(404, 'Inscription introuvable.')
  return row
}

export async function confirmStripeTicket(session: Stripe.Checkout.Session, expectedEventId?: string, source: PaymentSource = 'browser'): Promise<PaymentOutcome> {
  const attendeeId = session.client_reference_id
  if (!attendeeId || session.metadata?.type !== 'event_registration') {
    throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
  }
  const { attendee, event: evt } = await loadPayableAttendee(attendeeId, expectedEventId)
  if (session.metadata?.eventId !== evt.id || attendee.paymentProvider !== 'stripe' || attendee.transactionId !== session.id) {
    throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
  }
  if (attendee.paymentStatus === 'paid' && !await findAttemptByProviderReference(session.id)) return 'already_completed'
  const attempt = await stripeAttemptFor(session, { attendeeId, amountCents: eurToCents(ticketPrice(attendee, evt)) })
  return settleStripeSession(session, attempt, source)
}

/** Session Checkout expirée ou paiement différé refusé. */
export async function failStripeSession(session: Stripe.Checkout.Session, status: 'expired' | 'failed', source: PaymentSource = 'webhook'): Promise<void> {
  const attempt = await findAttemptByProviderReference(session.id)
  if (attempt) {
    await markAttemptFailed(attempt, { source, status, reason: status === 'expired' ? 'checkout_expired' : 'async_payment_failed', providerReference: session.id })
    return
  }
  // Session antérieure aux tentatives de paiement.
  if (!session.client_reference_id) return
  if (session.metadata?.type === 'donation') {
    await db.update(donations).set({ status: 'failed', updatedAt: new Date() })
      .where(eq(donations.transactionId, session.id))
  }
  else if (session.metadata?.type === 'event_registration') {
    await db.update(eventAttendees).set({ paymentStatus: 'failed' })
      .where(eq(eventAttendees.transactionId, session.id))
  }
}

/** Confirme une session payée, quel que soit son objet (webhook, rapprochement). */
export async function confirmStripeSession(session: Stripe.Checkout.Session, source: PaymentSource): Promise<PaymentOutcome | null> {
  if (session.metadata?.type === 'donation') return confirmStripeDonation(session, source)
  if (session.metadata?.type === 'event_registration') return confirmStripeTicket(session, undefined, source)
  logger.warn('stripe.unknown_session', { checkoutSession: session.id })
  return null
}

/**
 * Remboursements Stripe : l'état actuel de la charge est relu chez Stripe (montant remboursé cumulé), ce qui rend
 * le traitement indépendant de l'ordre et du nombre de réceptions des événements (Stripe ne garantit ni l'un ni
 * l'autre). Aucun remboursement n'est émis par l'application : ils se font depuis le tableau de bord Stripe.
 */
export async function syncStripeCharge(chargeId: string, source: PaymentSource): Promise<string> {
  const stripe = getStripe()
  const charge = await stripe.charges.retrieve(chargeId)
  const paymentIntentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id ?? null
  if (!paymentIntentId) return 'unmatched'

  let [attempt] = await db.select().from(paymentAttempts).where(eq(paymentAttempts.providerPaymentId, paymentIntentId)).limit(1)
  if (!attempt) {
    // Remboursement reçu avant (ou sans) l'événement de paiement : la session se retrouve par son PaymentIntent.
    const { data } = await stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 1 })
    const session = data[0]
    if (session) {
      if (session.payment_status === 'paid') await confirmStripeSession(session, source).catch(error => logger.warn('stripe.refund_confirm_failed', { error: (error as Error).message }))
      const found = await findAttemptByProviderReference(session.id)
      if (found && !found.providerPaymentId) {
        await db.update(paymentAttempts).set({ providerPaymentId: paymentIntentId }).where(eq(paymentAttempts.id, found.id))
      }
      attempt = found ? (await getAttempt(found.id)) ?? undefined : undefined
    }
  }
  if (!attempt) {
    await logPaymentEvent(db, { attemptId: null, source, type: 'refund_unmatched', providerReference: chargeId, detail: { amountRefunded: charge.amount_refunded } })
    logger.warn('stripe.refund_unmatched', { chargeId })
    return 'unmatched'
  }
  if (charge.currency !== 'eur') logger.warn('stripe.refund_currency_unexpected', { attemptId: attempt.id, currency: charge.currency })
  return applyRefundState(attempt, { source, amountRefunded: charge.amount_refunded, detail: { chargeId, fullyRefunded: charge.refunded } })
}

// ─── Kkiapay ───────────────────────────────────────────────────────────────

/** Réponse au navigateur pour chaque issue du traitement d'une transaction Kkiapay. */
function kkiapayBrowserOutcome(outcome: KkiapayOutcome): PaymentOutcome {
  switch (outcome.kind) {
    case 'completed':
    case 'already_completed':
      return outcome.kind
    case 'pending':
    case 'retry_scheduled':
      return 'pending'
    case 'needs_review':
      return 'needs_review'
    case 'failed':
      throw httpError(402, 'Le paiement n\'a pas abouti. Aucun montant n\'a été validé : vous pouvez réessayer.', 'PAYMENT_ERROR')
    case 'refunded':
      throw httpError(409, 'Ce paiement a été remboursé.', 'PAYMENT_ERROR')
    case 'unmatched':
      throw httpError(400, 'Transaction introuvable pour ce paiement.', 'PAYMENT_ERROR')
    case 'rejected':
      switch (outcome.code) {
        case 'foreign_transaction': throw httpError(400, 'Cette transaction ne correspond pas à ce paiement.', 'PAYMENT_ERROR')
        case 'amount_mismatch': throw httpError(400, 'Le montant payé ne correspond pas au paiement attendu.', 'PAYMENT_ERROR')
        case 'transaction_reused': throw httpError(409, 'Cette transaction a déjà été utilisée.', 'PAYMENT_ERROR')
        case 'attempt_conflict': throw httpError(409, 'Ce paiement est déjà réglé.', 'PAYMENT_ERROR')
        case 'not_found': throw httpError(400, 'Transaction introuvable chez Kkiapay.', 'PAYMENT_ERROR')
        case 'failed_unproven': throw httpError(402, 'Le paiement n\'est pas finalisé.', 'PAYMENT_ERROR')
      }
  }
  throw httpError(500, 'Résultat de paiement inattendu.')
}

export async function confirmKkiapayDonation(donationId: string, transactionId: string): Promise<PaymentOutcome> {
  const [donation] = await db.select().from(donations).where(eq(donations.id, donationId)).limit(1)
  if (!donation || donation.method !== 'kkiapay') throw httpError(404, 'Don introuvable.')
  let attempt = await latestAttemptFor({ donationId }, 'kkiapay')
  if (!attempt) {
    // Don créé avant les tentatives de paiement.
    if (donation.status === 'completed') {
      if (donation.transactionId === transactionId) return 'already_completed'
      throw httpError(409, 'Ce don est déjà réglé.', 'PAYMENT_ERROR')
    }
    attempt = await createPaymentAttempt(db, { provider: 'kkiapay', purpose: 'donation', donationId, amount: eurToXof(donation.amount), currency: 'XOF' })
  }
  return kkiapayBrowserOutcome(await processKkiapayTransaction(transactionId, { source: 'browser', attempt }))
}

export async function confirmKkiapayTicket(attendeeId: string, transactionId: string, expectedEventId: string): Promise<PaymentOutcome> {
  const { attendee, event: evt } = await loadPayableAttendee(attendeeId, expectedEventId)
  if (attendee.paymentProvider !== 'kkiapay') throw httpError(400, 'Mode de paiement incohérent.', 'PAYMENT_ERROR')
  if (attendee.paymentStatus === 'free') throw httpError(400, 'Cette inscription n\'attend pas de paiement.', 'PAYMENT_ERROR')
  let attempt = await latestAttemptFor({ attendeeId }, 'kkiapay')
  if (!attempt) {
    if (attendee.paymentStatus === 'paid') {
      if (attendee.transactionId === transactionId) return 'already_completed'
      throw httpError(409, 'Cette inscription est déjà réglée.', 'PAYMENT_ERROR')
    }
    attempt = await createPaymentAttempt(db, { provider: 'kkiapay', purpose: 'event_ticket', attendeeId, amount: eurToXof(ticketPrice(attendee, evt)), currency: 'XOF' })
  }
  return kkiapayBrowserOutcome(await processKkiapayTransaction(transactionId, { source: 'browser', attempt }))
}

// ─── Schémas d'entrée ──────────────────────────────────────────────────────

export const donationRequestSchema = z.object({
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: emailSchema,
  amount: z.coerce.number().int('Le montant doit être un nombre entier d\'euros.').min(1).max(10_000),
})

export const stripeSessionIdSchema = z.string().regex(/^cs_(test|live)_[A-Za-z0-9]{10,200}$/, 'Session de paiement invalide.')
export const kkiapayTransactionIdSchema = z.string().trim().min(1).max(100).regex(/^[\w-]+$/, 'Transaction invalide.')

/** Expiration d'une session Checkout : Stripe impose au moins 30 minutes. */
export function stripeCheckoutExpiresAt(): number {
  return Math.floor(Date.now() / 1000) + 31 * 60
}

/** Rapprochement d'une tentative Stripe : relue après l'expiration de sa session (filet si un webhook manque). */
export function stripeRecheckAt(expiresAtSeconds: number): Date {
  return new Date((expiresAtSeconds + 5 * 60) * 1000)
}
