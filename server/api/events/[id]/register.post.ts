import { z } from 'zod'
import { and, eq, gt, inArray, ne, or, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { eventAttendees, events } from '~~/server/db/schema'
import { getAuthUser } from '~~/server/utils/auth'
import { getConfig } from '~~/server/utils/config'
import { emailService } from '~~/server/utils/email'
import { emailSchema, httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { formatEventDate, formatEventLocation } from '~~/server/utils/eventFormat'
import { createPaymentAttempt } from '~~/server/utils/paymentAttempts'
import {
  confirmStripeTicket,
  eurToCents,
  eurToXof,
  getStripe,
  kkiapayWidgetConfig,
  PENDING_PAYMENT_TTL_MS,
  recordStripeCheckout,
  stripeCheckoutExpiresAt,
} from '~~/server/utils/payments'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const optionalText = (max: number) => z.string().trim().max(max).optional().transform(value => value || null)

const registerSchema = z.object({
  name: z.string().trim().min(2).max(255),
  email: emailSchema,
  phone: optionalText(50),
  profession: optionalText(255),
  paymentProvider: z.enum(['stripe', 'kkiapay']).optional(),
})

export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'event-register', { windowSeconds: 600, maxRequests: 10 })
  const { id } = validateParams(event, idParamSchema)
  const input = await validateBody(event, registerSchema)
  const authUser = await getAuthUser(event)
  const userId = authUser?.id ?? null

  // Un paiement Stripe déjà réglé mais pas encore confirmé (webhook en retard) : on le confirme au lieu d'en créer un autre.
  const [pendingStripe] = await db.select({ transactionId: eventAttendees.transactionId }).from(eventAttendees)
    .where(and(
      eq(eventAttendees.eventId, id),
      sql`lower(${eventAttendees.email}) = ${input.email}`,
      eq(eventAttendees.paymentStatus, 'pending'),
      eq(eventAttendees.paymentProvider, 'stripe'),
    ))
    .limit(1)
  if (pendingStripe?.transactionId?.startsWith('cs_')) {
    const previous = await getStripe().checkout.sessions.retrieve(pendingStripe.transactionId).catch(() => null)
    if (previous?.payment_status === 'paid') {
      await confirmStripeTicket(previous, id)
      throw httpError(409, 'Votre paiement a bien été reçu : vous êtes inscrit à cet événement.', 'CONFLICT')
    }
  }

  const result = await db.transaction(async (tx) => {
    // Verrou sur l'événement : deux inscriptions simultanées ne peuvent pas dépasser la jauge.
    const [evt] = await tx.select().from(events).where(eq(events.id, id)).for('update')
    if (!evt) throw httpError(404, 'Événement introuvable.')

    const now = new Date()
    if (evt.eventDate < now) throw httpError(400, 'Cet événement est terminé.')
    if (evt.registrationDeadline && evt.registrationDeadline < now) throw httpError(400, 'Les inscriptions sont closes.')

    const [existing] = await tx.select().from(eventAttendees)
      .where(and(
        eq(eventAttendees.eventId, id),
        userId
          ? or(sql`lower(${eventAttendees.email}) = ${input.email}`, eq(eventAttendees.userId, userId))
          : sql`lower(${eventAttendees.email}) = ${input.email}`,
      ))
      .limit(1)
    if (existing && (existing.paymentStatus === 'paid' || existing.paymentStatus === 'free')) {
      throw httpError(409, 'Vous êtes déjà inscrit à cet événement.', 'CONFLICT')
    }

    if (evt.isLimited && evt.maxAttendees) {
      // Les paiements en cours réservent leur place pendant la durée de validité du paiement.
      const reservedSince = new Date(now.getTime() - PENDING_PAYMENT_TTL_MS)
      const [row] = await tx.select({ count: sql<number>`count(*)::int` }).from(eventAttendees)
        .where(and(
          eq(eventAttendees.eventId, id),
          existing ? ne(eventAttendees.id, existing.id) : undefined,
          or(
            inArray(eventAttendees.paymentStatus, ['paid', 'free']),
            and(eq(eventAttendees.paymentStatus, 'pending'), gt(eventAttendees.registeredAt, reservedSince)),
          ),
        ))
      if ((row?.count ?? 0) >= evt.maxAttendees) throw httpError(409, 'Cet événement est complet.', 'CONFLICT')
    }

    const isFree = !evt.isPaid || !evt.priceEur || evt.priceEur <= 0
    if (!isFree) {
      if (!input.paymentProvider) throw httpError(400, 'Choisissez un mode de paiement.', 'VALIDATION_ERROR')
      // Lève une 503 si le moyen de paiement n'est pas configuré, avant de réserver une place.
      if (input.paymentProvider === 'stripe') getStripe()
      else kkiapayWidgetConfig()
    }

    const values = {
      userId,
      name: input.name,
      email: input.email,
      phone: input.phone,
      profession: input.profession,
      paymentStatus: isFree ? 'free' as const : 'pending' as const,
      paymentProvider: isFree ? null : input.paymentProvider!,
      transactionId: null,
      amountDueEur: isFree ? null : evt.priceEur,
      registeredAt: now,
    }
    const [attendee] = existing
      ? await tx.update(eventAttendees).set(values).where(eq(eventAttendees.id, existing.id)).returning()
      : await tx.insert(eventAttendees).values({ eventId: id, ...values }).returning()
    if (!attendee) throw httpError(500, 'Impossible d\'enregistrer l\'inscription.')

    return { evt, attendee, isFree, previousStripeSession: existing?.paymentProvider === 'stripe' ? existing.transactionId : null }
  })

  const { evt, attendee, isFree, previousStripeSession } = result

  if (isFree) {
    emailService.sendEventRegistrationConfirmation(input.email, evt.title, formatEventDate(evt.eventDate), formatEventLocation(evt), false)
      .catch(error => logger.error('email.event_confirmation_failed', { error, attendeeId: attendee.id }))
    return { success: true, status: 'free', attendeeId: attendee.id }
  }

  if (input.paymentProvider === 'kkiapay') {
    const amountXof = eurToXof(evt.priceEur ?? 0)
    const attempt = await createPaymentAttempt(db, { provider: 'kkiapay', purpose: 'event_ticket', attendeeId: attendee.id, amount: amountXof, currency: 'XOF' })
    return {
      success: true,
      status: 'pending',
      provider: 'kkiapay',
      attendeeId: attendee.id,
      amountEur: evt.priceEur ?? 0,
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
      customer_email: input.email,
      client_reference_id: attendee.id,
      metadata: { type: 'event_registration', eventId: evt.id, attendeeId: attendee.id },
      expires_at: stripeCheckoutExpiresAt(),
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: eurToCents(evt.priceEur ?? 0),
          product_data: {
            name: `Billet : ${evt.title}`.slice(0, 250),
            description: `Inscription à l'événement du ${new Date(evt.eventDate).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })}`,
          },
        },
      }],
      success_url: `${appUrl}/events/${evt.id}?payment=success&session_id={CHECKOUT_SESSION_ID}&attendeeId=${attendee.id}`,
      cancel_url: `${appUrl}/events/${evt.id}?payment=canceled`,
    })
    await db.update(eventAttendees).set({ transactionId: session.id }).where(eq(eventAttendees.id, attendee.id))
    await recordStripeCheckout(session, { attendeeId: attendee.id, amountCents: eurToCents(evt.priceEur ?? 0) })
    return { success: true, status: 'pending', provider: 'stripe', checkoutUrl: session.url }
  }
  catch (error) {
    await db.update(eventAttendees).set({ paymentStatus: 'failed' }).where(eq(eventAttendees.id, attendee.id))
    logger.error('stripe.checkout_create_failed', { error, attendeeId: attendee.id })
    throw httpError(502, 'Le service de paiement est indisponible. Réessayez dans quelques instants.', 'PAYMENT_ERROR')
  }
})
