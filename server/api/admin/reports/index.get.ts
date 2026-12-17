import { inArray } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { requireMongo } from '~~/server/utils/mongo'
import { defineAdminHandler } from '~~/server/utils/auth'

/** File de modération : contenus du forum ayant au moins un signalement (accès admin : defineAdminHandler et middleware). */
export default defineAdminHandler(async () => {
  await requireMongo()

  const [flaggedThreads, flaggedPosts] = await Promise.all([
    ForumThread.find({ 'reports.0': { $exists: true } }).limit(200).lean(),
    ForumPost.find({ 'reports.0': { $exists: true } }).limit(200).lean(),
  ])

  const parentIds = [...new Set(flaggedPosts.map(post => String(post.threadId)))]
  const parents = parentIds.length
    ? await ForumThread.find({ _id: { $in: parentIds } }, { title: 1 }).lean()
    : []
  const titles = new Map(parents.map(thread => [String(thread._id), thread.title]))

  const authorIds = [...new Set([...flaggedThreads, ...flaggedPosts].map(item => item.authorId))]
  const authors = authorIds.length
    ? await db.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, authorIds))
    : []
  const emails = new Map(authors.map(author => [author.id, author.email]))

  const summarize = (reports: Array<{ reason: string, reportedAt: Date }>) => ({
    reportCount: reports.length,
    reasons: reports.map(report => report.reason),
    flaggedAt: reports.at(-1)?.reportedAt ?? null,
  })

  const items = [
    ...flaggedThreads.map(thread => ({
      id: String(thread._id),
      type: 'thread' as const,
      content: thread.content,
      isHidden: thread.isHidden,
      createdAt: thread.createdAt,
      threadId: String(thread._id),
      threadTitle: thread.title,
      authorId: thread.authorId,
      authorName: thread.authorName,
      authorEmail: emails.get(thread.authorId) ?? 'Inconnu',
      ...summarize(thread.reports),
    })),
    ...flaggedPosts.map(post => ({
      id: String(post._id),
      type: 'post' as const,
      content: post.content,
      isHidden: post.isHidden,
      createdAt: post.createdAt,
      threadId: String(post.threadId),
      threadTitle: titles.get(String(post.threadId)) ?? 'Discussion supprimée',
      authorId: post.authorId,
      authorName: post.authorName,
      authorEmail: emails.get(post.authorId) ?? 'Inconnu',
      ...summarize(post.reports),
    })),
  ]

  items.sort((a, b) => new Date(b.flaggedAt ?? 0).getTime() - new Date(a.flaggedAt ?? 0).getTime())
  return { data: items }
})
