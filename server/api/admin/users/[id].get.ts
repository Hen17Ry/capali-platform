import { eq, getTableColumns } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, users } from '~~/server/db/schema'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

// Jamais de hash de mot de passe ni de jeton de réinitialisation dans une réponse.
const { passwordHash: _hash, resetPasswordToken: _token, resetPasswordExpires: _expires, ...publicUserColumns } = getTableColumns(users)

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)

  const [user] = await db.select(publicUserColumns).from(users).where(eq(users.id, id)).limit(1)
  if (!user) throw httpError(404, 'Utilisateur introuvable.', 'NOT_FOUND')

  const [mentorProfile] = user.status === 'mentor'
    ? await db.select().from(mentorProfiles).where(eq(mentorProfiles.userId, id)).limit(1)
    : []

  return { data: { ...user, mentorProfile: mentorProfile ?? null } }
})
