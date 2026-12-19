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
  // Informations légales fournies par l'association : leur absence n'empêche pas de démarrer, mais doit se voir.
  const missingLegal = [
    ['NUXT_PUBLIC_LEGAL_PUBLICATION_DIRECTOR', process.env.NUXT_PUBLIC_LEGAL_PUBLICATION_DIRECTOR],
    ['NUXT_PUBLIC_LEGAL_HOST_NAME', process.env.NUXT_PUBLIC_LEGAL_HOST_NAME],
  ].filter(([, value]) => !value).map(([name]) => name)
  if (missingLegal.length) logger.warn('config.legal_incomplete', { missing: missingLegal, message: 'Mentions légales incomplètes : la page les signale « à compléter ».' })
  if (problems.length === 0) return

  logger.error('config.invalid', { problems })
  // eslint-disable-next-line no-console
  console.error(`\nConfiguration de production invalide :\n${problems.map(problem => `  - ${problem}`).join('\n')}\n\nVoir docs/DEPLOYMENT.md et .env.example.\n`)
  process.exit(1)
})
