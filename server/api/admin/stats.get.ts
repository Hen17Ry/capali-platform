import { and, asc, desc, eq, gte, isNull, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { eventAttendees, events, mentorProfiles, mentorshipRequests, paymentAttempts, resources, users } from '~~/server/db/schema'
import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { defineAdminHandler } from '~~/server/utils/auth'
import { logger } from '~~/server/utils/logger'
import { connectMongo } from '~~/server/utils/mongo'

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

/** Début du mois `offset` mois avant le mois courant (fuseau du serveur). */
function monthStart(now: Date, offset = 0): Date {
  return new Date(now.getFullYear(), now.getMonth() - offset, 1)
}

/**
 * Tableau de bord administrateur (cahier des charges §4.5 et scénario 3.4) : inscrits (total, ce mois, évolution sur
 * 12 mois), mises en relation (actives, clôturées, en attente, nouvelles ce mois), ressources les plus consultées,
 * événements à venir avec leurs inscrits, contenus signalés, candidatures mentors et paiements à examiner.
 * Toutes les valeurs sont calculées à partir des données réelles ; aucune valeur n'est estimée.
 */
export default defineAdminHandler(async () => {
  const now = new Date()
  const startOfMonth = monthStart(now)
  const twelveMonthsAgo = monthStart(now, 11)
  const activeUser = isNull(users.deletedAt)

  const [
    totalUsers, newUsersThisMonth, signupRows, mentorshipStats, newMentorshipsThisMonth, pendingMentors,
    totalResources, topResources, upcomingEvents, upcomingCount, flaggedPosts, paymentsToReview,
  ] = await Promise.all([
    db.select({ count }).from(users).where(activeUser).then(first),
    db.select({ count }).from(users).where(and(activeUser, gte(users.createdAt, startOfMonth))).then(first),
    db.select({ month: sql<string>`to_char(date_trunc('month', ${users.createdAt}), 'YYYY-MM')`, count })
      .from(users).where(and(activeUser, gte(users.createdAt, twelveMonthsAgo)))
      .groupBy(sql`1`).orderBy(sql`1`),
    db.select({ status: mentorshipRequests.status, count }).from(mentorshipRequests).groupBy(mentorshipRequests.status),
    db.select({ count }).from(mentorshipRequests).where(gte(mentorshipRequests.acceptedAt, startOfMonth)).then(first),
    db.select({ count }).from(mentorProfiles)
      .innerJoin(users, eq(users.id, mentorProfiles.userId))
      .where(and(eq(mentorProfiles.reviewStatus, 'pending'), activeUser))
      .then(first),
    db.select({ count }).from(resources).where(eq(resources.isDraft, false)).then(first),
    db.select({ id: resources.id, title: resources.title, viewCount: resources.viewCount })
      .from(resources).where(and(eq(resources.isDraft, false), sql`${resources.viewCount} > 0`))
      .orderBy(desc(resources.viewCount)).limit(5),
    db.select({
      id: events.id,
      title: events.title,
      eventDate: events.eventDate,
      maxAttendees: events.maxAttendees,
      attendees: sql<number>`count(${eventAttendees.id}) filter (where ${eventAttendees.paymentStatus} in ('free', 'paid'))::int`,
    }).from(events).leftJoin(eventAttendees, eq(eventAttendees.eventId, events.id))
      .where(gte(events.eventDate, now)).groupBy(events.id).orderBy(asc(events.eventDate)).limit(5),
    db.select({ count }).from(events).where(gte(events.eventDate, now)).then(first),
    flaggedForumContent(),
    db.select({ count }).from(paymentAttempts).where(eq(paymentAttempts.status, 'needs_review')).then(first),
  ])

  const mentorships = { pending: 0, accepted: 0, refused: 0, cancelled: 0, closed: 0 }
  for (const row of mentorshipStats) mentorships[row.status] = row.count

  // 12 mois consécutifs, y compris les mois sans inscription (courbe continue).
  const byMonth = new Map(signupRows.map(row => [row.month, row.count]))
  const signupsByMonth = Array.from({ length: 12 }, (_, index) => {
    const date = monthStart(now, 11 - index)
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
    return { month: key, count: byMonth.get(key) ?? 0 }
  })

  return {
    data: {
      users: { total: totalUsers, newThisMonth: newUsersThisMonth, byMonth: signupsByMonth },
      mentorships: { ...mentorships, newThisMonth: newMentorshipsThisMonth },
      pendingMentors,
      resources: totalResources,
      topResources,
      upcomingEvents: upcomingCount,
      upcomingEventList: upcomingEvents,
      flaggedPosts,
      paymentsToReview,
    },
  }
})
