import { and, eq, gte, isNull, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { events, mentorProfiles, mentorshipRequests, resources, users } from '~~/server/db/schema'
import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { logger } from '~~/server/utils/logger'
import { connectMongo } from '~~/server/utils/mongo'
import { defineAdminHandler } from '~~/server/utils/auth'

const count = sql<number>`count(*)::int`
const first = (rows: Array<{ count: number }>) => rows[0]?.count ?? 0

/** Contenus du forum (MongoDB) en attente de modération. */
async function flaggedForumContent(): Promise<number> {
  if (!(await connectMongo())) return 0
  try {
    const filter = { 'reports.0': { $exists: true } }
    const [threads, posts] = await Promise.all([ForumThread.countDocuments(filter), ForumPost.countDocuments(filter)])
    return threads + posts
  }
  catch (error) {
    logger.warn('stats.forum_unavailable', { error })
    return 0
  }
}

export default defineAdminHandler(async () => {
  const now = new Date()
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)

  const [totalUsers, newUsersThisMonth, mentorshipStats, pendingMentors, totalResources, upcomingEvents, flaggedPosts] = await Promise.all([
    db.select({ count }).from(users).where(isNull(users.deletedAt)).then(first),
    db.select({ count }).from(users).where(and(isNull(users.deletedAt), gte(users.createdAt, startOfMonth))).then(first),
    db.select({ status: mentorshipRequests.status, count }).from(mentorshipRequests).groupBy(mentorshipRequests.status),
    db.select({ count }).from(mentorProfiles)
      .innerJoin(users, eq(users.id, mentorProfiles.userId))
      .where(and(eq(mentorProfiles.isValidated, false), isNull(users.deletedAt)))
      .then(first),
    db.select({ count }).from(resources).where(eq(resources.isDraft, false)).then(first),
    db.select({ count }).from(events).where(gte(events.eventDate, now)).then(first),
    flaggedForumContent(),
  ])

  const mentorships = { pending: 0, accepted: 0, refused: 0, cancelled: 0, closed: 0 }
  for (const row of mentorshipStats) mentorships[row.status] = row.count

  return {
    data: {
      users: { total: totalUsers, newThisMonth: newUsersThisMonth },
      mentorships,
      pendingMentors,
      resources: totalResources,
      upcomingEvents,
      flaggedPosts,
    },
  }
})
