import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { deleteUserAccount } from '~~/server/utils/account'
import { requireUser } from '~~/server/utils/auth'
import { httpError, validateBody } from '~~/server/utils/http'
import { verifyUserPassword } from '~~/server/utils/password'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { clearSessionCookie, getRedisSession } from '~~/server/utils/session'

/** Compte sans mot de passe (créé avec Google) : la session doit avoir été ouverte il y a moins de 15 minutes. */
const RECENT_LOGIN_MS = 15 * 60 * 1000

/**
 * Double confirmation : le mot « SUPPRIMER » (« DELETE » dans l'interface anglaise) saisi en toutes lettres, et le mot
 * de passe du compte ; pour un compte Google sans mot de passe, une connexion récente.
 */
const bodySchema = z.object({
  password: z.string().max(200).optional(),
  confirmation: z.string().trim().refine(value => ['SUPPRIMER', 'DELETE'].includes(value.toUpperCase()), 'Saisissez SUPPRIMER pour confirmer.'),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await checkRateLimit(event, 'delete-account', { windowSeconds: 900, maxRequests: 5, key: user.id })
  const { password } = await validateBody(event, bodySchema)

  const [account] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1)
  if (account?.passwordHash && !(password && await verifyUserPassword(password, account.passwordHash))) {
    throw httpError(400, 'Mot de passe incorrect.', 'VALIDATION_ERROR', { field: 'password' })
  }
  if (!account?.passwordHash) {
    const session = await getRedisSession(user.sessionId)
    if (!session?.createdAt || Date.now() - session.createdAt > RECENT_LOGIN_MS) {
      throw httpError(403, 'Pour confirmer la suppression, reconnectez-vous avec Google puis recommencez (connexion de moins de 15 minutes).', 'FORBIDDEN', { reason: 'recent_login_required' })
    }
  }

  await deleteUserAccount(user.id)
  clearSessionCookie(event)
  return { success: true, message: 'Votre compte a été supprimé. Un email de confirmation vous a été envoyé.' }
})
