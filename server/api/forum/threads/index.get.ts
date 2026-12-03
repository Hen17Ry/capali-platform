import { z } from 'zod'
import type { QueryFilter } from 'mongoose'
import { ForumThread, type ForumThreadDoc } from '~~/server/models/ForumThread'
import { getAuthUser } from '~~/server/utils/auth'
import { PUBLIC_PROJECTION } from '~~/server/utils/forum'
import { escapeRegExp, validateQuery } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'

const querySchema = z.object({
  category: z.string().trim().max(60).optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['newest', 'popular']).default('newest'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(50),
})

export default defineEventHandler(async (event) => {
  await requireMongo()
  const { category, search, sort, page, limit } = validateQuery(event, querySchema)
  const user = await getAuthUser(event)

  const filter: QueryFilter<ForumThreadDoc> = {}
  if (category && category !== 'Tous') filter.category = category
  // La recherche est un texte littéral : les caractères spéciaux des regex sont neutralisés.
  if (search) filter.title = { $regex: escapeRegExp(search), $options: 'i' }
  // Discussions signalées masquées, sauf pour leur auteur et les administrateurs.
  if (!user?.isAdmin) {
    filter.$or = [{ isHidden: { $ne: true } }, ...(user ? [{ authorId: user.id }] : [])]
  }

  const sortOption: Record<string, 1 | -1> = sort === 'popular'
    ? { isPinned: -1, viewCount: -1, replyCount: -1 }
    : { isPinned: -1, lastActivityAt: -1 }

  const [threads, total] = await Promise.all([
    ForumThread.find(filter, PUBLIC_PROJECTION).sort(sortOption).skip((page - 1) * limit).limit(limit).lean(),
    ForumThread.countDocuments(filter),
  ])

  return { data: threads, meta: { total, page, perPage: limit, totalPages: Math.ceil(total / limit) } }
})
