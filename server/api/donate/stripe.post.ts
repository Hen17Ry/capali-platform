import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { donations } from '~~/server/db/schema'
import { getConfig } from '~~/server/utils/config'
import { httpError, validateBody } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { donationRequestSchema, eurToCents, getStripe, recordStripeCheckout, stripeCheckoutExpiresAt } from '~~/server/utils/payments'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { localizedPath } from '~~/server/utils/locale'

export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'donate', { windowSeconds: 600, maxRequests: 10 })
  const input = await validateBody(event, donationRequestSchema)
  const stripe = getStripe()
  const { appUrl } = getConfig()

  const [donation] = await db.insert(donations)
    .values({ ...input, method: 'stripe', status: 'pending' })
    .returning({ id: donations.id })
  if (!donation) throw httpError(500, 'Impossible d\'enregistrer le don.')

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: input.email,
      client_reference_id: donation.id,
      metadata: { type: 'donation', donationId: donation.id },
      expires_at: stripeCheckoutExpiresAt(),
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'eur',
          unit_amount: eurToCents(input.amount),
          product_data: {
            name: 'Don à CAP ALI',
            description: 'Soutien à l\'accompagnement des jeunes Africains en France',
            images: [`${appUrl}/logo.png`],
          },
        },
      }],
      success_url: `${appUrl}${localizedPath(event, '/donate/success')}?method=stripe&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}${localizedPath(event, '/')}?donate_cancelled=true`,
    })
    await db.update(donations).set({ transactionId: session.id }).where(eq(donations.id, donation.id))
    await recordStripeCheckout(session, { donationId: donation.id, amountCents: eurToCents(input.amount) })
    return { url: session.url }
  }
  catch (error) {
    await db.update(donations).set({ status: 'failed', updatedAt: new Date() }).where(eq(donations.id, donation.id))
    logger.error('stripe.checkout_create_failed', { error, donationId: donation.id })
    throw httpError(502, 'Le service de paiement est indisponible. Réessayez dans quelques instants.', 'PAYMENT_ERROR')
  }
})
