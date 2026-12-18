import { isIPv6 } from 'node:net'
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

/** Développe une adresse IPv6 (« 2001:db8::1 ») en 8 groupes de 4 chiffres hexadécimaux. */
function expandIpv6(ip: string): string[] | null {
  const address = ip.split('%')[0]!.toLowerCase()
  if (!isIPv6(address)) return null
  const [head = '', tail = ''] = address.split('::')
  const left = head ? head.split(':') : []
  const right = address.includes('::') ? (tail ? tail.split(':') : []) : []
  const missing = 8 - left.length - right.length
  const groups = address.includes('::') ? [...left, ...Array(missing).fill('0'), ...right] : left
  return groups.length === 8 ? groups.map(group => group.padStart(4, '0')) : null
}

/**
 * Seau de limitation d'une IP : l'adresse IPv4 elle-même, le préfixe /64 pour IPv6 (un abonné dispose en
 * général d'un /64 entier : compter adresse par adresse rendrait la limite inopérante).
 */
export function ipBucket(ip: string): string {
  const groups = expandIpv6(ip)
  return groups ? `${groups.slice(0, 4).join(':')}::/64` : ip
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

/** Incrémente un compteur à fenêtre fixe ; l'expiration est posée au premier coup et jamais prolongée. */
export async function hit(redisKey: string, windowSeconds: number): Promise<number> {
  const results = await getRedis().multi()
    .incr(redisKey)
    .expire(redisKey, windowSeconds, 'NX')
    .exec()
  return Number(results?.[0]?.[1] ?? 0)
}

export async function checkRateLimit(event: H3Event, actionName: string, options: RateLimitOptions): Promise<number> {
  const ip = ipBucket(getClientIp(event))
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
