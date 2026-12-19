import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { requireUser } from '~~/server/utils/auth'
import { canManage } from '~~/server/utils/forum'
import { httpError, objectIdParamSchema, validateParams } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, objectIdParamSchema)
  await requireMongo()

  const post = await ForumPost.findById(id, { authorId: 1, threadId: 1 }).lean()
  if (!post) throw httpError(404, 'Réponse introuvable.', 'NOT_FOUND')
  if (!canManage(user, post.authorId)) throw httpError(403, 'Vous ne pouvez supprimer que vos propres réponses.', 'FORBIDDEN')

  const { deletedCount } = await ForumPost.deleteOne({ _id: id })
  if (deletedCount) {
    await ForumThread.updateOne({ _id: post.threadId, replyCount: { $gt: 0 } }, { $inc: { replyCount: -1 } })
  }
  return { success: true }
})
