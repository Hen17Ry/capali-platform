import { z } from 'zod'
import { and, eq, inArray } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, mentorshipRequests, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { addBusinessDays } from '~~/server/utils/dates'
import { httpError, uuidSchema, validateBody } from '~~/server/utils/http'
import {
  activeMenteeCount,
  availableMentorConditions,
  lockKey,
  MAX_ACTIVE_MENTORS_PER_MENTEE,
  MENTORSHIP_MESSAGE_MIN_LENGTH,
  MENTORSHIP_REQUEST_BUSINESS_DAYS,
} from '~~/server/utils/mentorship'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const requestSchema = z.object({
  mentorId: uuidSchema,
  message: z.string().trim()
    .min(MENTORSHIP_MESSAGE_MIN_LENGTH, `Votre message doit contenir au moins ${MENTORSHIP_MESSAGE_MIN_LENGTH} caractères : présentez-vous et expliquez vos besoins.`)
    .max(2000),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, { verified: true })
  await checkRateLimit(event, 'mentorship-request', { windowSeconds: 86_400, maxRequests: 10, key: user.id })
  const { mentorId, message } = await validateBody(event, requestSchema)
  if (mentorId === user.id) throw httpError(400, 'Vous ne pouvez pas vous envoyer une demande.')

  const mentor = await db.transaction(async (tx) => {
    // Deux demandes simultanées du même mentoré ne doivent pas contourner les limites.
    await lockKey(tx, `mentorship-request:${user.id}`)

    const [mentorRow] = await tx
      .select({ id: users.id, name: users.name, email: users.email, maxMentees: mentorProfiles.maxMentees })
      .from(users)
      .innerJoin(mentorProfiles, eq(users.id, mentorProfiles.userId))
      .where(and(eq(users.id, mentorId), ...availableMentorConditions()))
      .limit(1)
    if (!mentorRow) throw httpError(404, 'Ce mentor n\'est pas disponible actuellement.', 'NOT_FOUND')

    const active = await tx
      .select({ mentorId: mentorshipRequests.mentorId })
      .from(mentorshipRequests)
      .where(and(eq(mentorshipRequests.menteeId, user.id), inArray(mentorshipRequests.status, ['pending', 'accepted'])))

    if (active.some(row => row.mentorId === mentorId)) {
      throw httpError(409, 'Vous avez déjà une demande en cours ou acceptée avec ce mentor.', 'CONFLICT')
    }
    if (active.length >= MAX_ACTIVE_MENTORS_PER_MENTEE) {
      throw httpError(409, `Vous ne pouvez pas avoir plus de ${MAX_ACTIVE_MENTORS_PER_MENTEE} mentors (ou demandes en attente) simultanément.`, 'CONFLICT')
    }
    if (await activeMenteeCount(mentorId, tx) >= mentorRow.maxMentees) {
      throw httpError(409, 'Ce mentor accompagne déjà le nombre maximum de personnes. Choisissez un autre mentor.', 'CONFLICT')
    }

    await tx.insert(mentorshipRequests).values({
      menteeId: user.id,
      mentorId,
      message,
      expiresAt: addBusinessDays(new Date(), MENTORSHIP_REQUEST_BUSINESS_DAYS),
    })
    return mentorRow
  })

  void emailService.sendNewMentorshipRequest(mentor.email, user.name, message)
  return { success: true }
})
