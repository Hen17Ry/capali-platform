import type Stripe from 'stripe'
import { getHeader, isError, readRawBody } from 'h3'
import { getConfig } from '~~/server/utils/config'
import { httpError } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import {
  confirmStripeDonation,
  confirmStripeTicket,
  failStripeDonation,
  failStripeTicket,
  getStripe,
} from '~~/server/utils/payments'

async function handlePaidSession(session: Stripe.Checkout.Session) {
  try {
    if (session.metadata?.type === 'donation') await confirmStripeDonation(session)
    else if (session.metadata?.type === 'event_registration') await confirmStripeTicket(session)
    else logger.warn('stripe.webhook_unknown_session', { sessionId: session.id })
  }
  catch (error) {
    // Incohérence métier (montant, liaison…) : Stripe ne doit pas réessayer, un humain doit regarder.
    if (isError(error) && error.statusCode < 500) {
      logger.error('payment.reconciliation_needed', { error, sessionId: session.id, type: session.metadata?.type })
      return
    }
    throw error // Erreur technique (base indisponible…) : Stripe réessaiera.
  }
}

async function handleFailedSession(session: Stripe.Checkout.Session) {
  if (session.metadata?.type === 'donation') await failStripeDonation(session)
  else if (session.metadata?.type === 'event_registration') await failStripeTicket(session)
}

/** Webhook Stripe : refusé tant que le secret de signature n'est pas configuré. */
export default defineEventHandler(async (event) => {
  const { webhookSecret } = getConfig().stripe
  if (!webhookSecret) {
    logger.error('stripe.webhook_secret_missing')
    throw httpError(503, 'Webhook non configuré.', 'SERVICE_UNAVAILABLE')
  }

  const signature = getHeader(event, 'stripe-signature')
  const payload = await readRawBody(event, false)
  if (!payload || !signature) throw httpError(400, 'Signature manquante.')

  let stripeEvent: Stripe.Event
  try {
    stripeEvent = getStripe().webhooks.constructEvent(payload, signature, webhookSecret)
  }
  catch {
    throw httpError(400, 'Signature invalide.')
  }

  switch (stripeEvent.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      const session = stripeEvent.data.object
      if (session.payment_status === 'paid') await handlePaidSession(session)
      break
    }
    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed':
      await handleFailedSession(stripeEvent.data.object)
      break
    default:
      break
  }

  return { received: true }
})
