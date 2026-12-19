import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { getConfig } from '../utils/config'
import { logger } from '../utils/logger'
import * as schema from './schema'

const pool = new Pool({
  connectionString: getConfig().databaseUrl,
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
})

// Sans ce gestionnaire, la coupure d'une connexion inactive ferait planter le processus.
pool.on('error', error => logger.error('postgres.pool_error', { error }))

export const db = drizzle(pool, { schema })
export type DB = typeof db

/** Fermeture propre (arrêt du serveur, fin des tests). */
export function closeDb(): Promise<void> {
  return pool.end()
}

/** Vérification de disponibilité (route /api/health). */
export async function pingDb(): Promise<void> {
  await pool.query('select 1')
}
