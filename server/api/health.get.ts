import mongoose from 'mongoose'
import { setResponseHeader, setResponseStatus } from 'h3'
import { pingDb } from '~~/server/db'
import { getRedis } from '~~/server/utils/redis'

type Check = 'ok' | 'down'

async function probe(check: () => Promise<unknown>, timeoutMs = 2000): Promise<Check> {
  try {
    await Promise.race([
      check(),
      new Promise((_resolve, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
    ])
    return 'ok'
  }
  catch {
    return 'down'
  }
}

/**
 * Sonde de santé (healthcheck Docker, supervision) : 200 si PostgreSQL et Redis répondent, 503 sinon.
 * MongoDB (forum, messagerie) est signalé sans rendre l'application indisponible : le reste du site fonctionne sans.
 */
export default defineEventHandler(async (event) => {
  const [database, redis] = await Promise.all([
    probe(() => pingDb()),
    probe(() => getRedis().ping()),
  ])
  const mongo: Check = mongoose.connection.readyState === 1 ? 'ok' : 'down'
  const healthy = database === 'ok' && redis === 'ok'

  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (!healthy) setResponseStatus(event, 503)
  return { status: healthy ? (mongo === 'ok' ? 'ok' : 'degraded') : 'down', checks: { database, redis, mongo } }
})
