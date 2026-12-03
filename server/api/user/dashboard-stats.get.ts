import { and, eq, gte, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { events, mentorshipRequests, resources } from '~~/server/db/schema'
import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { requireUser } from '~~/server/utils/auth'
import { logger } from '~~/server/utils/logger'
import { connectMongo } from '~~/server/utils/mongo'

const count = sql<number>`count(*)::int`

/** Membres ayant participé au forum (MongoDB) ; 0 si le forum est momentanément indisponible. */
async function activeForumMembers(): Promise<number> {
  if (!(await connectMongo())) return 0
  try {
    const [threadAuthors, postAuthors] = await Promise.all([ForumThread.distinct('authorId'), ForumPost.distinct('authorId')])
    return new Set([...threadAuthors, ...postAuthors]).size
  }
  catch (error) {
    logger.warn('stats.forum_unavailable', { error })
    return 0
  }
}

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  if (user.status === 'mentor') {
    const [[pending], [active]] = await Promise.all([
      db.select({ count }).from(mentorshipRequests).where(and(eq(mentorshipRequests.mentorId, user.id), eq(mentorshipRequests.status, 'pending'))),
      db.select({ count }).from(mentorshipRequests).where(and(eq(mentorshipRequests.mentorId, user.id), eq(mentorshipRequests.status, 'accepted'))),
    ])
    return { pendingRequests: pending?.count ?? 0, activeMentees: active?.count ?? 0 }
  }

  const [[upcoming], [published], forumMembers] = await Promise.all([
    db.select({ count }).from(events).where(gte(events.eventDate, new Date())),
    db.select({ count }).from(resources).where(eq(resources.isDraft, false)),
    activeForumMembers(),
  ])
  return { upcomingEvents: upcoming?.count ?? 0, totalResources: published?.count ?? 0, activeForumMembers: forumMembers }
})
