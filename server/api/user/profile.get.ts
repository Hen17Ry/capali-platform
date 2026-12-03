import { eq, getTableColumns } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, studentProfiles, users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { httpError } from '~~/server/utils/http'

// Jamais de hash de mot de passe ni de jeton de réinitialisation dans une réponse.
const { passwordHash: _hash, resetPasswordToken: _token, resetPasswordExpires: _expires, ...publicUserColumns } = getTableColumns(users)

export default defineEventHandler(async (event) => {
  const authUser = await requireUser(event)

  const [user] = await db.select(publicUserColumns).from(users).where(eq(users.id, authUser.id)).limit(1)
  if (!user) throw httpError(404, 'Utilisateur introuvable.', 'NOT_FOUND')

  const [mentorProfile] = user.status === 'mentor'
    ? await db.select().from(mentorProfiles).where(eq(mentorProfiles.userId, user.id)).limit(1)
    : []
  const [studentProfile] = user.status !== 'mentor'
    ? await db.select().from(studentProfiles).where(eq(studentProfiles.userId, user.id)).limit(1)
    : []

  return {
    data: {
      ...user,
      emailVerified: Boolean(user.emailVerifiedAt),
      mentorProfile: mentorProfile ?? null,
      studentProfile: studentProfile ?? null,
    },
  }
})
