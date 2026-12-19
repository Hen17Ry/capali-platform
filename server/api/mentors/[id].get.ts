import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, users } from '~~/server/db/schema'
import { getAuthUser } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { activeMenteesSql, availableMentorConditions } from '~~/server/utils/mentorship'

export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const viewer = await getAuthUser(event)

  const [mentor] = await db
    .select({
      id: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      cityCurrentFr: users.cityCurrentFr,
      cityInFrance: mentorProfiles.cityInFrance,
      domain: users.domain,
      countryOrigin: users.countryOrigin,
      currentProfession: mentorProfiles.currentProfession,
      yearsExperience: mentorProfiles.yearsExperience,
      helpTopics: mentorProfiles.helpTopics,
      presentation: mentorProfiles.presentation,
      linkedinUrl: mentorProfiles.linkedinUrl,
      experiences: mentorProfiles.experiences,
      availableHoursMonth: mentorProfiles.availableHoursMonth,
      acceptsRemote: mentorProfiles.acceptsRemote,
      acceptsInperson: mentorProfiles.acceptsInperson,
      languages: mentorProfiles.languages,
      maxMentees: mentorProfiles.maxMentees,
      activeMentees: activeMenteesSql,
    })
    .from(users)
    .innerJoin(mentorProfiles, eq(users.id, mentorProfiles.userId))
    .where(and(eq(users.id, id), ...availableMentorConditions()))
    .limit(1)

  if (!mentor) throw httpError(404, 'Mentor introuvable.', 'NOT_FOUND')
  const { maxMentees, activeMentees, cityInFrance, ...publicMentor } = mentor
  const profile = { ...publicMentor, cityCurrentFr: cityInFrance || publicMentor.cityCurrentFr, hasCapacity: activeMentees < maxMentees }
  // Visiteur non connecté (cahier des charges §7.2 : fiche réservée aux membres) : aperçu sans données personnelles.
  if (!viewer) {
    return {
      data: { ...profile, name: profile.name.trim().split(/\s+/)[0] ?? '', avatarUrl: null, linkedinUrl: null, experiences: [], countryOrigin: null },
      meta: { preview: true },
    }
  }
  return { data: profile, meta: { preview: false } }
})
