import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, mentorshipRequests, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { activeMenteeCount, lockKey } from '~~/server/utils/mentorship'

const bodySchema = z.object({
  status: z.enum(['accepted', 'refused']),
  mentorNote: z.string().trim().max(1000).optional(),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  if (user.status !== 'mentor') throw httpError(403, 'Réservé aux mentors.', 'FORBIDDEN')
  const { id } = validateParams(event, idParamSchema)
  const { status, mentorNote } = await validateBody(event, bodySchema)

  const request = await db.transaction(async (tx) => {
    // Sérialise les réponses d'un même mentor : deux acceptations simultanées ne dépassent pas sa capacité.
    await lockKey(tx, `mentorship-capacity:${user.id}`)

    const [existing] = await tx
      .select({ id: mentorshipRequests.id, status: mentorshipRequests.status, menteeId: mentorshipRequests.menteeId, expiresAt: mentorshipRequests.expiresAt })
      .from(mentorshipRequests)
      .where(and(eq(mentorshipRequests.id, id), eq(mentorshipRequests.mentorId, user.id)))
      .limit(1)
    if (!existing) throw httpError(404, 'Demande introuvable.', 'NOT_FOUND')
    if (existing.status !== 'pending' || existing.expiresAt < new Date()) {
      throw httpError(409, 'Cette demande n\'est plus en attente.', 'CONFLICT')
    }

    if (status === 'accepted') {
      const [profile] = await tx.select({ maxMentees: mentorProfiles.maxMentees, isValidated: mentorProfiles.isValidated })
        .from(mentorProfiles).where(eq(mentorProfiles.userId, user.id)).limit(1)
      // Validation retirée par l'équipe (ou jamais accordée) : plus de nouvelle relation ; refuser reste possible.
      if (!profile?.isValidated) {
        throw httpError(403, 'Votre profil de mentor n\'est pas validé : vous ne pouvez pas accepter de demande.', 'FORBIDDEN')
      }
      if (await activeMenteeCount(user.id, tx) >= profile.maxMentees) {
        throw httpError(409, 'Vous avez atteint votre nombre maximum de mentorés.', 'CONFLICT')
      }
    }

    await tx.update(mentorshipRequests)
      .set({ status, mentorNote: mentorNote || null, updatedAt: new Date() })
      .where(eq(mentorshipRequests.id, id))
    return existing
  })

  const [mentee] = await db.select({ email: users.email }).from(users).where(eq(users.id, request.menteeId)).limit(1)
  if (mentee) void emailService.sendMentorshipResponse(mentee.email, user.name, status === 'accepted', mentorNote)

  return { success: true }
})
