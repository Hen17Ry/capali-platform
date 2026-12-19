import { z } from 'zod'
import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { httpError, objectIdParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { requireMongo } from '~~/server/utils/mongo'
import { setUserSuspended } from '~~/server/utils/adminUsers'
import { recordAudit } from '~~/server/utils/audit'
import { defineAdminHandler } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { createNotification } from '~~/server/utils/notifications'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { eq } from 'drizzle-orm'

/**
 * Décisions sur un contenu signalé (scénario 3.4 du cahier des charges : masquer, avertir, supprimer, suspendre) :
 * - `dismiss` : signalement non fondé, le contenu redevient visible ;
 * - `hide` : le contenu reste masqué (visible seulement de son auteur et de l'équipe), signalements traités ;
 * - `warn_user` : le contenu reste masqué et l'auteur reçoit un avertissement ;
 * - `delete_post` : suppression du contenu ;
 * - `suspend_user` : suppression du contenu et suspension (réversible) de l'auteur.
 */
const bodySchema = z.object({
  action: z.enum(['dismiss', 'hide', 'warn_user', 'delete_post', 'suspend_user']),
  type: z.enum(['thread', 'post']).optional(),
  message: z.string().trim().max(1000).optional(),
})

const DEFAULT_WARNING = 'Un de vos messages sur le forum a été signalé et masqué par l\'équipe de modération, car il ne respecte pas les règles de la communauté.'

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
  const { action, type, message } = await validateBody(event, bodySchema)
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
    await recordAudit({ actorId: adminId, action: 'moderation.report_dismissed', targetType: type ?? 'forum_content', targetId: id })
    return { data: null, message: 'Signalement ignoré, le contenu est de nouveau visible.' }
  }

  if (action === 'hide' || action === 'warn_user') {
    // Signalements traités (ils ne restent pas « en attente ») ; le contenu reste masqué au public.
    const hide = { $set: { reports: [], isHidden: true } }
    const [post, thread] = await Promise.all([
      type !== 'thread' ? ForumPost.findOneAndUpdate({ _id: id }, hide, { projection: { authorId: 1, threadId: 1 } }).lean() : null,
      type !== 'post' ? ForumThread.findOneAndUpdate({ _id: id }, hide, { projection: { authorId: 1 } }).lean() : null,
    ])
    const authorId = post?.authorId ?? thread?.authorId
    if (!authorId) throw httpError(404, 'Contenu introuvable.', 'NOT_FOUND')
    const link = `/forum/${String(post?.threadId ?? id)}`
    if (action === 'warn_user') {
      const [author] = await db.select({ name: users.name, email: users.email, deletedAt: users.deletedAt }).from(users).where(eq(users.id, authorId)).limit(1)
      if (author && !author.deletedAt) void emailService.sendMemberWarning(author.email, author.name, message || DEFAULT_WARNING)
    }
    void createNotification(authorId, 'forum_moderation', { link, params: { action } })
    await recordAudit({ actorId: adminId, action: action === 'hide' ? 'moderation.content_hidden' : 'moderation.user_warned', targetType: type ?? 'forum_content', targetId: id, metadata: { authorId } })
    return { data: null, message: action === 'hide' ? 'Contenu masqué.' : 'Contenu masqué et avertissement envoyé à son auteur.' }
  }

  const authorId = await deleteContent(id, type)
  if (!authorId) throw httpError(404, 'Contenu introuvable.', 'NOT_FOUND')

  if (action === 'delete_post') {
    logger.info('moderation.content_deleted', { adminId, contentId: id })
    await recordAudit({ actorId: adminId, action: 'moderation.content_deleted', targetType: type ?? 'forum_content', targetId: id, metadata: { authorId } })
    return { data: null, message: 'Contenu supprimé.' }
  }

  // Suspension (réversible depuis la fiche utilisateur), identique à celle de la fiche membre :
  // sessions et WebSocket fermés. Distincte d'une suppression de compte.
  await setUserSuspended(authorId, true, adminId)
  logger.info('moderation.user_suspended', { adminId, userId: authorId, contentId: id })
  await recordAudit({ actorId: adminId, action: 'moderation.content_deleted', targetType: type ?? 'forum_content', targetId: id, metadata: { authorId } })
  return { data: null, message: 'Utilisateur suspendu et contenu supprimé.' }
})
