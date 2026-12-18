import { and, asc, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, users } from '~~/server/db/schema'
import { getAuthUser } from '~~/server/utils/auth'
import { availableMentorConditions, hasCapacitySql } from '~~/server/utils/mentorship'

/** Prénom seul : un visiteur non connecté ne voit pas l'identité complète des mentors. */
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? ''

/**
 * Mentors validés, disponibles et non complets (cahier des charges §4.2 et scénario 3.3 : au-delà de son maximum de
 * mentorés, le profil est mis en pause). Les filtres (ville, domaine, présentiel / distanciel) sont appliqués par la page.
 * Cahier des charges §7.2 : la liste complète est réservée aux membres connectés ; un visiteur en voit un aperçu
 * (prénom, ville, métier, sujets, formats) sans photo ni lien personnel.
 */
export default defineEventHandler(async (event) => {
  const viewer = await getAuthUser(event)

  const mentors = await db
    .select({
      id: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      cityCurrentFr: users.cityCurrentFr,
      cityInFrance: mentorProfiles.cityInFrance,
      domain: users.domain,
      currentProfession: mentorProfiles.currentProfession,
      yearsExperience: mentorProfiles.yearsExperience,
      helpTopics: mentorProfiles.helpTopics,
      languages: mentorProfiles.languages,
      acceptsRemote: mentorProfiles.acceptsRemote,
      acceptsInperson: mentorProfiles.acceptsInperson,
    })
    .from(users)
    .innerJoin(mentorProfiles, eq(users.id, mentorProfiles.userId))
    .where(and(...availableMentorConditions(), hasCapacitySql))
    .orderBy(asc(users.name))
    .limit(500)

  return {
    data: mentors.map(({ cityInFrance, ...mentor }) => ({
      ...mentor,
      cityCurrentFr: cityInFrance || mentor.cityCurrentFr,
      hasCapacity: true,
      ...(viewer ? {} : { name: firstName(mentor.name), avatarUrl: null }),
    })),
    meta: { preview: !viewer },
  }
})
