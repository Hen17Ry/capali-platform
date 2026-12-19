import { and, desc, eq, ne, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, studentProfiles, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { activeMenteesSql, availableMentorConditions } from '~~/server/utils/mentorship'

/** Suggestions personnalisées : sujets d'aide communs (1 point chacun) et ville visée (2 points). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)

  const [student] = await db
    .select({ needsHelp: studentProfiles.needsHelp, targetedCities: studentProfiles.targetedCities })
    .from(studentProfiles)
    .where(eq(studentProfiles.userId, user.id))
    .limit(1)

  const needsHelp = JSON.stringify(student?.needsHelp ?? [])
  const targetedCities = JSON.stringify(student?.targetedCities ?? [])

  const skillsScore = sql<number>`(
    select count(*)::int
    from jsonb_array_elements_text(coalesce(${mentorProfiles.helpTopics}, '[]'::jsonb)) as h(val)
    join jsonb_array_elements_text(${needsHelp}::jsonb) as s(val) on h.val = s.val
  )`
  const cityScore = sql<number>`case when ${users.cityCurrentFr} in (select jsonb_array_elements_text(${targetedCities}::jsonb)) then 2 else 0 end`
  const totalScore = sql<number>`(${skillsScore} + ${cityScore})`

  const recommended = await db
    .select({
      id: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      cityCurrentFr: users.cityCurrentFr,
      currentProfession: mentorProfiles.currentProfession,
      yearsExperience: mentorProfiles.yearsExperience,
      helpTopics: mentorProfiles.helpTopics,
      score: totalScore,
    })
    .from(users)
    .innerJoin(mentorProfiles, eq(users.id, mentorProfiles.userId))
    .where(and(...availableMentorConditions(), ne(users.id, user.id), sql`${activeMenteesSql} < ${mentorProfiles.maxMentees}`))
    .orderBy(desc(totalScore), desc(users.createdAt))
    // Scénario 3.1 du cahier des charges : « 2 à 3 mentors compatibles » proposés (MEN-17).
    .limit(3)

  return { data: recommended }
})
