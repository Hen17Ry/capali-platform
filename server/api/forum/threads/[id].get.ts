import { getQuery } from 'h3'
import type { QueryFilter } from 'mongoose'
import { ForumPost, type ForumPostDoc } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { getAuthUser } from '~~/server/utils/auth'
import { canSeeHidden, normalizeForumCategory, PUBLIC_PROJECTION } from '~~/server/utils/forum'
import { httpError, objectIdParamSchema, validateParams } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'
import { isNewView } from '~~/server/utils/views'

const POSTS_PER_PAGE = 50

export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, objectIdParamSchema)
  await requireMongo()
  const user = await getAuthUser(event)

  const thread = await ForumThread.findById(id, PUBLIC_PROJECTION).lean()
  if (!thread || (thread.isHidden && !canSeeHidden(user, thread.authorId))) {
    throw httpError(404, 'Discussion introuvable.', 'NOT_FOUND')
  }
  // Une vue par visiteur et par jour (P3-12 : le compteur ne se gonfle plus en rechargeant la page).
  const counted = await isNewView(event, 'forum_thread', id)
  if (counted) await ForumThread.updateOne({ _id: id }, { $inc: { viewCount: 1 } })

  const postFilter: QueryFilter<ForumPostDoc> = { threadId: id }
  if (!user?.isAdmin) {
    postFilter.$or = [{ isHidden: { $ne: true } }, ...(user ? [{ authorId: user.id }] : [])]
  }
  // Réponses paginées (P3-12 : plus de plafond arbitraire à 500) : 50 par page, dans l'ordre chronologique.
  const page = Math.min(1000, Math.max(1, Number.parseInt(String(getQuery(event).page ?? '1'), 10) || 1))
  const [posts, totalPosts] = await Promise.all([
    ForumPost.find(postFilter, PUBLIC_PROJECTION).sort({ createdAt: 1, _id: 1 }).skip((page - 1) * POSTS_PER_PAGE).limit(POSTS_PER_PAGE).lean(),
    ForumPost.countDocuments(postFilter),
  ])

  return {
    data: { thread: { ...thread, category: normalizeForumCategory(thread.category), viewCount: thread.viewCount + (counted ? 1 : 0) }, posts },
    meta: { page, perPage: POSTS_PER_PAGE, total: totalPosts, totalPages: Math.max(1, Math.ceil(totalPosts / POSTS_PER_PAGE)) },
  }
})
