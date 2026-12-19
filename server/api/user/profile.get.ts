import { and, eq, getTableColumns } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, oauthAccounts, studentProfiles, users } from '~~/server/db/schema'
import { isGoogleAuthEnabled } from '~~/server/utils/googleAuth'
import { requireUser } from '~~/server/utils/auth'
import { httpError } from '~~/server/utils/http'

// Jamais de hash de mot de passe ni de jeton de réinitialisation dans une réponse.
const { passwordHash: _hash, resetPasswordToken: _token, resetPasswordExpires: _expires, ...publicUserColumns } = getTableColumns(users)

export default defineEventHandler(async (event) => {
  const authUser = await requireUser(event)

  const [user] = await db.select({ ...publicUserColumns, passwordHash: users.passwordHash }).from(users).where(eq(users.id, authUser.id)).limit(1)
  if (!user) throw httpError(404, 'Utilisateur introuvable.', 'NOT_FOUND')
  const { passwordHash, ...profile } = user
  const [google] = await db.select({ email: oauthAccounts.email, createdAt: oauthAccounts.createdAt }).from(oauthAccounts)
    .where(and(eq(oauthAccounts.userId, user.id), eq(oauthAccounts.provider, 'google'))).limit(1)

  const [mentorProfile] = user.status === 'mentor'
    ? await db.select().from(mentorProfiles).where(eq(mentorProfiles.userId, user.id)).limit(1)
    : []
  const [studentProfile] = user.status !== 'mentor'
    ? await db.select().from(studentProfiles).where(eq(studentProfiles.userId, user.id)).limit(1)
    : []

  return {
    data: {
      ...profile,
      emailVerified: Boolean(user.emailVerifiedAt),
      // Le hash n'est jamais renvoyé : seulement le fait qu'un mot de passe existe (compte créé avec Google sinon).
      hasPassword: Boolean(passwordHash),
      externalAccounts: { google: google ? { email: google.email, linkedAt: google.createdAt } : null, googleAvailable: isGoogleAuthEnabled() },
      mentorProfile: mentorProfile ?? null,
      studentProfile: studentProfile ?? null,
    },
  }
})
