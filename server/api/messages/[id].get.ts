import { Message } from '~~/server/models/Message'
import { requireUser } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { getMentorshipForParticipant } from '~~/server/utils/mentorship'
import { requireMongo } from '~~/server/utils/mongo'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, idParamSchema)
  // Les administrateurs peuvent consulter une conversation (modération), sans la marquer comme lue.
  const { mentorship, isParticipant } = await getMentorshipForParticipant(id, user, { allowAdmin: true })
  // Relation active : lecture et écriture ; relation clôturée : historique en lecture seule ; sinon, pas de conversation.
  if (isParticipant && mentorship.status !== 'accepted' && mentorship.status !== 'closed') {
    throw httpError(403, 'Cette conversation n\'est pas ouverte.', 'FORBIDDEN')
  }

  await requireMongo()
  const messages = await Message.find({ mentorshipId: id }).sort({ createdAt: -1 }).limit(500).lean()
  messages.reverse()

  if (isParticipant) {
    await Message.updateMany({ mentorshipId: id, senderId: { $ne: user.id }, isRead: false }, { $set: { isRead: true } })
  }
  return {
    data: messages,
    mentorship: { status: mentorship.status, closedAt: mentorship.closedAt, closeReason: mentorship.closeReason },
  }
})
