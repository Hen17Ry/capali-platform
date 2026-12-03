import { z } from 'zod'
import { httpError, idParamSchema, uuidSchema, validateBody, validateParams } from '~~/server/utils/http'
import {
  confirmKkiapayTicket,
  confirmStripeTicket,
  getStripe,
  kkiapayTransactionIdSchema,
  stripeSessionIdSchema,
} from '~~/server/utils/payments'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const verifySchema = z.discriminatedUnion('provider', [
  z.object({ provider: z.literal('stripe'), attendeeId: uuidSchema, sessionId: stripeSessionIdSchema }),
  z.object({ provider: z.literal('kkiapay'), attendeeId: uuidSchema, transactionId: kkiapayTransactionIdSchema }),
])

/**
 * Confirmation d'un billet au retour du paiement. Le paiement doit être celui créé pour cette inscription
 * et cet événement, du bon montant, et n'avoir servi à rien d'autre. Idempotent.
 */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'payment-verify', { windowSeconds: 60, maxRequests: 20 })
  const { id: eventId } = validateParams(event, idParamSchema)
  const input = await validateBody(event, verifySchema)

  if (input.provider === 'stripe') {
    const session = await getStripe().checkout.sessions.retrieve(input.sessionId)
    if (session.client_reference_id !== input.attendeeId) throw httpError(400, 'Session de paiement invalide.', 'PAYMENT_ERROR')
    const status = await confirmStripeTicket(session, eventId)
    return { success: true, status }
  }

  const status = await confirmKkiapayTicket(input.attendeeId, input.transactionId, eventId)
  return { success: true, status }
})
