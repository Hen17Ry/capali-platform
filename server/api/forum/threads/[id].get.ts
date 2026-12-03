import type { QueryFilter } from 'mongoose'
import { ForumPost, type ForumPostDoc } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { getAuthUser } from '~~/server/utils/auth'
import { canSeeHidden, PUBLIC_PROJECTION } from '~~/server/utils/forum'
import { httpError, objectIdParamSchema, validateParams } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'

export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, objectIdParamSchema)
  await requireMongo()
  const user = await getAuthUser(event)

  const thread = await ForumThread.findById(id, PUBLIC_PROJECTION).lean()
  if (!thread || (thread.isHidden && !canSeeHidden(user, thread.authorId))) {
    throw httpError(404, 'Discussion introuvable.', 'NOT_FOUND')
  }
  await ForumThread.updateOne({ _id: id }, { $inc: { viewCount: 1 } })

  const postFilter: QueryFilter<ForumPostDoc> = { threadId: id }
  if (!user?.isAdmin) {
    postFilter.$or = [{ isHidden: { $ne: true } }, ...(user ? [{ authorId: user.id }] : [])]
  }
  const posts = await ForumPost.find(postFilter, PUBLIC_PROJECTION).sort({ createdAt: 1 }).limit(500).lean()

  return { data: { thread: { ...thread, viewCount: thread.viewCount + 1 }, posts } }
})
