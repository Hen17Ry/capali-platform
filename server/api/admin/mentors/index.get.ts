import { and, desc, eq, isNull, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~~/server/db'
import { mentorProfiles, users } from '~~/server/db/schema'
import { defineAdminHandler } from '~~/server/utils/auth'
import { validateQuery } from '~~/server/utils/http'
import { activeMenteesSql } from '~~/server/utils/mentorship'

const querySchema = z.object({
  filter: z.enum(['all', 'pending', 'info_requested', 'refused', 'validated', 'paused']).catch('all').default('all'),
})

/**
 * Profils mentors pour l'équipe (cahier des charges §4.5) : candidatures en attente, compléments demandés, refus,
 * mentors validés avec leur charge (mentorés en cours / maximum), profils en pause.
 */
export default defineAdminHandler(async (event) => {
  const { filter } = validateQuery(event, querySchema)

  const conditions: SQL[] = [isNull(users.deletedAt)]
  if (filter === 'pending' || filter === 'info_requested' || filter === 'refused') conditions.push(eq(mentorProfiles.reviewStatus, filter))
  else if (filter === 'validated') conditions.push(eq(mentorProfiles.isValidated, true))
  else if (filter === 'paused') conditions.push(eq(mentorProfiles.isPaused, true))

  const rows = await db
    .select({
      userId: mentorProfiles.userId,
      cityInFrance: mentorProfiles.cityInFrance,
      availableHoursMonth: mentorProfiles.availableHoursMonth,
      maxMentees: mentorProfiles.maxMentees,
      activeMentees: activeMenteesSql,
      acceptsRemote: mentorProfiles.acceptsRemote,
      acceptsInperson: mentorProfiles.acceptsInperson,
      languages: mentorProfiles.languages,
      helpTopics: mentorProfiles.helpTopics,
      currentProfession: mentorProfiles.currentProfession,
      linkedinUrl: mentorProfiles.linkedinUrl,
      presentation: mentorProfiles.presentation,
      motivation: mentorProfiles.motivation,
      isValidated: mentorProfiles.isValidated,
      isPaused: mentorProfiles.isPaused,
      validatedAt: mentorProfiles.validatedAt,
      reviewStatus: mentorProfiles.reviewStatus,
      reviewNote: mentorProfiles.reviewNote,
      reviewedAt: mentorProfiles.reviewedAt,
      createdAt: mentorProfiles.createdAt,
      userName: users.name,
      userEmail: users.email,
      userDomain: users.domain,
      userAvatar: users.avatarUrl,
      userSuspended: users.suspendedAt,
    })
    .from(mentorProfiles)
    .innerJoin(users, eq(mentorProfiles.userId, users.id))
    .where(and(...conditions))
    .orderBy(desc(mentorProfiles.createdAt))
    .limit(500)

  return { data: rows.map(({ userSuspended, ...row }) => ({ ...row, isSuspended: Boolean(userSuspended) })) }
})
