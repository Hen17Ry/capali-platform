import { z } from 'zod'
import { uuidSchema, validateBody } from '~~/server/utils/http'
import { confirmKkiapayDonation, kkiapayTransactionIdSchema } from '~~/server/utils/payments'
import { checkRateLimit } from '~~/server/utils/rateLimit'

/**
 * Confirmation d'un don Mobile Money : statut et montant vérifiés auprès de l'API Kkiapay,
 * transaction utilisable une seule fois. Un échec ne modifie pas le don (pas de passage en `failed` par un tiers).
 */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'payment-verify', { windowSeconds: 60, maxRequests: 20 })
  const { donationId, transactionId } = await validateBody(event, z.object({
    donationId: uuidSchema,
    transactionId: kkiapayTransactionIdSchema,
  }))
  const status = await confirmKkiapayDonation(donationId, transactionId)
  return { success: true, status }
})
