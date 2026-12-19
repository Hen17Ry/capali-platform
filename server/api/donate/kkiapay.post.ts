import { db } from '~~/server/db'
import { donations } from '~~/server/db/schema'
import { httpError, validateBody } from '~~/server/utils/http'
import { createPaymentAttempt } from '~~/server/utils/paymentAttempts'
import { donationRequestSchema, eurToXof, kkiapayWidgetConfig } from '~~/server/utils/payments'
import { checkRateLimit } from '~~/server/utils/rateLimit'

/**
 * Crée un don en attente et sa tentative de paiement, et renvoie les paramètres du widget Kkiapay (montant XOF
 * calculé côté serveur). `partnerId` (référence de la tentative) est transmis au widget : Kkiapay le renvoie dans
 * le webhook et la vérification, ce qui permet de rattacher le paiement même si le navigateur ne revient pas.
 */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'donate', { windowSeconds: 600, maxRequests: 10 })
  const input = await validateBody(event, donationRequestSchema)
  const widget = kkiapayWidgetConfig()

  const amountXof = eurToXof(input.amount)
  const { donation, attempt } = await db.transaction(async (tx) => {
    const [donation] = await tx.insert(donations)
      .values({ ...input, method: 'kkiapay', status: 'pending' })
      .returning({ id: donations.id })
    if (!donation) throw httpError(500, 'Impossible d\'enregistrer le don.')
    const attempt = await createPaymentAttempt(tx, { provider: 'kkiapay', purpose: 'donation', donationId: donation.id, amount: amountXof, currency: 'XOF' })
    return { donation, attempt }
  })

  return { id: donation.id, amountXof, partnerId: attempt.reference, ...widget }
})
