/* eslint-disable no-console -- script lancé à la main */
import { E2E_URL } from './env'
import { startE2eStack } from './stack'

/**
 * Lance la pile des tests d'interface et la garde ouverte (mesures Lighthouse, vérifications manuelles) :
 *   npm run e2e:serve      puis   CAPALI_E2E_REUSE=1 npm run test:e2e
 */
const stop = await startE2eStack()
console.log(`Pile de test prête : ${E2E_URL} (Ctrl+C pour arrêter)`)
const shutdown = async () => {
  await stop()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
