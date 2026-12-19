import { getCookie, setCookie, setResponseHeader, type H3Event } from 'h3'
import { getConfig } from './config'
import { httpError } from './http'
import { logger } from './logger'
import { getClientIp, hit, ipBucket } from './rateLimit'
import { getRedis } from './redis'
import { keyedHash, signToken, verifySignedToken } from './tokens'

/**
 * Protection de la connexion contre les attaques distribuées (P2-7), en plus de la limite par IP
 * (5 tentatives par minute, cahier des charges §8.1). Compteurs Redis : partagés par toutes les instances,
 * expirés automatiquement. Docs : docs/qa/SECURITY_MATRIX.md (P2-7).
 *
 * - compte + origine (IP, ou /64 en IPv6) : 5 échecs en 15 minutes, puis refus pour cette origine ;
 * - compte, toutes origines : au-delà de 10 échecs en une heure, verrou progressif (30 s, 1 min, 2 min…,
 *   15 minutes au plus) : une attaque répartie sur de nombreuses IP est ralentie ;
 * - verrouillage abusif : un appareil qui s'est déjà connecté à ce compte (cookie signé « appareil connu »)
 *   n'est pas concerné par le verrou du compte ; il reste soumis aux limites par IP et compte + origine.
 *   Un attaquant ne peut donc pas empêcher le titulaire de se connecter depuis son appareil habituel ;
 * - adresses inexistantes : mêmes compteurs et mêmes réponses (l'empreinte de l'adresse sert de clé),
 *   impossible de savoir si un compte existe en observant les refus ;
 * - adresse normalisée (minuscules, espaces retirés) ; clés Redis = empreinte à clé de l'adresse,
 *   jamais l'adresse elle-même.
 */
const ACCOUNT_ORIGIN_WINDOW = 15 * 60
const ACCOUNT_ORIGIN_MAX = 5
const ACCOUNT_WINDOW = 60 * 60
const ACCOUNT_FREE_FAILURES = 10
const LOCK_BASE_SECONDS = 30
const LOCK_MAX_SECONDS = 15 * 60
const DEVICE_COOKIE = 'capali_device'
const DEVICE_TTL = 180 * 24 * 3600
const GLOBAL_SPIKE_THRESHOLD = 100

export const THROTTLED_MESSAGE = 'Trop de tentatives de connexion pour ce compte. Réessayez plus tard ou réinitialisez votre mot de passe.'

export interface LoginContext {
  account: string
  origin: string
  knownDevice: boolean
}

const keys = (ctx: Pick<LoginContext, 'account' | 'origin'>) => ({
  accountOrigin: `login:fail:acct-origin:${ctx.account}:${ctx.origin}`,
  account: `login:fail:acct:${ctx.account}`,
  lock: `login:lock:acct:${ctx.account}`,
})

/** Référence de compte pour les journaux et Redis (empreinte à clé de l'adresse normalisée). */
export function accountRef(email: string): string {
  return keyedHash('login-account', email.trim().toLowerCase(), 24)
}

export function loginContext(event: H3Event, email: string): LoginContext {
  const account = accountRef(email)
  const device = getCookie(event, DEVICE_COOKIE)
  return {
    account,
    origin: ipBucket(getClientIp(event)),
    knownDevice: Boolean(device && verifySignedToken('login-device', device) === account),
  }
}

function refuse(event: H3Event, ctx: LoginContext, scope: string, retryAfter: number): never {
  setResponseHeader(event, 'Retry-After', Math.max(1, retryAfter))
  logger.warn('auth.login_throttled', { account: ctx.account, scope })
  throw httpError(429, THROTTLED_MESSAGE, 'RATE_LIMITED')
}

/** À appeler avant de vérifier le mot de passe : refuse sans même consulter la base. */
export async function assertLoginAllowed(event: H3Event, ctx: LoginContext): Promise<void> {
  const redis = getRedis()
  const k = keys(ctx)
  const [originFailures, originTtl, lockTtl] = await Promise.all([
    redis.get(k.accountOrigin),
    redis.ttl(k.accountOrigin),
    redis.ttl(k.lock),
  ])
  if (Number(originFailures ?? 0) >= ACCOUNT_ORIGIN_MAX) refuse(event, ctx, 'account_origin', originTtl)
  if (lockTtl > 0 && !ctx.knownDevice) refuse(event, ctx, 'account', lockTtl)
}

/** Échec de connexion (mot de passe faux ou compte inexistant : traitement identique). */
export async function recordLoginFailure(ctx: LoginContext, userId: string | null): Promise<void> {
  const k = keys(ctx)
  const [, accountFailures, globalFailures] = await Promise.all([
    hit(k.accountOrigin, ACCOUNT_ORIGIN_WINDOW),
    hit(k.account, ACCOUNT_WINDOW),
    hit(`login:fail:global:${Math.floor(Date.now() / 60_000)}`, 120),
  ])
  if (accountFailures > ACCOUNT_FREE_FAILURES) {
    const lockSeconds = Math.min(LOCK_MAX_SECONDS, LOCK_BASE_SECONDS * 2 ** Math.min(10, accountFailures - ACCOUNT_FREE_FAILURES - 1))
    await getRedis().set(k.lock, '1', 'EX', lockSeconds)
    logger.warn('auth.account_locked', { account: ctx.account, userId, failures: accountFailures, lockSeconds })
  }
  if (globalFailures === GLOBAL_SPIKE_THRESHOLD) {
    logger.error('security.login_failure_spike', { failuresPerMinute: globalFailures })
  }
  logger.info('auth.login_failed', { account: ctx.account, userId })
}

/** Connexion réussie : compteurs du compte remis à zéro et appareil mémorisé. */
export async function recordLoginSuccess(event: H3Event, ctx: LoginContext, userId: string): Promise<void> {
  const k = keys(ctx)
  await getRedis().del(k.accountOrigin, k.account, k.lock)
  setCookie(event, DEVICE_COOKIE, signToken('login-device', ctx.account, DEVICE_TTL), {
    httpOnly: true,
    secure: getConfig().appUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/api/auth',
    maxAge: DEVICE_TTL,
  })
  logger.info('auth.login_succeeded', { userId, knownDevice: ctx.knownDevice })
}

/** Mot de passe réinitialisé : le verrou du compte n'a plus de raison d'être. */
export async function clearLoginThrottle(email: string): Promise<void> {
  const account = accountRef(email)
  await getRedis().del(`login:fail:acct:${account}`, `login:lock:acct:${account}`)
}
