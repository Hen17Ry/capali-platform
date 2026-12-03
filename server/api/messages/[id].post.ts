import { z } from 'zod'
import { Message } from '~~/server/models/Message'
import { requireUser } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { getMentorshipForParticipant } from '~~/server/utils/mentorship'
import { requireMongo } from '~~/server/utils/mongo'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { notifyUser } from '~~/server/utils/realtime'

const messageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text'),
    content: z.string().trim().min(1, 'Message vide.').max(5000, 'Message trop long (5 000 caractères maximum).'),
  }),
  z.object({
    type: z.literal('image'),
    // Uniquement une image déposée via /api/upload/image?folder=messages : pas de lien vers un site externe.
    mediaUrl: z.string().regex(/^\/s3\/messages\/[\w.-]+$/, 'Image invalide.'),
    content: z.string().trim().max(500).optional(),
  }),
])

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, idParamSchema)
  await checkRateLimit(event, 'send-message', { windowSeconds: 60, maxRequests: 30, key: user.id })
  const body = await validateBody(event, z.preprocess(
    value => (value && typeof value === 'object' && !('type' in value) ? { ...value, type: 'text' } : value),
    messageSchema,
  ))

  const { mentorship, isParticipant } = await getMentorshipForParticipant(id, user)
  if (!isParticipant || mentorship.status !== 'accepted') {
    throw httpError(403, 'Vous ne pouvez plus envoyer de messages dans cette conversation.', 'FORBIDDEN')
  }

  await requireMongo()
  const message = await Message.create({
    mentorshipId: id,
    senderId: user.id,
    type: body.type,
    content: body.content,
    mediaUrl: body.type === 'image' ? body.mediaUrl : undefined,
  })

  const receiverId = mentorship.menteeId === user.id ? mentorship.mentorId : mentorship.menteeId
  void notifyUser(receiverId, { type: 'new_message', data: message.toObject() })
  return { data: message }
})
