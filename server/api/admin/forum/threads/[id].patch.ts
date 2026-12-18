import { z } from 'zod'
import { ForumThread } from '~~/server/models/ForumThread'
import { recordAudit } from '~~/server/utils/audit'
import { defineAdminHandler } from '~~/server/utils/auth'
import { PUBLIC_PROJECTION } from '~~/server/utils/forum'
import { httpError, objectIdParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { requireMongo } from '~~/server/utils/mongo'
import { createNotification } from '~~/server/utils/notifications'

/**
 * Modération d'une discussion (cahier des charges §4.4 : épinglage et fermeture des fils par l'admin).
 * - épinglée : affichée avant les autres, dans toutes les listes et tous les tris ;
 * - fermée : plus aucune réponse ni modification (règle appliquée par le serveur), lecture toujours possible.
 * Chaque opération est inscrite au journal d'audit ; l'auteur est prévenu d'une fermeture ou d'une réouverture.
 */
const bodySchema = z.object({ action: z.enum(['pin', 'unpin', 'close', 'reopen']) })

const UPDATES = {
  pin: { isPinned: true },
  unpin: { isPinned: false },
  close: { isClosed: true },
  reopen: { isClosed: false },
} as const

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, objectIdParamSchema)
  const { action } = await validateBody(event, bodySchema)
  const adminId = (event.context.adminUser as { id: string }).id
  await requireMongo()

  const thread = await ForumThread.findByIdAndUpdate(id, { $set: UPDATES[action] }, { returnDocument: 'after', projection: PUBLIC_PROJECTION }).lean()
  if (!thread) throw httpError(404, 'Discussion introuvable.', 'NOT_FOUND')

  logger.info('moderation.thread_updated', { adminId, threadId: id, action })
  await recordAudit({ actorId: adminId, action: `forum.thread_${action}`, targetType: 'forum_thread', targetId: id })
  if ((action === 'close' || action === 'reopen') && thread.authorId !== adminId) {
    void createNotification(thread.authorId, 'forum_moderation', { link: `/forum/${id}`, params: { action } })
  }
  return { data: thread }
})
