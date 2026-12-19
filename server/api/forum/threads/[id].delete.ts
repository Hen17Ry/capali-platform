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

  const thread = await ForumThread.findById(id, { authorId: 1 }).lean()
  if (!thread) throw httpError(404, 'Discussion introuvable.', 'NOT_FOUND')
  if (!canManage(user, thread.authorId)) throw httpError(403, 'Vous ne pouvez supprimer que vos propres discussions.', 'FORBIDDEN')

  await ForumPost.deleteMany({ threadId: id })
  await ForumThread.deleteOne({ _id: id })
  return { success: true }
})
