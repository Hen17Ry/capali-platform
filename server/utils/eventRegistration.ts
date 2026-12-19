import { and, eq, gt, inArray, ne, or, sql } from 'drizzle-orm'
import { db } from '../db'
import type { events } from '../db/schema'
import { eventAttendees } from '../db/schema'
import type { AuthUser } from './auth'
import { getConfig } from './config'
import { emailService } from './email'
import { formatEventDate } from './eventFormat'
import { httpError } from './http'
import { type AppLocale, pathForLocale } from './locale'
import { logger } from './logger'
import { createPaymentAttempt } from './paymentAttempts'
import { eurToCents, eurToXof, getStripe, kkiapayWidgetConfig, PENDING_PAYMENT_TTL_MS, recordStripeCheckout, stripeCheckoutExpiresAt } from './payments'
import { getRedis } from './redis'
import { generateToken, hashToken } from './tokens'

/**
 * Inscriptions aux événements (P3-8) : une inscription existante n'est jamais modifiée par quelqu'un qui connaît
 * seulement l'adresse email. Son titulaire (compte lié, ou compte dont l'adresse vérifiée est la même) peut la
 * reprendre directement ; sinon, un lien de reprise à usage unique, valable 30 minutes, est envoyé à l'adresse.
 */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type EventRow = typeof events.$inferSelect
type AttendeeRow = typeof eventAttendees.$inferSelect

const RESUME_TTL_SECONDS = 30 * 60
const resumeKey = (token: string) => `event-resume:${hashToken(token)}`

/** La personne connectée est-elle titulaire de cette inscription ? */
export function ownsRegistration(user: AuthUser | null, attendee: AttendeeRow): boolean {
  if (!user) return false
  if (attendee.userId && attendee.userId === user.id) return true
  return Boolean(user.emailVerifiedAt) && user.email.toLowerCase() === attendee.email.toLowerCase()
}

/** Places occupées : inscriptions confirmées et paiements encore en cours (ils réservent leur place). */
const seatHoldingAttendee = (now: Date) => or(
  inArray(eventAttendees.paymentStatus, ['paid', 'free']),
  and(eq(eventAttendees.paymentStatus, 'pending'), gt(eventAttendees.registeredAt, new Date(now.getTime() - PENDING_PAYMENT_TTL_MS))),
)

type RegistrationEvent = Pick<EventRow, 'eventDate' | 'registrationDeadline' | 'isLimited' | 'maxAttendees'>
export type RegistrationStatus = 'open' | 'closed' | 'full' | 'past'

/** État des inscriptions affiché aux visiteurs ; même règle que celle appliquée à l'inscription. */
export function registrationStatus(evt: RegistrationEvent, reservedSeats: number, now = new Date()): { status: RegistrationStatus, seatsLeft: number | null } {
  const seatsLeft = evt.isLimited && evt.maxAttendees ? Math.max(0, evt.maxAttendees - reservedSeats) : null
  if (evt.eventDate < now) return { status: 'past', seatsLeft }
  if (evt.registrationDeadline && evt.registrationDeadline < now) return { status: 'closed', seatsLeft }
  if (seatsLeft === 0) return { status: 'full', seatsLeft }
  return { status: 'open', seatsLeft }
}

/** Places occupées par événement (événements à jauge uniquement), en une requête. */
export async function reservedSeatsByEvent(eventIds: string[], now = new Date()): Promise<Map<string, number>> {
  if (eventIds.length === 0) return new Map()
  const rows = await db.select({ eventId: eventAttendees.eventId, count: sql<number>`count(*)::int` }).from(eventAttendees)
    .where(and(inArray(eventAttendees.eventId, eventIds), seatHoldingAttendee(now)))
    .groupBy(eventAttendees.eventId)
  return new Map(rows.map(row => [row.eventId, row.count]))
}

/** Date limite, événement passé et jauge (paiements en cours compris), dans la transaction qui verrouille l'événement. */
export async function assertRegistrationOpen(tx: Tx, evt: EventRow, excludeAttendeeId?: string): Promise<void> {
  const now = new Date()
  if (evt.eventDate < now) throw httpError(400, 'Cet événement est terminé.')
  if (evt.registrationDeadline && evt.registrationDeadline < now) throw httpError(400, 'Les inscriptions sont closes.')
  if (!evt.isLimited || !evt.maxAttendees) return
  const [row] = await tx.select({ count: sql<number>`count(*)::int` }).from(eventAttendees)
    .where(and(
      eq(eventAttendees.eventId, evt.id),
      excludeAttendeeId ? ne(eventAttendees.id, excludeAttendeeId) : undefined,
      seatHoldingAttendee(now),
    ))
  if ((row?.count ?? 0) >= evt.maxAttendees) throw httpError(409, 'Cet événement est complet.', 'CONFLICT')
}

/** Lance le paiement d'un billet (Stripe Checkout ou widget Kkiapay) pour une inscription en attente. */
export async function startTicketPayment(evt: EventRow, attendee: AttendeeRow, provider: 'stripe' | 'kkiapay', previousStripeSession: string | null, locale: AppLocale = 'fr') {
  const price = attendee.amountDueEur ?? evt.priceEur ?? 0
  if (provider === 'kkiapay') {
    const amountXof = eurToXof(price)
    const attempt = await createPaymentAttempt(db, { provider: 'kkiapay', purpose: 'event_ticket', attendeeId: attendee.id, amount: amountXof, currency: 'XOF' })
    return {
      success: true,
      status: 'pending' as const,
      provider: 'kkiapay' as const,
      attendeeId: attendee.id,
      amountEur: price,
      amountXof,
      partnerId: attempt.reference,
      ...kkiapayWidgetConfig(),
    }
  }

  const stripe = getStripe()
  // Une session Stripe précédente pour cette inscription : on l'annule pour ne pas pouvoir payer deux fois.
  if (previousStripeSession?.startsWith('cs_')) {
    await stripe.checkout.sessions.expire(previousStripeSession).catch(() => undefined)
  }
  const { appUrl } = getConfig()
  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: attendee.email,
      client_reference_id: attendee.id,
      metadata: { type: 'event_registration', eventId: evt.id, attendeeId: attendee.id },
      expires_at: stripeCheckoutExpiresAt(),
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: eurToCents(price),
          product_data: {
            name: `Billet : ${evt.title}`.slice(0, 250),
            description: `Inscription à l'événement du ${new Date(evt.eventDate).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}`,
          },
        },
      }],
      success_url: `${appUrl}${pathForLocale(locale, `/events/${evt.id}`)}?payment=success&session_id={CHECKOUT_SESSION_ID}&attendeeId=${attendee.id}`,
      cancel_url: `${appUrl}${pathForLocale(locale, `/events/${evt.id}`)}?payment=canceled`,
    })
    await db.update(eventAttendees).set({ transactionId: session.id }).where(eq(eventAttendees.id, attendee.id))
    await recordStripeCheckout(session, { attendeeId: attendee.id, amountCents: eurToCents(price) })
    return { success: true, status: 'pending' as const, provider: 'stripe' as const, checkoutUrl: session.url }
  }
  catch (error) {
    await db.update(eventAttendees).set({ paymentStatus: 'failed' }).where(and(eq(eventAttendees.id, attendee.id), eq(eventAttendees.paymentStatus, 'pending')))
    logger.error('stripe.checkout_create_failed', { error, attendeeId: attendee.id })
    throw httpError(502, 'Le service de paiement est indisponible. Réessayez dans quelques instants.', 'PAYMENT_ERROR')
  }
}

/** Réponse identique, que l'adresse ait déjà une inscription ou non : rien n'est révélé au demandeur. */
export const REGISTRATION_NOTICE_RESPONSE = {
  success: true,
  status: 'check_email' as const,
  message: 'Une inscription existe déjà pour cette adresse email. Un message vient d\'y être envoyé pour la retrouver ou la reprendre.',
}

/**
 * Prévient le titulaire de l'adresse : inscription confirmée (rien à faire) ou lien de reprise à usage unique
 * (inscription payante en attente de paiement). L'inscription elle-même n'est pas modifiée.
 */
export async function sendRegistrationNotice(evt: EventRow, attendee: AttendeeRow): Promise<void> {
  const settled = attendee.paymentStatus === 'paid' || attendee.paymentStatus === 'free'
  let resumeLink: string | null = null
  if (!settled) {
    const token = generateToken()
    await getRedis().set(resumeKey(token), JSON.stringify({ attendeeId: attendee.id, eventId: evt.id }), 'EX', RESUME_TTL_SECONDS)
    // Fragment (#resume=…) : le jeton n'est jamais envoyé au serveur avec la page ni journalisé.
    resumeLink = `${getConfig().appUrl}/events/${evt.id}#resume=${encodeURIComponent(token)}`
  }
  await emailService.sendEventRegistrationNotice(attendee.email, evt.title, formatEventDate(evt.eventDate), evt.id, resumeLink)
  logger.info('event.registration_notice_sent', { eventId: evt.id, attendeeId: attendee.id, resume: Boolean(resumeLink) })
}

/** Consomme un lien de reprise (une seule fois, même en cas de requêtes simultanées). */
export async function consumeResumeToken(token: string, eventId: string): Promise<string | null> {
  const raw = await getRedis().getdel(resumeKey(token))
  if (!raw) return null
  try {
    const payload = JSON.parse(raw) as { attendeeId?: string, eventId?: string }
    return payload.eventId === eventId && payload.attendeeId ? payload.attendeeId : null
  }
  catch {
    return null
  }
}
