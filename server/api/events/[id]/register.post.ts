import { z } from 'zod'
import { and, eq, or, sql } from 'drizzle-orm'
import { setResponseStatus } from 'h3'
import { db } from '~~/server/db'
import { eventAttendees, events } from '~~/server/db/schema'
import { getAuthUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { formatEventDate, formatEventLocation } from '~~/server/utils/eventFormat'
import {
  assertRegistrationOpen,
  ownsRegistration,
  REGISTRATION_NOTICE_RESPONSE,
  sendRegistrationNotice,
  startTicketPayment,
} from '~~/server/utils/eventRegistration'
import { emailSchema, httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { confirmStripeTicket, getStripe, kkiapayWidgetConfig } from '~~/server/utils/payments'
import { checkKeyRateLimit, checkRateLimit } from '~~/server/utils/rateLimit'
import { requestLocale } from '~~/server/utils/locale'

const optionalText = (max: number) => z.string().trim().max(max).optional().transform(value => value || null)

const registerSchema = z.object({
  name: z.string().trim().min(2).max(255),
  email: emailSchema,
  phone: optionalText(50),
  profession: optionalText(255),
  paymentProvider: z.enum(['stripe', 'kkiapay']).optional(),
})

/**
 * Inscription à un événement. Une inscription existante pour cette adresse n'est modifiée que par son titulaire
 * (server/utils/eventRegistration.ts) ; pour toute autre personne, la réponse est la même que l'inscription
 * soit confirmée ou en attente, et c'est l'adresse email qui reçoit l'information ou le lien de reprise.
 */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'event-register', { windowSeconds: 600, maxRequests: 10 })
  const { id } = validateParams(event, idParamSchema)
  const input = await validateBody(event, registerSchema)
  // Pas plus de 5 demandes par heure pour une même adresse et un même événement (emails de reprise compris).
  await checkKeyRateLimit('event-register-email', `${id}:${input.email}`, { windowSeconds: 3600, maxRequests: 5 })
  const authUser = await getAuthUser(event)
  const userId = authUser?.id ?? null

  // Un paiement Stripe déjà réglé mais pas encore confirmé (webhook en retard) : on le confirme d'abord.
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
      await confirmStripeTicket(previous, id, 'system').catch(error => logger.warn('event.pending_stripe_confirm_failed', { error }))
    }
  }

  const result = await db.transaction(async (tx) => {
    // Verrou sur l'événement : deux inscriptions simultanées ne peuvent pas dépasser la jauge.
    const [evt] = await tx.select().from(events).where(eq(events.id, id)).for('update')
    if (!evt) throw httpError(404, 'Événement introuvable.')

    const [existing] = await tx.select().from(eventAttendees)
      .where(and(
        eq(eventAttendees.eventId, id),
        userId
          ? or(sql`lower(${eventAttendees.email}) = ${input.email}`, eq(eventAttendees.userId, userId))
          : sql`lower(${eventAttendees.email}) = ${input.email}`,
      ))
      .limit(1)

    if (existing && !ownsRegistration(authUser, existing)) {
      // Quelqu'un qui ne fait que connaître l'adresse : aucune modification, information envoyée à l'adresse.
      return { kind: 'notice' as const, evt, attendee: existing }
    }
    if (existing && (existing.paymentStatus === 'paid' || existing.paymentStatus === 'free')) {
      throw httpError(409, 'Vous êtes déjà inscrit à cet événement.', 'CONFLICT')
    }

    await assertRegistrationOpen(tx, evt, existing?.id)

    const isFree = !evt.isPaid || !evt.priceEur || evt.priceEur <= 0
    if (!isFree) {
      if (!input.paymentProvider) throw httpError(400, 'Choisissez un mode de paiement.', 'VALIDATION_ERROR')
      // Lève une 503 si le moyen de paiement n'est pas configuré, avant de réserver une place.
      if (input.paymentProvider === 'stripe') getStripe()
      else kkiapayWidgetConfig()
    }

    const values = {
      userId: existing?.userId ?? userId,
      name: input.name,
      email: input.email,
      phone: input.phone,
      profession: input.profession,
      paymentStatus: isFree ? 'free' as const : 'pending' as const,
      paymentProvider: isFree ? null : input.paymentProvider!,
      transactionId: null,
      amountDueEur: isFree ? null : evt.priceEur,
      registeredAt: new Date(),
    }
    const [attendee] = existing
      ? await tx.update(eventAttendees).set(values).where(eq(eventAttendees.id, existing.id)).returning()
      : await tx.insert(eventAttendees).values({ eventId: id, ...values }).returning()
    if (!attendee) throw httpError(500, 'Impossible d\'enregistrer l\'inscription.')

    return {
      kind: isFree ? 'free' as const : 'payment' as const,
      evt,
      attendee,
      previousStripeSession: existing?.paymentProvider === 'stripe' ? existing.transactionId : null,
    }
  })

  if (result.kind === 'notice') {
    await sendRegistrationNotice(result.evt, result.attendee)
    setResponseStatus(event, 202)
    return REGISTRATION_NOTICE_RESPONSE
  }

  const { evt, attendee } = result
  if (result.kind === 'free') {
    emailService.sendEventRegistrationConfirmation(input.email, evt.title, formatEventDate(evt.eventDate), formatEventLocation(evt), false)
      .catch(error => logger.error('email.event_confirmation_failed', { error, attendeeId: attendee.id }))
    return { success: true, status: 'free', attendeeId: attendee.id }
  }

  return startTicketPayment(evt, attendee, input.paymentProvider!, result.previousStripeSession, requestLocale(event))
})
