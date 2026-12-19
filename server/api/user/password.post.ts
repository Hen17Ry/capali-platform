import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { recordAudit } from '~~/server/utils/audit'
import { requireUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { httpError, passwordSchema, validateBody } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { createNotification } from '~~/server/utils/notifications'
import { assertAcceptableNewPassword, hashUserPassword, verifyUserPassword } from '~~/server/utils/password'
import { checkKeyRateLimit, checkRateLimit } from '~~/server/utils/rateLimit'
import { deleteAllUserSessions } from '~~/server/utils/session'

const bodySchema = z.object({
  currentPassword: z.string().min(1, 'Saisissez votre mot de passe actuel.').max(200),
  newPassword: passwordSchema,
  confirmPassword: z.string().max(256),
}).refine(body => body.newPassword === body.confirmPassword, {
  message: 'Les deux nouveaux mots de passe ne correspondent pas.',
  path: ['confirmPassword'],
})

/**
 * Changement du mot de passe depuis le profil. Politique documentée (docs/qa/PRODUCT_DECISIONS.md, PD-07) : le mot de
 * passe actuel est exigé, les autres sessions du membre sont fermées (la session courante reste ouverte), le membre
 * est prévenu par email et dans l'application, l'action est journalisée sans aucune donnée sensible.
 * Compte créé avec Google (sans mot de passe) : le lien « mot de passe oublié » permet d'en définir un.
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  // Limites par adresse IP et par compte : deviner le mot de passe actuel depuis une session volée reste impraticable.
  await checkRateLimit(event, 'password-change', { windowSeconds: 900, maxRequests: 10 })
  await checkKeyRateLimit('password-change', user.id, { windowSeconds: 900, maxRequests: 5 })
  const { currentPassword, newPassword } = await validateBody(event, bodySchema)

  const [row] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1)
  if (!row?.passwordHash) {
    throw httpError(409, 'Votre compte n\'a pas encore de mot de passe (connexion avec Google). Utilisez « Définir un mot de passe » pour recevoir un lien par email.', 'CONFLICT')
  }
  if (!(await verifyUserPassword(currentPassword, row.passwordHash))) {
    logger.warn('auth.password_change_wrong_current', { userId: user.id })
    throw httpError(400, 'Mot de passe actuel incorrect.', 'VALIDATION_ERROR', { issues: [{ path: 'currentPassword', message: 'Mot de passe actuel incorrect.' }] })
  }
  if (newPassword === currentPassword) {
    throw httpError(400, 'Le nouveau mot de passe doit être différent de l\'actuel.', 'VALIDATION_ERROR', { issues: [{ path: 'newPassword', message: 'Le nouveau mot de passe doit être différent de l\'actuel.' }] })
  }
  await assertAcceptableNewPassword(newPassword, { field: 'newPassword', email: user.email })

  await db.update(users)
    .set({ passwordHash: await hashUserPassword(newPassword), resetPasswordToken: null, resetPasswordExpires: null })
    .where(eq(users.id, user.id))
  const closed = await deleteAllUserSessions(user.id, user.sessionId)

  await recordAudit({ actorId: user.id, action: 'account.password_changed', targetType: 'user', targetId: user.id, metadata: { otherSessionsClosed: closed } })
  logger.info('auth.password_changed', { userId: user.id, otherSessionsClosed: closed })
  void emailService.sendSecurityAlert(user.email, 'Le mot de passe de votre compte CAP ALI vient d\'être modifié depuis votre profil. Vos autres sessions ont été déconnectées.')
  void createNotification(user.id, 'account_security', { link: '/dashboard/profile', params: { event: 'password_changed' } })

  return { success: true, message: 'Mot de passe modifié. Vos autres sessions ont été déconnectées.' }
})
