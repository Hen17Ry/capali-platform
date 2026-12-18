import { and, eq, inArray, isNull, lt } from 'drizzle-orm'
import { db } from '../db'
import { notifications, users, type notifTypeEnum } from '../db/schema'
import { logger } from './logger'
import { notifyUser } from './realtime'

export type NotificationType = (typeof notifTypeEnum.enumValues)[number]

/**
 * Contenu d'une notification : le texte est composé par l'interface dans la langue du membre
 * (clé `notifications.types.<type>` + `params`), `link` est un chemin interne vers l'élément concerné.
 * Aucune donnée privée (message, adresse, motif de refus…) n'est copiée ici.
 */
export interface NotificationPayload {
  link?: string
  params?: Record<string, string | number>
}

/** Conservation des notifications : 180 jours (purge quotidienne). */
export const NOTIFICATION_RETENTION_DAYS = 180

const SAFE_LINK = /^\/(?!\/)[\w\-./?=&%#]*$/

/**
 * Notification dans l'application (cloche), pour les membres qui ne l'ont pas désactivée, et poussée en temps réel.
 * Les comptes supprimés ou suspendus sont ignorés. Ne lève jamais d'erreur : une notification manquée ne doit pas
 * faire échouer l'action qui l'a déclenchée (les emails, eux, passent par la file d'envoi durable).
 */
export async function createNotification(userIds: string | string[], type: NotificationType, payload: NotificationPayload = {}): Promise<number> {
  const ids = [...new Set(Array.isArray(userIds) ? userIds : [userIds])]
  if (ids.length === 0) return 0
  const safePayload: NotificationPayload = {
    ...(payload.link && SAFE_LINK.test(payload.link) ? { link: payload.link } : {}),
    ...(payload.params ? { params: payload.params } : {}),
  }
  try {
    const recipients = await db.select({ id: users.id }).from(users)
      .where(and(inArray(users.id, ids), eq(users.notifInApp, true), isNull(users.deletedAt), isNull(users.suspendedAt)))
    if (recipients.length === 0) return 0
    const rows = await db.insert(notifications)
      .values(recipients.map(recipient => ({ userId: recipient.id, type, payload: safePayload })))
      .returning({ id: notifications.id, userId: notifications.userId, createdAt: notifications.createdAt })
    await Promise.all(rows.map(row => notifyUser(row.userId, {
      type: 'notification',
      data: { id: row.id, type, payload: safePayload, isRead: false, createdAt: row.createdAt },
    })))
    return rows.length
  }
  catch (error) {
    logger.error('notifications.create_failed', { error, type })
    return 0
  }
}

/** Purge des notifications anciennes (tâche quotidienne). */
export async function purgeNotifications(now = new Date()): Promise<number> {
  const limit = new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * 86_400_000)
  const deleted = await db.delete(notifications).where(lt(notifications.createdAt, limit)).returning({ id: notifications.id })
  return deleted.length
}
