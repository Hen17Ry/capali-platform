import { serverEnv } from '../api/env'

/**
 * Tests de l'interface (Playwright) : build de production sur la pile docker-compose.test.yml, avec des bases
 * dédiées (capali_e2e) pour ne pas interférer avec les tests d'API. Données entièrement fictives (domaine réservé
 * .invalid) ; aucun secret réel, aucun email ni paiement réel (faux services de tests/api/payment-mock.ts).
 */
export const E2E_PORT = Number(process.env.CAPALI_E2E_PORT ?? 3400)
export const E2E_URL = `http://127.0.0.1:${E2E_PORT}`

const PG_ADMIN = process.env.CAPALI_TEST_DATABASE_URL ?? 'postgres://capali_test:capali_test@127.0.0.1:25432/capali_test'

export const E2E_ENV = {
  adminDatabaseUrl: PG_ADMIN,
  databaseUrl: PG_ADMIN.replace(/\/[^/]+$/, '/capali_e2e'),
  redisUrl: (process.env.CAPALI_TEST_REDIS_URL ?? 'redis://:capali_test@127.0.0.1:26379') + '/3',
  mongoUri: (process.env.CAPALI_TEST_MONGODB_URI ?? 'mongodb://capali_test:capali_test@127.0.0.1:27117/capali_forum_test?authSource=admin')
    .replace(/\/[^/?]+\?/, '/capali_e2e?'),
  s3Bucket: 'capali-e2e',
}

/** Mot de passe commun des comptes fictifs (jamais utilisé hors de cette pile de test). */
export const E2E_PASSWORD = 'Capali-e2e-Interface-2026!'
/** Mot de passe des comptes créés pendant les tests : la politique refuse le nom du site (« capali »). */
export const NEW_ACCOUNT_PASSWORD = 'Lanterne-verte-du-Rhone-2027'

/** Comptes fictifs créés par tests/e2e/seed.ts. */
export const ACCOUNTS = {
  admin: 'admin@e2e.capali.invalid',
  newMember: 'nadia.nouvelle@e2e.capali.invalid',
  member: 'yao.membre@e2e.capali.invalid',
  pendingMember: 'ines.attente@e2e.capali.invalid',
  mentor: 'aicha.dossou@demo.capali.invalid',
  fullMentor: 'serge.houngbo@demo.capali.invalid',
  candidate: 'bruno.candidat@e2e.capali.invalid',
} as const

export function e2eServerEnv(mockUrl: string): Record<string, string> {
  return {
    ...serverEnv(mockUrl),
    PORT: String(E2E_PORT),
    NUXT_PUBLIC_APP_URL: E2E_URL,
    NUXT_DATABASE_URL: E2E_ENV.databaseUrl,
    NUXT_REDIS_URL: E2E_ENV.redisUrl,
    NUXT_MONGODB_URI: E2E_ENV.mongoUri,
    NUXT_S3_BUCKET: E2E_ENV.s3Bucket,
    // Comme derrière le proxy de production (un saut) : chaque test envoie sa propre adresse (fixtures.ts,
    // X-Forwarded-For) et a donc ses propres limites de débit (5 connexions par minute et par adresse).
    NUXT_TRUST_PROXY_HOPS: '1',
  }
}
