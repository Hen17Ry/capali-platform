import crypto from 'node:crypto'
import Redis from 'ioredis'
import { getConfig } from './config'
import { logger } from './logger'

let redisInstance: Redis | null = null

export function getRedis(): Redis {
  if (!redisInstance) {
    redisInstance = new Redis(getConfig().redisUrl, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
    })
    redisInstance.on('error', error => logger.error('redis.error', { error }))
    redisInstance.on('connect', () => logger.info('redis.connected'))
  }
  return redisInstance
}

/** Pour les tests. */
export function setRedisClient(client: Redis | null): void {
  redisInstance = client
}

const RELEASE_SCRIPT = 'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end'

/**
 * Verrou distribué : renvoie une fonction de libération, ou `null` si une autre instance le détient.
 * Le délai d'expiration libère le verrou si le processus s'arrête en cours de tâche.
 */
export async function acquireLock(name: string, ttlSeconds: number): Promise<(() => Promise<void>) | null> {
  const redis = getRedis()
  const key = `lock:${name}`
  const token = crypto.randomBytes(16).toString('hex')
  const acquired = await redis.set(key, token, 'EX', ttlSeconds, 'NX')
  if (!acquired) return null
  return async () => {
    await redis.eval(RELEASE_SCRIPT, 1, key, token).catch(error => logger.warn('redis.lock_release_failed', { error, name }))
  }
}

/** Exécute la tâche une seule fois à la fois, toutes instances confondues (tâches planifiées). */
export async function withLock<T>(name: string, ttlSeconds: number, task: () => Promise<T>): Promise<T | null> {
  const release = await acquireLock(name, ttlSeconds)
  if (!release) return null
  try {
    return await task()
  }
  finally {
    await release()
  }
}
