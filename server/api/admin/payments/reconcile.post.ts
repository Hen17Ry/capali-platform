import { defineAdminHandler } from '~~/server/utils/auth'
import { httpError } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { reconcilePayments } from '~~/server/utils/paymentReconciliation'
import { withLock } from '~~/server/utils/redis'

/** Lance tout de suite le rapprochement planifié (même verrou : jamais deux passes en parallèle). */
export default defineAdminHandler(async (_event, admin) => {
  const report = await withLock('cron:payment-reconciliation', 5 * 60, () => reconcilePayments())
  if (!report) throw httpError(409, 'Un rapprochement est déjà en cours. Réessayez dans un instant.', 'CONFLICT')
  logger.info('admin.payment_reconciliation', { adminId: admin.id, ...report })
  return report
})
