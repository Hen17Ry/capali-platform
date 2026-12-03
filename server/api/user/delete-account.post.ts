import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { deleteUserAccount } from '~~/server/utils/account'
import { requireUser } from '~~/server/utils/auth'
import { httpError, validateBody } from '~~/server/utils/http'
import { verifyUserPassword } from '~~/server/utils/password'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { clearSessionCookie } from '~~/server/utils/session'

/** Double confirmation : le mot « SUPPRIMER » saisi en toutes lettres, et le mot de passe du compte. */
const bodySchema = z.object({
  password: z.string().max(200).optional(),
  confirmation: z.string().trim().refine(value => value.toUpperCase() === 'SUPPRIMER', 'Saisissez SUPPRIMER pour confirmer.'),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await checkRateLimit(event, 'delete-account', { windowSeconds: 900, maxRequests: 5, key: user.id })
  const { password } = await validateBody(event, bodySchema)

  const [account] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1)
  if (account?.passwordHash && !(password && await verifyUserPassword(password, account.passwordHash))) {
    throw httpError(400, 'Mot de passe incorrect.', 'VALIDATION_ERROR', { field: 'password' })
  }

  await deleteUserAccount(user.id)
  clearSessionCookie(event)
  return { success: true, message: 'Votre compte a été supprimé. Un email de confirmation vous a été envoyé.' }
})
