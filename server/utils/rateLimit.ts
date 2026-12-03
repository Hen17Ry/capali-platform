import { getRequestHeader, setResponseHeader, type H3Event } from 'h3'
import { getRedis } from './redis'
import { getConfig } from './config'
import { httpError } from './http'

interface RateLimitOptions {
  windowSeconds: number
  maxRequests: number
  /** Clé supplémentaire (ex. identifiant utilisateur) limitée en plus de l'IP. */
  key?: string
}

function normalizeIp(ip: string): string {
  return ip.startsWith('::ffff:') ? ip.slice(7) : ip
}

/**
 * IP du client. `X-Forwarded-For` n'est lu que si l'application est derrière un nombre connu de proxys
 * (`NUXT_TRUST_PROXY_HOPS`), et on prend l'entrée ajoutée par notre proxy le plus externe :
 * les entrées plus à gauche sont fournies par le client et donc falsifiables.
 */
export function getClientIp(event: H3Event, trustProxyHops = getConfig().trustProxyHops): string {
  const remote = normalizeIp(event.node.req.socket?.remoteAddress || 'unknown')
  if (trustProxyHops <= 0) return remote

  const header = getRequestHeader(event, 'x-forwarded-for')
  if (!header) return remote
  const chain = header.split(',').map(part => part.trim()).filter(Boolean)
  if (chain.length === 0) return remote
  const index = Math.max(0, chain.length - trustProxyHops)
  return normalizeIp(chain[index] ?? remote)
}

async function hit(redisKey: string, windowSeconds: number): Promise<number> {
  const results = await getRedis().multi()
    .incr(redisKey)
    .expire(redisKey, windowSeconds, 'NX')
    .exec()
  return Number(results?.[0]?.[1] ?? 0)
}

export async function checkRateLimit(event: H3Event, actionName: string, options: RateLimitOptions): Promise<number> {
  const ip = getClientIp(event)
  const keys = [`ratelimit:${actionName}:ip:${ip}`]
  if (options.key) keys.push(`ratelimit:${actionName}:key:${options.key.toLowerCase()}`)

  let max = 0
  for (const key of keys) {
    max = Math.max(max, await hit(key, options.windowSeconds))
  }

  if (max > options.maxRequests) {
    setResponseHeader(event, 'Retry-After', options.windowSeconds)
    throw httpError(429, 'Trop de tentatives. Veuillez réessayer dans quelques instants.', 'RATE_LIMITED')
  }
  return max
}

/** Limite indépendante de l'IP, sur une clé métier (ex. adresse email visée). */
export async function checkKeyRateLimit(actionName: string, key: string, options: { windowSeconds: number, maxRequests: number }): Promise<number> {
  const count = await hit(`ratelimit:${actionName}:key:${key.toLowerCase()}`, options.windowSeconds)
  if (count > options.maxRequests) {
    throw httpError(429, 'Trop de demandes pour cette adresse. Réessayez plus tard.', 'RATE_LIMITED')
  }
  return count
}
