import crypto from 'node:crypto'
import { getConfig } from './config'

/** Jeton aléatoire opaque (URL-safe). */
export function generateToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url')
}

/** Empreinte SHA-256 d'un jeton : on ne stocke jamais le jeton lui-même (reset de mot de passe). */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

function secret(): string {
  const { appSecret, isProduction } = getConfig()
  if (appSecret) return appSecret
  if (isProduction) throw new Error('NUXT_APP_SECRET manquant.')
  return 'capali-development-only-secret-do-not-use-in-production'
}

function hmac(value: string): string {
  return crypto.createHmac('sha256', secret()).update(value).digest('base64url')
}

/**
 * Empreinte à clé (HMAC) d'une donnée : identifiant stable et non réversible, pour des clés Redis ou des journaux
 * qui ne doivent pas contenir la donnée elle-même (adresse email…). `purpose` sépare les usages.
 */
export function keyedHash(purpose: string, value: string, length = 32): string {
  return crypto.createHmac('sha256', secret()).update(`${purpose}:${value}`).digest('hex').slice(0, length)
}

/**
 * Jeton signé (HMAC) portant une donnée et une expiration, sans stockage en base.
 * `purpose` sépare les usages : un jeton de désinscription ne vaut pas confirmation d'email.
 */
export function signToken(purpose: string, payload: string, ttlSeconds?: number): string {
  const data = Buffer.from(payload).toString('base64url')
  const expires = ttlSeconds ? Math.floor(Date.now() / 1000) + ttlSeconds : 0
  return `${data}.${expires}.${hmac(`${purpose}:${data}:${expires}`)}`
}

export function verifySignedToken(purpose: string, token: string): string | null {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [data, expiresRaw, signature] = parts as [string, string, string]
  const expected = hmac(`${purpose}:${data}:${expiresRaw}`)
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null
  const expires = Number(expiresRaw)
  if (!Number.isInteger(expires) || (expires !== 0 && expires < Date.now() / 1000)) return null
  try {
    return Buffer.from(data, 'base64url').toString('utf8')
  }
  catch {
    return null
  }
}

export type UnsubscribeKind = 'newsletter' | 'alerts'

/** Lien de désinscription en un clic (newsletter : email ; alertes : identifiant utilisateur). */
export function unsubscribeToken(kind: UnsubscribeKind, subject: string): string {
  return signToken(`unsubscribe:${kind}`, subject)
}

export function unsubscribeUrl(kind: UnsubscribeKind, subject: string): string {
  return `${getConfig().appUrl}/unsubscribe?kind=${kind}&token=${encodeURIComponent(unsubscribeToken(kind, subject))}`
}

export function oneClickUnsubscribeUrl(kind: UnsubscribeKind, subject: string): string {
  return `${getConfig().appUrl}/api/unsubscribe?kind=${kind}&token=${encodeURIComponent(unsubscribeToken(kind, subject))}`
}
