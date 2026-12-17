import { z } from 'zod'
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { httpError, objectIdParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { requireMongo } from '~~/server/utils/mongo'
import { deleteAllUserSessions } from '~~/server/utils/session'
import { defineAdminHandler } from '~~/server/utils/auth'

const bodySchema = z.object({
  action: z.enum(['dismiss', 'delete_post', 'suspend_user']),
  type: z.enum(['thread', 'post']).optional(),
})

async function deleteContent(id: string, type?: 'thread' | 'post'): Promise<string | null> {
  if (type !== 'thread') {
    const post = await ForumPost.findByIdAndDelete(id).lean()
    if (post) {
      await ForumThread.updateOne({ _id: post.threadId, replyCount: { $gt: 0 } }, { $inc: { replyCount: -1 } })
      return post.authorId
    }
  }
  if (type !== 'post') {
    const thread = await ForumThread.findByIdAndDelete(id).lean()
    if (thread) {
      await ForumPost.deleteMany({ threadId: id })
      return thread.authorId
    }
  }
  return null
}

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, objectIdParamSchema)
  const { action, type } = await validateBody(event, bodySchema)
  const adminId = (event.context.adminUser as { id: string }).id
  await requireMongo()

  if (action === 'dismiss') {
    // Signalement non fondé : le contenu redevient visible.
    const reset = { $set: { reports: [], isHidden: false } }
    const results = await Promise.all([
      type !== 'thread' ? ForumPost.updateOne({ _id: id }, reset) : null,
      type !== 'post' ? ForumThread.updateOne({ _id: id }, reset) : null,
    ])
    if (!results.some(result => result?.matchedCount)) throw httpError(404, 'Contenu introuvable.', 'NOT_FOUND')
    return { data: null, message: 'Signalement ignoré, le contenu est de nouveau visible.' }
  }

  const authorId = await deleteContent(id, type)
  if (!authorId) throw httpError(404, 'Contenu introuvable.', 'NOT_FOUND')

  if (action === 'delete_post') {
    logger.info('moderation.content_deleted', { adminId, contentId: id })
    return { data: null, message: 'Contenu supprimé.' }
  }

  if (authorId === adminId) throw httpError(400, 'Vous ne pouvez pas suspendre votre propre compte.')
  // Suspension (réversible depuis la fiche utilisateur) : distincte d'une suppression de compte.
  await db.update(users).set({ suspendedAt: new Date() }).where(and(eq(users.id, authorId), isNull(users.suspendedAt)))
  await deleteAllUserSessions(authorId)
  logger.info('moderation.user_suspended', { adminId, userId: authorId, contentId: id })
  return { data: null, message: 'Utilisateur suspendu et contenu supprimé.' }
})
