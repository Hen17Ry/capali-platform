import { z } from 'zod'
import { ForumThread } from '~~/server/models/ForumThread'
import { requireUser } from '~~/server/utils/auth'
import { FORUM_CATEGORIES, LEGACY_FORUM_CATEGORIES, normalizeForumCategory } from '~~/server/utils/forum'
import { validateBody } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const createThreadSchema = z.object({
  title: z.string().trim().min(5, 'Le titre doit contenir au moins 5 caractères.').max(150),
  content: z.string().trim().min(10, 'Le message doit contenir au moins 10 caractères.').max(10_000),
  // Code de thème ; les anciens libellés restent acceptés (clients en cache) et sont convertis.
  category: z.union([z.enum(FORUM_CATEGORIES), z.enum(Object.keys(LEGACY_FORUM_CATEGORIES) as [string, ...string[]])]).transform(normalizeForumCategory),
  tags: z.array(z.string().trim().min(1).max(30)).max(5).optional(),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, { verified: true })
  await checkRateLimit(event, 'forum-thread', { windowSeconds: 600, maxRequests: 5, key: user.id })
  const { title, content, category, tags } = await validateBody(event, createThreadSchema)
  await requireMongo()

  const thread = await ForumThread.create({
    title,
    content,
    authorId: user.id,
    authorName: user.name,
    category,
    tags: [...new Set(tags ?? [])],
  })

  const { reports: _reports, ...publicThread } = thread.toObject()
  return { data: publicThread }
})
