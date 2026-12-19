import { z } from 'zod'
import type { QueryFilter } from 'mongoose'
import { ForumThread, type ForumThreadDoc } from '~~/server/models/ForumThread'
import { getAuthUser } from '~~/server/utils/auth'
import { FORUM_CATEGORIES, normalizeForumCategory, PUBLIC_PROJECTION, storedCategoriesFor } from '~~/server/utils/forum'
import { escapeRegExp, validateQuery } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'

const querySchema = z.object({
  category: z.enum(FORUM_CATEGORIES).optional().catch(undefined),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['newest', 'popular']).default('newest'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
})

export default defineEventHandler(async (event) => {
  await requireMongo()
  const { category, search, sort, page, limit } = validateQuery(event, querySchema)
  const user = await getAuthUser(event)

  const conditions: QueryFilter<ForumThreadDoc>[] = []
  if (category) conditions.push({ category: { $in: storedCategoriesFor(category) } })
  // Recherche par mots-clés (§4.4) dans le titre et le message initial ; texte littéral (regex neutralisées).
  if (search) {
    const pattern = { $regex: escapeRegExp(search), $options: 'i' }
    conditions.push({ $or: [{ title: pattern }, { content: pattern }] })
  }
  // Discussions signalées masquées, sauf pour leur auteur et les administrateurs.
  if (!user?.isAdmin) {
    conditions.push({ $or: [{ isHidden: { $ne: true } }, ...(user ? [{ authorId: user.id }] : [])] })
  }
  const filter: QueryFilter<ForumThreadDoc> = conditions.length ? { $and: conditions } : {}

  // Discussions épinglées toujours en tête (puis le tri choisi) ; _id départage les égalités (pagination stable).
  const sortOption: Record<string, 1 | -1> = sort === 'popular'
    ? { isPinned: -1, replyCount: -1, viewCount: -1, _id: -1 }
    : { isPinned: -1, lastActivityAt: -1, _id: -1 }

  const [threads, total] = await Promise.all([
    ForumThread.find(filter, PUBLIC_PROJECTION).sort(sortOption).skip((page - 1) * limit).limit(limit).lean(),
    ForumThread.countDocuments(filter),
  ])

  return {
    data: threads.map(thread => ({ ...thread, category: normalizeForumCategory(thread.category) })),
    meta: { total, page, perPage: limit, totalPages: Math.ceil(total / limit) },
  }
})
