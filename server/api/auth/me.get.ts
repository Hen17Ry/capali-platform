import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { refreshSession } from '~~/server/utils/session'

export default defineEventHandler(async (event) => {
  const authUser = await requireUser(event)

  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
      isAdmin: users.isAdmin,
      avatarUrl: users.avatarUrl,
      countryOrigin: users.countryOrigin,
      cityCurrentFr: users.cityCurrentFr,
      domain: users.domain,
      bio: users.bio,
      notifEmail: users.notifEmail,
      emailVerifiedAt: users.emailVerifiedAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, authUser.id))
    .limit(1)

  // Expiration glissante de la session à chaque activité.
  await refreshSession(authUser.sessionId)

  return { data: { ...user, emailVerified: Boolean(user?.emailVerifiedAt) } }
})
