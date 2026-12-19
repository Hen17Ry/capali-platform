import { defineAdminHandler } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { getAttempt, logPaymentEvent } from '~~/server/utils/paymentAttempts'
import { verifyAttempt } from '~~/server/utils/paymentReconciliation'
import { db } from '~~/server/db'
import { checkKeyRateLimit } from '~~/server/utils/rateLimit'

/**
 * « Vérifier maintenant » : relance une vérification auprès du prestataire. Il n'existe volontairement aucune
 * action pour déclarer un paiement réussi : seul le prestataire peut l'établir.
 */
export default defineAdminHandler(async (event, admin) => {
  const { id } = validateParams(event, idParamSchema)
  await checkKeyRateLimit('admin-payment-verify', admin.id, { windowSeconds: 60, maxRequests: 30 })
  const attempt = await getAttempt(id)
  if (!attempt) throw httpError(404, 'Paiement introuvable.')

  await logPaymentEvent(db, { attemptId: attempt.id, source: 'admin', type: 'manual_check_requested', detail: { adminId: admin.id } })
  const result = await verifyAttempt(attempt, 'admin')
  logger.info('admin.payment_verified', { adminId: admin.id, attemptId: attempt.id, result })
  return { result, attempt: await getAttempt(id) }
})
