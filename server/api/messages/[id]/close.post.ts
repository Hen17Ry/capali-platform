import { z } from 'zod'
import { and, eq, inArray } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorshipRequests, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { getMentorshipForParticipant } from '~~/server/utils/mentorship'
import { createNotification } from '~~/server/utils/notifications'
import { notifyUser } from '~~/server/utils/realtime'

const bodySchema = z.object({ reason: z.string().trim().max(1000).optional() }).default({})

/** Clôture d'une relation de mentorat par le mentor, le mentoré ou un administrateur, avec un motif facultatif. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, idParamSchema)
  const { reason } = await validateBody(event, bodySchema)

  const { mentorship, isParticipant } = await getMentorshipForParticipant(id, user, { allowAdmin: true })

  const now = new Date()
  const [closed] = await db.update(mentorshipRequests)
    .set({ status: 'closed', closedAt: now, closedBy: user.id, closeReason: reason || null, updatedAt: now })
    .where(and(eq(mentorshipRequests.id, id), eq(mentorshipRequests.status, 'accepted')))
    .returning({ id: mentorshipRequests.id })
  if (!closed) throw httpError(409, 'Cette relation n\'est pas active.', 'CONFLICT')

  // Les autres participants sont prévenus (les deux membres si c'est un administrateur qui clôture).
  const recipients = [mentorship.menteeId, mentorship.mentorId].filter(participantId => participantId !== user.id)
  const people = await db.select({ id: users.id, email: users.email, deletedAt: users.deletedAt })
    .from(users).where(inArray(users.id, recipients))
  const closedByName = isParticipant ? user.name : 'L\'équipe CAP ALI'
  for (const person of people) {
    if (!person.deletedAt) void emailService.sendMentorshipClosed(person.email, closedByName, reason)
    void notifyUser(person.id, { type: 'conversation_closed', data: { mentorshipId: id } })
  }
  void createNotification(people.filter(person => !person.deletedAt).map(person => person.id), 'mentorship_closed', {
    // Historique en lecture seule, pour le mentor comme pour le mentoré.
    link: `/dashboard/messages/${id}`,
    params: { name: closedByName },
  })

  return { success: true, message: 'Relation terminée et conversation fermée.' }
})
