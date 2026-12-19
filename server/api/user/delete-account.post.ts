import { z } from 'zod'
import { deleteUserAccount } from '~~/server/utils/account'
import { requireUser } from '~~/server/utils/auth'
import { validateBody } from '~~/server/utils/http'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { assertIdentityConfirmed } from '~~/server/utils/reauth'
import { clearSessionCookie } from '~~/server/utils/session'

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

  await assertIdentityConfirmed(user, password, 'Pour confirmer la suppression, reconnectez-vous avec Google puis recommencez (connexion de moins de 15 minutes).')

  await deleteUserAccount(user.id)
  clearSessionCookie(event)
  return { success: true, message: 'Votre compte a été supprimé. Un email de confirmation vous a été envoyé.' }
})
