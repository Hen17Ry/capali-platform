import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorshipRequests, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { getMentorshipForParticipant } from '~~/server/utils/mentorship'
import { notifyUser } from '~~/server/utils/realtime'

const bodySchema = z.object({ reason: z.string().trim().max(1000).optional() }).default({})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, idParamSchema)
  const { reason } = await validateBody(event, bodySchema)

  const { mentorship } = await getMentorshipForParticipant(id, user, { allowAdmin: true })
  if (mentorship.mentorId !== user.id && !user.isAdmin) {
    throw httpError(403, 'Seul le mentor peut clore cette relation.', 'FORBIDDEN')
  }

  const [closed] = await db.update(mentorshipRequests)
    .set({ status: 'closed', mentorNote: reason || mentorship.mentorNote, updatedAt: new Date() })
    .where(and(eq(mentorshipRequests.id, id), eq(mentorshipRequests.status, 'accepted')))
    .returning({ id: mentorshipRequests.id })
  if (!closed) throw httpError(409, 'Cette relation n\'est pas active.', 'CONFLICT')

  const [mentee] = await db.select({ email: users.email }).from(users).where(eq(users.id, mentorship.menteeId)).limit(1)
  if (mentee) void emailService.sendMentorshipClosed(mentee.email, user.name, reason)
  void notifyUser(mentorship.menteeId, { type: 'conversation_closed', data: { mentorshipId: id } })

  return { success: true, message: 'Relation terminée et conversation fermée.' }
})
