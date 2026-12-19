import { resetConfigCache } from '~~/server/utils/config'
import { hashToken, keyedHash, signToken } from '~~/server/utils/tokens'
import { TEST_ENV } from './env'

/** Signe un jeton avec le secret du serveur de test (lien de vérification, désinscription). */
export function signAsServer(purpose: string, payload: string, ttlSeconds?: number): string {
  process.env.NUXT_APP_SECRET = TEST_ENV.appSecret
  resetConfigCache()
  return signToken(purpose, payload, ttlSeconds)
}

export { hashToken }

/** Empreinte à clé calculée avec le secret du serveur de test (clés Redis dérivées d'une adresse). */
export function keyedHashAsServer(purpose: string, value: string, length?: number): string {
  process.env.NUXT_APP_SECRET = TEST_ENV.appSecret
  resetConfigCache()
  return keyedHash(purpose, value, length)
}
