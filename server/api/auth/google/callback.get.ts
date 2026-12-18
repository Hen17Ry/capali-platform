import { and, eq, isNull } from 'drizzle-orm'
import { getQuery, sendRedirect, type H3Event } from 'h3'
import { db } from '~~/server/db'
import { oauthAccounts, users } from '~~/server/db/schema'
import { recordAudit } from '~~/server/utils/audit'
import { getAuthUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { consumeGoogleFlow, exchangeGoogleCode, GoogleAuthError, type StoredFlow, storePendingSignup } from '~~/server/utils/googleAuth'
import { localizedPath } from '~~/server/utils/locale'
import { isUniqueViolation } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { createNotification } from '~~/server/utils/notifications'
import { openUserSession } from '~~/server/utils/session'

/**
 * Retour de Google après consentement (ou refus). Toujours une redirection vers une page de l'application, avec un code
 * de résultat lisible par l'interface (`?oauth=` sur la page de connexion, `?google=` sur le profil). Aucune donnée
 * d'identité ni aucun jeton n'apparaît dans l'URL de redirection.
 */
type Outcome = 'linked' | 'cancelled' | 'error' | 'state' | 'unverified_email' | 'account_exists' | 'suspended' | 'already_linked' | 'session'

function finish(event: H3Event, flow: Pick<StoredFlow, 'mode'> | null, outcome: Outcome) {
  const target = flow?.mode === 'link' ? `/dashboard/profile?google=${outcome}` : `/auth/login?oauth=${outcome}`
  return sendRedirect(event, localizedPath(event, target), 302)
}

export default defineEventHandler(async (event) => {
  const query = getQuery(event)

  let flow: StoredFlow
  try {
    flow = await consumeGoogleFlow(event, query.state)
  }
  catch (error) {
    logger.warn('auth.google_state_rejected', { reason: error instanceof GoogleAuthError ? error.message : 'invalid' })
    return finish(event, null, 'state')
  }

  // Refus du consentement (error=access_denied) ou autre erreur renvoyée par Google.
  if (query.error) {
    logger.info('auth.google_denied', { error: String(query.error).slice(0, 40) })
    return finish(event, flow, query.error === 'access_denied' ? 'cancelled' : 'error')
  }

  let identity
  try {
    identity = await exchangeGoogleCode(query.code, flow)
  }
  catch (error) {
    logger.warn('auth.google_exchange_failed', { reason: error instanceof GoogleAuthError ? error.reason : 'unknown' })
    return finish(event, flow, 'error')
  }
  if (!identity.emailVerified) return finish(event, flow, 'unverified_email')

  const [linked] = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
      isAdmin: users.isAdmin,
      avatarUrl: users.avatarUrl,
      suspendedAt: users.suspendedAt,
      deletedAt: users.deletedAt,
    })
    .from(oauthAccounts)
    .innerJoin(users, eq(users.id, oauthAccounts.userId))
    .where(and(eq(oauthAccounts.provider, 'google'), eq(oauthAccounts.providerAccountId, identity.sub)))
    .limit(1)

  // ── Association depuis le profil ──
  if (flow.mode === 'link') {
    const current = await getAuthUser(event)
    // La session doit être celle qui a lancé l'association (session expirée ou autre compte entre-temps : refus).
    if (!current || current.id !== flow.userId) return finish(event, flow, 'session')
    if (linked) return finish(event, flow, linked.userId === current.id ? 'linked' : 'already_linked')
    try {
      await db.insert(oauthAccounts).values({ userId: current.id, provider: 'google', providerAccountId: identity.sub, email: identity.email })
    }
    catch (error) {
      if (isUniqueViolation(error)) return finish(event, flow, 'already_linked')
      throw error
    }
    await recordAudit({ actorId: current.id, action: 'account.google_linked', targetType: 'user', targetId: current.id })
    void emailService.sendSecurityAlert(current.email, `Un compte Google (${identity.email}) vient d'être associé à votre compte CAP ALI : vous pouvez désormais vous connecter avec Google.`)
    void createNotification(current.id, 'account_security', { link: '/dashboard/profile', params: { event: 'google_linked' } })
    logger.info('auth.google_linked', { userId: current.id })
    return finish(event, flow, 'linked')
  }

  // ── Connexion ──
  if (linked) {
    if (linked.deletedAt) return finish(event, flow, 'error')
    if (linked.suspendedAt) {
      logger.warn('auth.login_suspended_account', { userId: linked.userId, method: 'google' })
      return finish(event, flow, 'suspended')
    }
    await openUserSession(event, {
      userId: linked.userId,
      email: linked.email,
      name: linked.name,
      status: linked.status,
      isAdmin: linked.isAdmin,
      avatarUrl: linked.avatarUrl,
    }, { remember: flow.remember })
    logger.info('auth.login', { userId: linked.userId, method: 'google' })
    return sendRedirect(event, localizedPath(event, flow.next), 302)
  }

  // Compte CAP ALI existant avec la même adresse, non associé : pas d'association automatique sur la seule base de
  // l'adresse. Le membre se connecte avec son mot de passe puis associe Google depuis son profil.
  const [existing] = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.email, identity.email), isNull(users.deletedAt))).limit(1)
  if (existing) return finish(event, flow, 'account_exists')

  // Première connexion : choix du statut et acceptation des CGU avant la création du compte.
  await storePendingSignup(event, identity, flow)
  return sendRedirect(event, localizedPath(event, '/auth/google-signup'), 302)
})
