import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { eventAttendees, events } from '~~/server/db/schema'
import { assertRegistrationOpen, consumeResumeToken, startTicketPayment } from '~~/server/utils/eventRegistration'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { getStripe, kkiapayWidgetConfig } from '~~/server/utils/payments'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { requestLocale } from '~~/server/utils/locale'

const resumeSchema = z.object({
  token: z.string().min(20).max(200),
  paymentProvider: z.enum(['stripe', 'kkiapay']),
})

/**
 * Reprise d'une inscription payante en attente, depuis le lien à usage unique envoyé à l'adresse inscrite
 * (#resume=… sur la page de l'événement). Seul le paiement reprend : nom et coordonnées ne changent pas.
 */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'event-resume', { windowSeconds: 600, maxRequests: 10 })
  const { id } = validateParams(event, idParamSchema)
  const { token, paymentProvider } = await validateBody(event, resumeSchema)

  const attendeeId = await consumeResumeToken(token, id)
  if (!attendeeId) throw httpError(400, 'Ce lien de reprise est invalide, expiré ou déjà utilisé. Refaites une demande d\'inscription pour en recevoir un nouveau.', 'VALIDATION_ERROR')

  const result = await db.transaction(async (tx) => {
    const [evt] = await tx.select().from(events).where(eq(events.id, id)).for('update')
    if (!evt) throw httpError(404, 'Événement introuvable.')
    const [attendee] = await tx.select().from(eventAttendees).where(eq(eventAttendees.id, attendeeId)).limit(1)
    if (!attendee || attendee.eventId !== id) throw httpError(404, 'Inscription introuvable.')
    if (attendee.paymentStatus === 'paid' || attendee.paymentStatus === 'free') return { kind: 'settled' as const }
    if (!evt.isPaid || !evt.priceEur) throw httpError(400, 'Cet événement est gratuit : inscrivez-vous directement.')

    await assertRegistrationOpen(tx, evt, attendee.id)
    if (paymentProvider === 'stripe') getStripe()
    else kkiapayWidgetConfig()

    const [updated] = await tx.update(eventAttendees)
      .set({ paymentStatus: 'pending', paymentProvider, transactionId: null, amountDueEur: evt.priceEur, registeredAt: new Date() })
      .where(eq(eventAttendees.id, attendee.id))
      .returning()
    return { kind: 'resume' as const, evt, attendee: updated!, previousStripeSession: attendee.paymentProvider === 'stripe' ? attendee.transactionId : null }
  })

  if (result.kind === 'settled') return { success: true, status: 'already_registered' }
  logger.info('event.registration_resumed', { eventId: id, attendeeId })
  return startTicketPayment(result.evt, result.attendee, paymentProvider, result.previousStripeSession, requestLocale(event))
})
