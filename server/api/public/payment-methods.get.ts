import { getConfig } from '~~/server/utils/config'

/**
 * Moyens de paiement configurés sur cette instance : l'interface ne propose que ceux qui fonctionnent
 * (aucune clé n'est renvoyée, seulement leur présence).
 */
export default defineEventHandler(() => {
  const { stripe, kkiapay } = getConfig()
  return {
    data: {
      stripe: Boolean(stripe.secretKey),
      kkiapay: Boolean(kkiapay.publicKey && kkiapay.secretKey && kkiapay.privateKey),
      kkiapaySandbox: kkiapay.sandbox,
    },
  }
})
