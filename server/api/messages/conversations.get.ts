import { and, eq, inArray, or } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorshipRequests, users } from '~~/server/db/schema'
import { Message } from '~~/server/models/Message'
import { requireUser } from '~~/server/utils/auth'
import { requireMongo } from '~~/server/utils/mongo'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const mentorships = await db
    .select({ id: mentorshipRequests.id, menteeId: mentorshipRequests.menteeId, mentorId: mentorshipRequests.mentorId })
    .from(mentorshipRequests)
    .where(and(
      eq(mentorshipRequests.status, 'accepted'),
      or(eq(mentorshipRequests.menteeId, user.id), eq(mentorshipRequests.mentorId, user.id)),
    ))
  if (mentorships.length === 0) return { data: [] }

  const partnerIds = [...new Set(mentorships.map(m => (m.mentorId === user.id ? m.menteeId : m.mentorId)))]
  const partners = await db.select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl }).from(users).where(inArray(users.id, partnerIds))
  const partnerById = new Map(partners.map(partner => [partner.id, partner]))

  await requireMongo()
  const conversations = await Promise.all(mentorships.map(async (mentorship) => {
    const partnerId = mentorship.mentorId === user.id ? mentorship.menteeId : mentorship.mentorId
    const partner = partnerById.get(partnerId)
    const [lastMessage, unreadCount] = await Promise.all([
      Message.findOne({ mentorshipId: mentorship.id }).sort({ createdAt: -1 }).lean(),
      Message.countDocuments({ mentorshipId: mentorship.id, senderId: partnerId, isRead: false }),
    ])
    return {
      id: mentorship.id,
      partnerId,
      partnerName: partner?.name ?? 'Membre',
      partnerAvatar: partner?.avatarUrl ?? null,
      lastMessage: lastMessage?.content || (lastMessage?.type === 'image' ? '📷 Image' : 'Nouvelle conversation'),
      lastMessageAt: lastMessage?.createdAt ?? new Date(0),
      unreadCount,
    }
  }))

  conversations.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime())
  return { data: conversations }
})
