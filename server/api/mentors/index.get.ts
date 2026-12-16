import { and, asc, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, users } from '~~/server/db/schema'
import { activeMenteesSql, availableMentorConditions } from '~~/server/utils/mentorship'

export default defineEventHandler(async () => {
  const mentors = await db
    .select({
      id: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      cityCurrentFr: users.cityCurrentFr,
      currentProfession: mentorProfiles.currentProfession,
      yearsExperience: mentorProfiles.yearsExperience,
      helpTopics: mentorProfiles.helpTopics,
      languages: mentorProfiles.languages,
      acceptsRemote: mentorProfiles.acceptsRemote,
      acceptsInperson: mentorProfiles.acceptsInperson,
      maxMentees: mentorProfiles.maxMentees,
      activeMentees: activeMenteesSql,
    })
    .from(users)
    .innerJoin(mentorProfiles, eq(users.id, mentorProfiles.userId))
    .where(and(...availableMentorConditions()))
    .orderBy(asc(users.name))

  return {
    data: mentors.map(({ maxMentees, activeMentees, ...mentor }) => ({ ...mentor, hasCapacity: activeMentees < maxMentees })),
  }
})
