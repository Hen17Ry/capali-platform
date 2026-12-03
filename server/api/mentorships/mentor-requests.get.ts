import { desc, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorshipRequests, studentProfiles, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { httpError } from '~~/server/utils/http'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  if (user.status !== 'mentor') throw httpError(403, 'Réservé aux mentors.', 'FORBIDDEN')

  const requests = await db
    .select({
      id: mentorshipRequests.id,
      status: mentorshipRequests.status,
      message: mentorshipRequests.message,
      createdAt: mentorshipRequests.createdAt,
      expiresAt: mentorshipRequests.expiresAt,
      closedAt: mentorshipRequests.closedAt,
      closeReason: mentorshipRequests.closeReason,
      mentee: {
        id: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
        cityCurrentFr: users.cityCurrentFr,
      },
      studentProfile: {
        educationLevel: studentProfiles.educationLevel,
        schoolName: studentProfiles.schoolName,
        arrivalDate: studentProfiles.arrivalDate,
        needsHelp: studentProfiles.needsHelp,
        targetedCities: studentProfiles.targetedCities,
        presentation: studentProfiles.presentation,
      },
    })
    .from(mentorshipRequests)
    .innerJoin(users, eq(mentorshipRequests.menteeId, users.id))
    .leftJoin(studentProfiles, eq(users.id, studentProfiles.userId))
    .where(eq(mentorshipRequests.mentorId, user.id))
    .orderBy(desc(mentorshipRequests.createdAt))
    .limit(200)

  return { data: requests }
})
