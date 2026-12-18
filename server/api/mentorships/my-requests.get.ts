import { desc, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, mentorshipRequests, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'

/** Demandes de mentorat envoyées par le membre connecté (en attente, acceptées, refusées, annulées, clôturées). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const rows = await db
    .select({
      id: mentorshipRequests.id,
      status: mentorshipRequests.status,
      message: mentorshipRequests.message,
      mentorNote: mentorshipRequests.mentorNote,
      expiresAt: mentorshipRequests.expiresAt,
      createdAt: mentorshipRequests.createdAt,
      acceptedAt: mentorshipRequests.acceptedAt,
      updatedAt: mentorshipRequests.updatedAt,
      closedAt: mentorshipRequests.closedAt,
      closedBy: mentorshipRequests.closedBy,
      closeReason: mentorshipRequests.closeReason,
      mentor: {
        id: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
        currentProfession: mentorProfiles.currentProfession,
        cityInFrance: mentorProfiles.cityInFrance,
        email: users.email,
        whatsapp: users.whatsapp,
      },
    })
    .from(mentorshipRequests)
    .innerJoin(users, eq(users.id, mentorshipRequests.mentorId))
    .leftJoin(mentorProfiles, eq(mentorProfiles.userId, users.id))
    .where(eq(mentorshipRequests.menteeId, user.id))
    .orderBy(desc(mentorshipRequests.createdAt))
    .limit(100)

  return {
    // Coordonnées du mentor communiquées uniquement pendant une mise en relation acceptée (cahier des charges §4.2).
    data: rows.map(({ closedBy, mentor: { email, whatsapp, ...mentor }, ...row }) => ({
      ...row,
      mentor,
      contact: row.status === 'accepted' ? { email, whatsapp } : null,
      closedByMe: closedBy === user.id,
    })),
  }
})
