import type Stripe from 'stripe'
import { getHeader, isError, readRawBody } from 'h3'
import { getConfig } from '~~/server/utils/config'
import { httpError } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { confirmStripeSession, failStripeSession, getStripe, syncStripeCharge } from '~~/server/utils/payments'

async function handlePaidSession(session: Stripe.Checkout.Session) {
  try {
    await confirmStripeSession(session, 'webhook')
  }
  catch (error) {
    // Incohérence métier (montant, liaison…) : Stripe ne doit pas réessayer, un humain doit regarder.
    if (isError(error) && error.statusCode < 500) {
      logger.error('payment.reconciliation_needed', { error, checkoutSession: session.id, type: session.metadata?.type })
      return
    }
    throw error // Erreur technique (base indisponible…) : Stripe réessaiera.
  }
}

/**
 * Remboursements (émis depuis le tableau de bord Stripe, jamais par l'application) : quel que soit l'événement
 * reçu, l'état de la charge est relu chez Stripe. Les doublons et le désordre des événements sont donc sans effet.
 */
async function handleRefundEvent(stripeEvent: Stripe.Event) {
  const object = stripeEvent.data.object as { object?: string, id?: string, charge?: string | { id: string } | null }
  const chargeId = object.object === 'charge'
    ? object.id
    : typeof object.charge === 'string' ? object.charge : object.charge?.id
  if (!chargeId) {
    logger.warn('stripe.refund_without_charge', { type: stripeEvent.type })
    return
  }
  const result = await syncStripeCharge(chargeId, 'webhook')
  logger.info('stripe.refund_event', { type: stripeEvent.type, result })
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
      await failStripeSession(stripeEvent.data.object, 'expired', 'webhook')
      break
    case 'checkout.session.async_payment_failed':
      await failStripeSession(stripeEvent.data.object, 'failed', 'webhook')
      break
    case 'charge.refunded':
    case 'charge.refund.updated':
    case 'refund.created':
    case 'refund.updated':
    case 'refund.failed':
      await handleRefundEvent(stripeEvent)
      break
    default:
      break
  }

  return { received: true }
})
