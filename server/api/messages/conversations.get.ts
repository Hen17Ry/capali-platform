import { and, eq, inArray, or } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorshipRequests, users } from '~~/server/db/schema'
import { Message } from '~~/server/models/Message'
import { requireUser } from '~~/server/utils/auth'
import { requireMongo } from '~~/server/utils/mongo'

interface ConversationSummary {
  _id: string
  lastContent?: string
  lastType?: 'text' | 'image'
  lastAt?: Date
  unread: number
}

/**
 * Conversations du membre : relations en cours et relations clôturées (historique en lecture seule).
 * P3-12 : une seule agrégation MongoDB pour toutes les conversations (dernier message et nombre de non lus),
 * au lieu de deux requêtes par relation.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const mentorships = await db
    .select({ id: mentorshipRequests.id, menteeId: mentorshipRequests.menteeId, mentorId: mentorshipRequests.mentorId, status: mentorshipRequests.status })
    .from(mentorshipRequests)
    .where(and(
      inArray(mentorshipRequests.status, ['accepted', 'closed']),
      or(eq(mentorshipRequests.menteeId, user.id), eq(mentorshipRequests.mentorId, user.id)),
    ))
    .limit(200)
  if (mentorships.length === 0) return { data: [] }

  const partnerIds = [...new Set(mentorships.map(m => (m.mentorId === user.id ? m.menteeId : m.mentorId)))]
  const partners = await db.select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl }).from(users).where(inArray(users.id, partnerIds))
  const partnerById = new Map(partners.map(partner => [partner.id, partner]))

  await requireMongo()
  const summaries = await Message.aggregate<ConversationSummary>([
    { $match: { mentorshipId: { $in: mentorships.map(m => m.id) } } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: '$mentorshipId',
        lastContent: { $first: '$content' },
        lastType: { $first: '$type' },
        lastAt: { $first: '$createdAt' },
        unread: { $sum: { $cond: [{ $and: [{ $ne: ['$senderId', user.id] }, { $eq: ['$isRead', false] }] }, 1, 0] } },
      },
    },
  ])
  const summaryById = new Map(summaries.map(summary => [summary._id, summary]))

  const conversations = mentorships.map((mentorship) => {
    const partnerId = mentorship.mentorId === user.id ? mentorship.menteeId : mentorship.mentorId
    const partner = partnerById.get(partnerId)
    const summary = summaryById.get(mentorship.id)
    return {
      id: mentorship.id,
      partnerId,
      partnerName: partner?.name ?? 'Membre',
      partnerAvatar: partner?.avatarUrl ?? null,
      lastMessage: summary?.lastContent || null,
      lastMessageType: summary?.lastType ?? null,
      lastMessageAt: summary?.lastAt ?? new Date(0),
      unreadCount: summary?.unread ?? 0,
      isClosed: mentorship.status === 'closed',
    }
  })

  conversations.sort((a, b) => Number(a.isClosed) - Number(b.isClosed) || new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
  return { data: conversations }
})
