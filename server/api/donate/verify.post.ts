import { z } from 'zod'
import { validateBody } from '~~/server/utils/http'
import { confirmStripeDonation, getStripe, stripeSessionIdSchema } from '~~/server/utils/payments'
import { checkRateLimit } from '~~/server/utils/rateLimit'

/** Confirmation au retour de Stripe Checkout (le webhook fait la même chose côté serveur). Idempotent. */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'payment-verify', { windowSeconds: 60, maxRequests: 20 })
  const { sessionId } = await validateBody(event, z.object({ sessionId: stripeSessionIdSchema }))
  const session = await getStripe().checkout.sessions.retrieve(sessionId)
  const status = await confirmStripeDonation(session)
  return { success: true, status }
})
