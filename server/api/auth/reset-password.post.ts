import { z } from 'zod'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { emailService } from '~~/server/utils/email'
import { logger } from '~~/server/utils/logger'
import { clearLoginThrottle } from '~~/server/utils/loginThrottle'
import { httpError, passwordSchema, validateBody } from '~~/server/utils/http'
import { assertAcceptableNewPassword, hashUserPassword } from '~~/server/utils/password'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { deleteAllUserSessions } from '~~/server/utils/session'
import { hashToken } from '~~/server/utils/tokens'

const resetSchema = z.object({
  token: z.string().min(20).max(200),
  newPassword: passwordSchema,
})

export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'reset-password', { windowSeconds: 600, maxRequests: 10 })
  const { token, newPassword } = await validateBody(event, resetSchema)
  const tokenHash = hashToken(token)

  // Le compte visé (s'il existe) sert au contrôle « le mot de passe ne contient pas votre adresse ».
  const [owner] = await db.select({ email: users.email }).from(users)
    .where(and(eq(users.resetPasswordToken, tokenHash), gt(users.resetPasswordExpires, new Date()), isNull(users.deletedAt)))
    .limit(1)
  if (!owner) throw httpError(400, 'Ce lien de réinitialisation est invalide ou a expiré. Faites une nouvelle demande.')
  await assertAcceptableNewPassword(newPassword, { field: 'newPassword', email: owner.email })

  const passwordHash = await hashUserPassword(newPassword)
  // Mise à jour conditionnelle : le jeton n'est utilisable qu'une fois, même en cas de requêtes simultanées.
  const [user] = await db.update(users)
    .set({ passwordHash, resetPasswordToken: null, resetPasswordExpires: null })
    .where(and(
      eq(users.resetPasswordToken, tokenHash),
      gt(users.resetPasswordExpires, new Date()),
      isNull(users.deletedAt),
    ))
    .returning({ id: users.id, email: users.email })

  if (!user) throw httpError(400, 'Ce lien de réinitialisation est invalide ou a expiré. Faites une nouvelle demande.')

  // Toutes les sessions ouvertes (y compris celle d'un éventuel attaquant) sont fermées.
  await deleteAllUserSessions(user.id)
  await clearLoginThrottle(user.email)
  logger.info('auth.password_reset_completed', { userId: user.id })
  void emailService.sendSecurityAlert(user.email, 'Le mot de passe de votre compte vient d\'être modifié et toutes vos sessions ont été déconnectées.')

  return { success: true, message: 'Mot de passe réinitialisé. Vous pouvez vous connecter.' }
})
