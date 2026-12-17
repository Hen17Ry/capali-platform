import { z } from 'zod'
import { getHeader, readRawBody } from 'h3'
import { getConfig } from '~~/server/utils/config'
import { httpError } from '~~/server/utils/http'
import { isAuthenticKkiapayWebhook, processKkiapayTransaction } from '~~/server/utils/kkiapay'
import { logger } from '~~/server/utils/logger'
import { logPaymentEvent } from '~~/server/utils/paymentAttempts'
import { kkiapayTransactionIdSchema } from '~~/server/utils/payments'
import { db } from '~~/server/db'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const payloadSchema = z.object({
  transactionId: kkiapayTransactionIdSchema,
  partnerId: z.string().trim().max(100).optional().nullable(),
  event: z.string().max(60).optional(),
}).passthrough()

/**
 * Webhook Kkiapay (tableau de bord : Clés API → Webhook). Authentifié par l'en-tête `x-kkiapay-secret`.
 * Le contenu n'est jamais cru : seul l'identifiant de transaction sert, et la transaction est revérifiée auprès de
 * l'API Kkiapay. Réponse 2xx dès que la transaction est enregistrée, même si sa vérification est reportée
 * (Kkiapay ne renvoie que 5 fois, à quelques centaines de millisecondes d'intervalle) : le rapprochement termine.
 */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'kkiapay-webhook', { windowSeconds: 60, maxRequests: 120 })
  const { webhookSecret } = getConfig().kkiapay
  if (!webhookSecret) {
    logger.error('kkiapay.webhook_secret_missing')
    throw httpError(503, 'Webhook non configuré.', 'SERVICE_UNAVAILABLE')
  }

  const raw = (await readRawBody(event, 'utf8')) ?? ''
  if (!isAuthenticKkiapayWebhook(getHeader(event, 'x-kkiapay-secret'), raw, webhookSecret)) {
    logger.warn('kkiapay.webhook_rejected', { reason: getHeader(event, 'x-kkiapay-secret') ? 'bad_secret' : 'missing_secret' })
    throw httpError(401, 'Signature invalide.', 'UNAUTHORIZED')
  }

  let body: unknown
  try {
    body = JSON.parse(raw)
  }
  catch {
    throw httpError(400, 'Corps de requête invalide.', 'VALIDATION_ERROR')
  }
  const parsed = payloadSchema.safeParse(body)
  if (!parsed.success) throw httpError(400, 'Notification incomplète.', 'VALIDATION_ERROR')

  const { transactionId, partnerId, event: kind } = parsed.data
  // Réception enregistrée avant tout traitement : si le serveur s'arrête pendant la vérification, le
  // rapprochement reprend cette transaction (docs/qa/PAYMENT_RECONCILIATION.md §5).
  await logPaymentEvent(db, { attemptId: null, source: 'webhook', type: 'webhook_received', providerReference: transactionId, detail: { partnerId: partnerId || null, event: kind ?? null } })
  const outcome = await processKkiapayTransaction(transactionId, { source: 'webhook', partnerHint: partnerId || null })
  logger.info('kkiapay.webhook_processed', { outcome: outcome.kind, event: kind ?? null })
  return { received: true }
})
