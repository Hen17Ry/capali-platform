import { z } from 'zod'
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { emailSchema, httpError, validateBody } from '~~/server/utils/http'
import { hashUserPassword, needsRehash, verifyAgainstDummy, verifyUserPassword } from '~~/server/utils/password'
import { logger } from '~~/server/utils/logger'
import { assertLoginAllowed, loginContext, recordLoginFailure, recordLoginSuccess } from '~~/server/utils/loginThrottle'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { createSession, deleteSession, getSessionIdFromEvent, setSessionCookie } from '~~/server/utils/session'

const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Mot de passe requis.').max(200),
  remember: z.boolean().optional().default(false),
})

const INVALID_CREDENTIALS = 'Email ou mot de passe incorrect.'

export default defineEventHandler(async (event) => {
  // 5 tentatives de connexion par minute et par IP (cahier des charges §8.1)
  await checkRateLimit(event, 'login', { windowSeconds: 60, maxRequests: 5 })
  const { email, password, remember } = await validateBody(event, loginSchema)
  // Puis par compte (attaques réparties sur de nombreuses IP) : server/utils/loginThrottle.ts.
  const throttle = loginContext(event, email)
  await assertLoginAllowed(event, throttle)

  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      passwordHash: users.passwordHash,
      status: users.status,
      isAdmin: users.isAdmin,
      avatarUrl: users.avatarUrl,
      emailVerifiedAt: users.emailVerifiedAt,
      suspendedAt: users.suspendedAt,
    })
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1)

  const valid = user?.passwordHash
    ? await verifyUserPassword(password, user.passwordHash)
    : await verifyAgainstDummy(password)
  if (!user || !valid) {
    await recordLoginFailure(throttle, user?.id ?? null)
    throw httpError(401, INVALID_CREDENTIALS, 'UNAUTHORIZED')
  }

  if (user.suspendedAt) {
    logger.warn('auth.login_suspended_account', { userId: user.id })
    throw httpError(403, 'Votre compte est suspendu. Contactez l\'équipe CAP ALI si vous pensez qu\'il s\'agit d\'une erreur.', 'FORBIDDEN')
  }

  // Anciens mots de passe hachés avec un coût bcrypt plus faible : on les renforce de façon transparente.
  if (user.passwordHash && needsRehash(user.passwordHash)) {
    await db.update(users).set({ passwordHash: await hashUserPassword(password) }).where(eq(users.id, user.id))
  }

  // Nouvelle session à chaque connexion (pas de fixation de session).
  const previousSessionId = getSessionIdFromEvent(event)
  if (previousSessionId) await deleteSession(previousSessionId)

  const sessionId = await createSession({
    userId: user.id,
    email: user.email,
    name: user.name,
    status: user.status,
    isAdmin: user.isAdmin,
    avatarUrl: user.avatarUrl,
  }, { remember })
  setSessionCookie(event, sessionId, { remember })
  await recordLoginSuccess(event, throttle, user.id)

  return {
    data: {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        status: user.status,
        isAdmin: user.isAdmin,
        avatarUrl: user.avatarUrl,
        emailVerified: Boolean(user.emailVerifiedAt),
      },
    },
  }
})
