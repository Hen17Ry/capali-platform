import { getRequestHeader, type H3Event } from 'h3'
import { getAuthUser } from './auth'
import { logger } from './logger'
import { getClientIp, ipBucket } from './rateLimit'
import { getRedis } from './redis'
import { keyedHash } from './tokens'

const VIEW_WINDOW_SECONDS = 24 * 3600

/**
 * Une consultation est comptée au plus une fois par visiteur et par jour (P3-12 : compteur de vues gonflable en
 * rechargeant la page). Visiteur : membre connecté, sinon empreinte à clé de l'adresse IP et du navigateur (aucune
 * adresse n'est stockée en clair, la clé expire au bout de 24 heures). Redis indisponible : la vue n'est pas comptée.
 */
export async function isNewView(event: H3Event, kind: 'resource' | 'forum_thread', id: string): Promise<boolean> {
  try {
    const user = await getAuthUser(event)
    const visitor = user
      ? `u:${user.id}`
      : `a:${keyedHash('view', `${ipBucket(getClientIp(event))}|${getRequestHeader(event, 'user-agent') ?? ''}`, 24)}`
    const result = await getRedis().set(`view:${kind}:${id}:${visitor}`, '1', 'EX', VIEW_WINDOW_SECONDS, 'NX')
    return result === 'OK'
  }
  catch (error) {
    logger.warn('views.count_failed', { error, kind })
    return false
  }
}
