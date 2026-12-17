import { getConfig, validateProductionConfig } from '../utils/config'
import { logger } from '../utils/logger'

/**
 * Refuse de démarrer en production avec une configuration dangereuse ou incomplète
 * (secret par défaut, URL non https, clé manquante…) plutôt que de tourner en mode dégradé.
 */
export default defineNitroPlugin(() => {
  if (import.meta.prerender) return
  const config = getConfig()
  if (!config.isProduction) return

  const problems = validateProductionConfig(config)
  if (config.allowTestPayments) logger.warn('config.test_payments_allowed', { message: 'Paiements de test acceptés (NUXT_ALLOW_TEST_PAYMENTS) : préproduction uniquement.' })
  if (problems.length === 0) return

  logger.error('config.invalid', { problems })
  // eslint-disable-next-line no-console
  console.error(`\nConfiguration de production invalide :\n${problems.map(problem => `  - ${problem}`).join('\n')}\n\nVoir docs/DEPLOYMENT.md et .env.example.\n`)
  process.exit(1)
})
