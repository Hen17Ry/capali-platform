import { db } from '~~/server/db'
import { donations } from '~~/server/db/schema'
import { httpError, validateBody } from '~~/server/utils/http'
import { donationRequestSchema, eurToXof, kkiapayWidgetConfig } from '~~/server/utils/payments'
import { checkRateLimit } from '~~/server/utils/rateLimit'

/** Crée un don en attente et renvoie les paramètres du widget Kkiapay (montant XOF calculé côté serveur). */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'donate', { windowSeconds: 600, maxRequests: 10 })
  const input = await validateBody(event, donationRequestSchema)
  const widget = kkiapayWidgetConfig()

  const [donation] = await db.insert(donations)
    .values({ ...input, method: 'kkiapay', status: 'pending' })
    .returning({ id: donations.id })
  if (!donation) throw httpError(500, 'Impossible d\'enregistrer le don.')

  return { id: donation.id, amountXof: eurToXof(input.amount), ...widget }
})
