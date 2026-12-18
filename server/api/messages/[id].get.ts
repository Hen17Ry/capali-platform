import { inArray } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { Message } from '~~/server/models/Message'
import { recordAudit } from '~~/server/utils/audit'
import { requireUser } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateParams, validateQuery } from '~~/server/utils/http'
import { getMentorshipForParticipant } from '~~/server/utils/mentorship'
import { requireMongo } from '~~/server/utils/mongo'

const querySchema = z.object({
  /** Curseur : messages antérieurs à cette date (chargement de l'historique plus ancien). */
  before: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, idParamSchema)
  const { before, limit } = validateQuery(event, querySchema)
  // Les administrateurs peuvent consulter une conversation (modération), sans la marquer comme lue.
  const { mentorship, isParticipant } = await getMentorshipForParticipant(id, user, { allowAdmin: true })
  // Relation active : lecture et écriture ; relation clôturée : historique en lecture seule ; sinon, pas de conversation.
  if (isParticipant && mentorship.status !== 'accepted' && mentorship.status !== 'closed') {
    throw httpError(403, 'Cette conversation n\'est pas ouverte.', 'FORBIDDEN')
  }

  await requireMongo()
  // P3-12 : pagination par curseur au lieu d'un plafond de 500 messages ; les plus récents d'abord côté requête,
  // renvoyés dans l'ordre chronologique. Un message de plus est lu pour savoir s'il reste un historique plus ancien.
  const filter = before ? { mentorshipId: id, createdAt: { $lt: new Date(before) } } : { mentorshipId: id }
  const page = await Message.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean()
  const hasMore = page.length > limit
  const messages = page.slice(0, limit).reverse()

  // Consultation par l'équipe (hors participants) : tracée au journal d'audit, une fois par ouverture (pas à chaque
  // page d'historique). Accès non prévu par le cahier des charges : voir PRODUCT_DECISIONS.md (PD-23).
  if (!isParticipant && !before) {
    await recordAudit({ actorId: user.id, action: 'admin.conversation_viewed', targetType: 'mentorship', targetId: id })
  }

  if (isParticipant && !before) {
    await Message.updateMany({ mentorshipId: id, senderId: { $ne: user.id }, isRead: false }, { $set: { isRead: true } })
  }
  // Nom et photo des deux participants (en-tête de la conversation) ; un compte supprimé est déjà anonymisé.
  const people = await db.select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl }).from(users)
    .where(inArray(users.id, [mentorship.mentorId, mentorship.menteeId]))
  return {
    data: messages,
    mentorship: {
      status: mentorship.status,
      closedAt: mentorship.closedAt,
      closeReason: mentorship.closeReason,
      mentor: people.find(person => person.id === mentorship.mentorId) ?? null,
      mentee: people.find(person => person.id === mentorship.menteeId) ?? null,
    },
    meta: { hasMore, oldest: messages[0]?.createdAt ?? null },
  }
})
