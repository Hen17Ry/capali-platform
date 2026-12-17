import Stripe from 'stripe'
import { z } from 'zod'
import { $fetch } from 'ofetch'
import { and, eq, ne } from 'drizzle-orm'
import { db } from '../db'
import { donations, eventAttendees, events } from '../db/schema'
import { getConfig } from './config'
import { emailSchema, httpError, isUniqueViolation } from './http'
import { emailService } from './email'
import { logger } from './logger'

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

export interface KkiapayTransaction {
  status: string
  amount: number
  transactionId: string
  raw: Record<string, unknown>
}

export type KkiapayFetcher = (transactionId: string) => Promise<KkiapayTransaction>

const defaultKkiapayFetcher: KkiapayFetcher = async (transactionId) => {
  const { publicKey, secretKey, privateKey, sandbox, apiBase } = getConfig().kkiapay
  if (!publicKey || !secretKey || !privateKey) {
    throw httpError(503, 'Le paiement Mobile Money est momentanément indisponible.', 'SERVICE_UNAVAILABLE')
  }
  const base = apiBase || (sandbox ? 'https://api-sandbox.kkiapay.me' : 'https://api.kkiapay.me')
  const url = `${base}/api/v1/transactions/status`
  const response = await $fetch<Record<string, unknown>>(url, {
    method: 'POST',
    headers: { 'x-api-key': publicKey, 'x-secret-key': secretKey, 'x-private-key': privateKey },
    body: { transactionId },
    timeout: 15_000,
    retry: 1,
  })
  return {
    status: String(response.status ?? ''),
    amount: Number(response.amount ?? 0),
    transactionId,
    raw: response,
  }
}

let kkiapayFetcher: KkiapayFetcher = defaultKkiapayFetcher

export function fetchKkiapayTransaction(transactionId: string): Promise<KkiapayTransaction> {
  return kkiapayFetcher(transactionId)
}

/** Pour les tests : remplace l'appel à l'API Kkiapay. */
export function setKkiapayFetcher(fetcher: KkiapayFetcher | null): void {
  kkiapayFetcher = fetcher ?? defaultKkiapayFetcher
}

/** Paramètres publics du widget Kkiapay, fournis par le serveur (une seule source de vérité). */
export function kkiapayWidgetConfig() {
  const { publicKey, sandbox } = getConfig().kkiapay
  if (!publicKey) throw httpError(503, 'Le paiement Mobile Money est momentanément indisponible.', 'SERVICE_UNAVAILABLE')
  return { publicKey, sandbox }
}

// ─── Utilitaires ───────────────────────────────────────────────────────────

/** Un même identifiant de transaction ne peut servir qu'à un seul don ou une seule inscription. */
async function assertTransactionUnused(transactionId: string, owner: { donationId?: string, attendeeId?: string }) {
  const [donation] = await db.select({ id: donations.id }).from(donations)
    .where(owner.donationId
      ? and(eq(donations.transactionId, transactionId), ne(donations.id, owner.donationId))
      : eq(donations.transactionId, transactionId))
    .limit(1)
  const [attendee] = await db.select({ id: eventAttendees.id }).from(eventAttendees)
    .where(owner.attendeeId
      ? and(eq(eventAttendees.transactionId, transactionId), ne(eventAttendees.id, owner.attendeeId))
      : eq(eventAttendees.transactionId, transactionId))
    .limit(1)
  if (donation || attendee) {
    throw httpError(409, 'Cette transaction a déjà été utilisée.', 'PAYMENT_ERROR')
  }
}

export function formatEventLocation(evt: { type: string, city: string | null, registrationUrl: string | null }): string {
  return evt.type === 'online'
    ? (evt.registrationUrl || 'Lien communiqué avant l\'événement')
    : (evt.city || 'Lieu communiqué avant l\'événement')
}

export function formatEventDate(date: Date | string): string {
  return new Date(date).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'short' })
}

export type PaymentOutcome = 'completed' | 'already_completed'

// ─── Dons ──────────────────────────────────────────────────────────────────

/** Passe un don en `completed` une seule fois et n'envoie les emails qu'à cette transition. */
async function completeDonation(donationId: string, transactionId: string): Promise<PaymentOutcome> {
  let updated
  try {
    [updated] = await db.update(donations)
      .set({ status: 'completed', transactionId, updatedAt: new Date() })
      .where(and(eq(donations.id, donationId), ne(donations.status, 'completed')))
      .returning()
  }
  catch (error) {
    if (isUniqueViolation(error)) throw httpError(409, 'Cette transaction a déjà été utilisée.', 'PAYMENT_ERROR')
    throw error
  }
  if (!updated) return 'already_completed'

  const amount = `${updated.amount} €`
  emailService.sendDonationConfirmation(updated.email, amount, new Date().toLocaleDateString('fr-FR'))
    .catch(error => logger.error('email.donation_confirmation_failed', { error, donationId }))
  emailService.sendAdminAlert('Nouveau don reçu', `Un don de ${amount} (${updated.method}) a été effectué par ${updated.firstName} ${updated.lastName}.`)
    .catch(error => logger.error('email.admin_alert_failed', { error, donationId }))
  return 'completed'
}

/**
 * Vérifie une session Stripe Checkout de don : elle doit être celle créée pour ce don (même id stocké),
 * payée, en euros et du bon montant.
 */
export async function confirmStripeDonation(session: Stripe.Checkout.Session): Promise<PaymentOutcome> {
  const donationId = session.client_reference_id
  if (!donationId || session.metadata?.type !== 'donation') {
    throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
  }
  const [donation] = await db.select().from(donations).where(eq(donations.id, donationId)).limit(1)
  if (!donation || donation.method !== 'stripe' || donation.transactionId !== session.id) {
    throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
  }
  if (donation.status === 'completed') return 'already_completed'
  if (session.payment_status !== 'paid') throw httpError(402, 'Le paiement n\'est pas finalisé.', 'PAYMENT_ERROR')
  if (session.currency !== 'eur' || session.amount_total !== eurToCents(donation.amount)) {
    logger.warn('payment.amount_mismatch', { donationId, expected: eurToCents(donation.amount), received: session.amount_total })
    throw httpError(400, 'Le montant payé ne correspond pas au don.', 'PAYMENT_ERROR')
  }
  return completeDonation(donation.id, session.id)
}

export async function confirmKkiapayDonation(donationId: string, transactionId: string): Promise<PaymentOutcome> {
  const [donation] = await db.select().from(donations).where(eq(donations.id, donationId)).limit(1)
  if (!donation || donation.method !== 'kkiapay') throw httpError(404, 'Don introuvable.')
  if (donation.status === 'completed') {
    if (donation.transactionId === transactionId) return 'already_completed'
    throw httpError(409, 'Ce don est déjà réglé.', 'PAYMENT_ERROR')
  }

  await assertTransactionUnused(transactionId, { donationId })
  const transaction = await fetchKkiapayTransaction(transactionId)
  if (transaction.status !== 'SUCCESS') throw httpError(402, 'Le paiement n\'est pas finalisé.', 'PAYMENT_ERROR')
  const expected = eurToXof(donation.amount)
  if (transaction.amount < expected) {
    logger.warn('payment.amount_mismatch', { donationId, expected, received: transaction.amount })
    throw httpError(400, 'Le montant payé ne correspond pas au don.', 'PAYMENT_ERROR')
  }
  return completeDonation(donation.id, transactionId)
}

export async function failStripeDonation(session: Stripe.Checkout.Session): Promise<void> {
  if (!session.client_reference_id) return
  await db.update(donations)
    .set({ status: 'failed', updatedAt: new Date() })
    .where(and(
      eq(donations.id, session.client_reference_id),
      eq(donations.transactionId, session.id),
      eq(donations.status, 'pending'),
    ))
}

// ─── Billets d'événements ──────────────────────────────────────────────────

async function completeAttendee(attendeeId: string, transactionId: string): Promise<PaymentOutcome> {
  let updated
  try {
    [updated] = await db.update(eventAttendees)
      .set({ paymentStatus: 'paid', transactionId })
      .where(and(eq(eventAttendees.id, attendeeId), eq(eventAttendees.paymentStatus, 'pending')))
      .returning()
  }
  catch (error) {
    if (isUniqueViolation(error)) throw httpError(409, 'Cette transaction a déjà été utilisée.', 'PAYMENT_ERROR')
    throw error
  }
  if (!updated) return 'already_completed'

  const [evt] = await db.select().from(events).where(eq(events.id, updated.eventId)).limit(1)
  if (evt) {
    emailService.sendEventRegistrationConfirmation(
      updated.email,
      evt.title,
      formatEventDate(evt.eventDate),
      formatEventLocation(evt),
      true,
      evt.priceEur ?? 0,
      transactionId,
    ).catch(error => logger.error('email.event_confirmation_failed', { error, attendeeId }))
    emailService.sendAdminAlert('Nouvelle inscription payante', `${updated.name} a réglé ${evt.priceEur ?? 0} € pour « ${evt.title} ».`)
      .catch(error => logger.error('email.admin_alert_failed', { error, attendeeId }))
  }
  return 'completed'
}

/** Prix annoncé lors de l'inscription (inscriptions antérieures à son enregistrement : prix actuel de l'événement). */
function ticketPrice(attendee: { amountDueEur: number | null }, evt: { priceEur: number | null }): number {
  return attendee.amountDueEur ?? evt.priceEur ?? 0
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

export async function confirmStripeTicket(session: Stripe.Checkout.Session, expectedEventId?: string): Promise<PaymentOutcome> {
  const attendeeId = session.client_reference_id
  if (!attendeeId || session.metadata?.type !== 'event_registration') {
    throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
  }
  const { attendee, event: evt } = await loadPayableAttendee(attendeeId, expectedEventId)
  if (session.metadata?.eventId !== evt.id || attendee.paymentProvider !== 'stripe' || attendee.transactionId !== session.id) {
    throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
  }
  if (attendee.paymentStatus === 'paid') return 'already_completed'
  if (session.payment_status !== 'paid') throw httpError(402, 'Le paiement n\'est pas finalisé.', 'PAYMENT_ERROR')
  const expected = eurToCents(ticketPrice(attendee, evt))
  if (session.currency !== 'eur' || session.amount_total !== expected) {
    logger.warn('payment.amount_mismatch', { attendeeId, expected, received: session.amount_total })
    throw httpError(400, 'Le montant payé ne correspond pas au billet.', 'PAYMENT_ERROR')
  }
  return completeAttendee(attendee.id, session.id)
}

export async function confirmKkiapayTicket(attendeeId: string, transactionId: string, expectedEventId: string): Promise<PaymentOutcome> {
  const { attendee, event: evt } = await loadPayableAttendee(attendeeId, expectedEventId)
  if (attendee.paymentProvider !== 'kkiapay') throw httpError(400, 'Mode de paiement incohérent.', 'PAYMENT_ERROR')
  if (attendee.paymentStatus === 'paid') {
    if (attendee.transactionId === transactionId) return 'already_completed'
    throw httpError(409, 'Cette inscription est déjà réglée.', 'PAYMENT_ERROR')
  }
  if (attendee.paymentStatus !== 'pending') throw httpError(400, 'Cette inscription n\'attend pas de paiement.', 'PAYMENT_ERROR')

  await assertTransactionUnused(transactionId, { attendeeId })
  const transaction = await fetchKkiapayTransaction(transactionId)
  if (transaction.status !== 'SUCCESS') throw httpError(402, 'Le paiement n\'est pas finalisé.', 'PAYMENT_ERROR')
  const expected = eurToXof(ticketPrice(attendee, evt))
  if (transaction.amount < expected) {
    logger.warn('payment.amount_mismatch', { attendeeId, expected, received: transaction.amount })
    throw httpError(400, 'Le montant payé ne correspond pas au billet.', 'PAYMENT_ERROR')
  }
  return completeAttendee(attendee.id, transactionId)
}

export async function failStripeTicket(session: Stripe.Checkout.Session): Promise<void> {
  if (!session.client_reference_id) return
  await db.update(eventAttendees)
    .set({ paymentStatus: 'failed' })
    .where(and(
      eq(eventAttendees.id, session.client_reference_id),
      eq(eventAttendees.transactionId, session.id),
      eq(eventAttendees.paymentStatus, 'pending'),
    ))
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
