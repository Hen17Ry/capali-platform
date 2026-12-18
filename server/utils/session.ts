import crypto from 'node:crypto'
import { deleteCookie, getCookie, setCookie, type H3Event } from 'h3'
import { getRedis } from './redis'
import { getConfig } from './config'
import { disconnectUser } from './realtime'

const SESSION_PREFIX = 'session:'
const USER_SESSIONS_PREFIX = 'user_sessions:'
/** Session courte (case « Rester connecté » décochée) : cookie de session navigateur, 24 h glissantes côté serveur. */
export const SESSION_TTL_SHORT = 24 * 60 * 60
/** « Rester connecté » : 30 jours glissants (cahier des charges §4.1). */
export const SESSION_TTL_REMEMBER = 30 * 24 * 60 * 60
export const SESSION_COOKIE_NAME = 'capali_session'

export interface SessionData {
  userId: string
  email: string
  name: string
  status: string
  isAdmin: boolean
  avatarUrl: string | null
}

interface StoredSession extends SessionData {
  remember?: boolean
  createdAt?: number
}

function ttlFor(session: { remember?: boolean }): number {
  return session.remember ? SESSION_TTL_REMEMBER : SESSION_TTL_SHORT
}

/**
 * Crée une session Redis et l'indexe par utilisateur (pour pouvoir toutes les révoquer sans `KEYS`).
 */
export async function createSession(
  data: SessionData,
  options: { remember?: boolean } = {}
): Promise<string> {
  const redis = getRedis()
  const sessionId = crypto.randomBytes(32).toString('base64url')
  const stored: StoredSession = {
    ...data,
    remember: Boolean(options.remember),
    createdAt: Date.now(),
  }
  const ttl = ttlFor(stored)
  const indexKey = USER_SESSIONS_PREFIX + data.userId

  await redis
    .multi()
    .set(SESSION_PREFIX + sessionId, JSON.stringify(stored), 'EX', ttl)
    .sadd(indexKey, sessionId)
    .expire(indexKey, SESSION_TTL_REMEMBER)
    .exec()

  return sessionId
}

export async function getRedisSession(sessionId: string): Promise<StoredSession | null> {
  if (!sessionId || sessionId.length > 128) return null
  const raw = await getRedis().get(SESSION_PREFIX + sessionId)
  if (!raw) return null
  try {
    return JSON.parse(raw) as StoredSession
  } catch {
    return null
  }
}

export async function deleteSession(sessionId: string): Promise<void> {
  const redis = getRedis()
  const session = await getRedisSession(sessionId)
  const pipeline = redis.multi().del(SESSION_PREFIX + sessionId)
  if (session) pipeline.srem(USER_SESSIONS_PREFIX + session.userId, sessionId)
  await pipeline.exec()
  // Les WebSocket ouverts avec cette session sont fermés (déconnexion, compte suspendu…).
  if (session) await disconnectUser(session.userId, { sessionId })
}

/**
 * Prolonge la session lors d'une activité (expiration glissante). L'index des sessions du membre est prolongé
 * et complété en même temps : il doit toujours survivre à chacune de ses sessions, sinon une révocation
 * (changement de mot de passe, suspension) manquerait une session restée ouverte.
 */
export async function refreshSession(sessionId: string): Promise<void> {
  const session = await getRedisSession(sessionId)
  if (!session) return
  const indexKey = USER_SESSIONS_PREFIX + session.userId
  await getRedis()
    .multi()
    .expire(SESSION_PREFIX + sessionId, ttlFor(session))
    .sadd(indexKey, sessionId)
    .expire(indexKey, SESSION_TTL_REMEMBER)
    .exec()
}

/** Met à jour les données d'une session existante en conservant son expiration. */
export async function updateRedisSession(
  sessionId: string,
  data: Partial<SessionData>
): Promise<void> {
  const existing = await getRedisSession(sessionId)
  if (!existing) return
  const redis = getRedis()
  const ttl = await redis.ttl(SESSION_PREFIX + sessionId)
  await redis.set(
    SESSION_PREFIX + sessionId,
    JSON.stringify({ ...existing, ...data }),
    'EX',
    ttl > 0 ? ttl : ttlFor(existing)
  )
}

/**
 * Révoque toutes les sessions d'un utilisateur (reset de mot de passe, suspension, suppression, changement de rôle).
 * `exceptSessionId` permet de garder la session courante (changement de mot de passe depuis le profil).
 */
export async function deleteAllUserSessions(
  userId: string,
  exceptSessionId?: string
): Promise<number> {
  const redis = getRedis()
  const indexKey = USER_SESSIONS_PREFIX + userId
  const sessionIds = (await redis.smembers(indexKey)).filter((id) => id !== exceptSessionId)
  if (sessionIds.length > 0) {
    await redis
      .multi()
      .del(...sessionIds.map((id) => SESSION_PREFIX + id))
      .srem(indexKey, ...sessionIds)
      .exec()
  }
  // WebSocket compris : sans cela, une session révoquée continuerait de recevoir les messages en temps réel.
  await disconnectUser(userId, { exceptSessionId })
  return sessionIds.length
}

export function cookieIsSecure(): boolean {
  return getConfig().appUrl.startsWith('https://')
}

export function setSessionCookie(
  event: H3Event,
  sessionId: string,
  options: { remember?: boolean } = {}
): void {
  setCookie(event, SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    secure: cookieIsSecure(),
    sameSite: 'lax',
    path: '/',
    // Sans « Rester connecté » : cookie de session, supprimé à la fermeture du navigateur.
    ...(options.remember ? { maxAge: SESSION_TTL_REMEMBER } : {}),
  })
}

export function clearSessionCookie(event: H3Event): void {
  deleteCookie(event, SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: cookieIsSecure(),
    sameSite: 'lax',
    path: '/',
  })
}

export function getSessionIdFromEvent(event: H3Event): string | undefined {
  return getCookie(event, SESSION_COOKIE_NAME)
}

/**
 * Ouvre une nouvelle session pour un membre authentifié (mot de passe ou Google) : l'éventuelle session précédente de ce
 * navigateur est supprimée (pas de fixation de session).
 */
export async function openUserSession(event: H3Event, data: SessionData, options: { remember?: boolean } = {}): Promise<string> {
  const previousSessionId = getSessionIdFromEvent(event)
  if (previousSessionId) await deleteSession(previousSessionId)
  const sessionId = await createSession(data, options)
  setSessionCookie(event, sessionId, options)
  return sessionId
}
