import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { getConfig } from '~~/server/utils/config'
import { registerPeer, unregisterPeer } from '~~/server/utils/realtime'
import { getRedisSession, SESSION_COOKIE_NAME } from '~~/server/utils/session'

function readCookie(header: string | null, name: string): string | undefined {
  for (const part of (header ?? '').split(';')) {
    const [key, ...rest] = part.trim().split('=')
    if (key === name) return decodeURIComponent(rest.join('='))
  }
  return undefined
}

/** Refuse les connexions ouvertes depuis un autre site (cross-site WebSocket hijacking). */
function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return true // Clients non navigateurs : ils n'ont de toute façon pas le cookie de session.
  const { appUrl, isProduction } = getConfig()
  if (appUrl && origin === new URL(appUrl).origin) return true
  return !isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
}

/**
 * WebSocket des notifications temps réel. L'utilisateur est identifié par son cookie de session
 * (et non par un paramètre d'URL), et son compte doit être actif.
 */
export default defineWebSocketHandler({
  async upgrade(request) {
    if (!isAllowedOrigin(request.headers.get('origin'))) {
      throw new Response('Forbidden', { status: 403 })
    }
    const sessionId = readCookie(request.headers.get('cookie'), SESSION_COOKIE_NAME)
    const session = sessionId ? await getRedisSession(sessionId) : null
    if (!session) throw new Response('Unauthorized', { status: 401 })

    const [user] = await db
      .select({ id: users.id, suspendedAt: users.suspendedAt, deletedAt: users.deletedAt })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1)
    if (!user || user.suspendedAt || user.deletedAt) throw new Response('Unauthorized', { status: 401 })

    request.context.userId = user.id
    request.context.sessionId = sessionId
  },

  open(peer) {
    const userId = peer.context.userId as string | undefined
    if (!userId) return peer.close(1008, 'Unauthorized')
    registerPeer(userId, peer)
  },

  message(peer, message) {
    // Les messages passent par l'API HTTP ; le socket ne sert qu'aux notifications (et au ping).
    if (message.text() === 'ping') peer.send('pong')
  },

  close(peer) {
    const userId = peer.context.userId as string | undefined
    if (userId) unregisterPeer(userId, peer)
  },
})
