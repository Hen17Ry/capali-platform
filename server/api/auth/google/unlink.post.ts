import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { oauthAccounts, users } from '~~/server/db/schema'
import { recordAudit } from '~~/server/utils/audit'
import { requireUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { httpError } from '~~/server/utils/http'
import { createNotification } from '~~/server/utils/notifications'

/**
 * Dissociation du compte Google. Refusée si le compte n'a pas de mot de passe : le membre perdrait tout moyen de
 * connexion (il peut en définir un avec « mot de passe oublié »).
 */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const [row] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1)
  if (!row?.passwordHash) {
    throw httpError(409, 'Définissez d\'abord un mot de passe (lien « mot de passe oublié ») : sans lui, vous ne pourriez plus vous connecter.', 'CONFLICT')
  }
  const removed = await db.delete(oauthAccounts)
    .where(and(eq(oauthAccounts.userId, user.id), eq(oauthAccounts.provider, 'google')))
    .returning({ id: oauthAccounts.id })
  if (removed.length === 0) throw httpError(404, 'Aucun compte Google n\'est associé.', 'NOT_FOUND')

  await recordAudit({ actorId: user.id, action: 'account.google_unlinked', targetType: 'user', targetId: user.id })
  void emailService.sendSecurityAlert(user.email, 'Le compte Google associé à votre compte CAP ALI vient d\'être dissocié : la connexion avec Google n\'est plus possible.')
  void createNotification(user.id, 'account_security', { link: '/dashboard/profile', params: { event: 'google_unlinked' } })
  return { success: true }
})
