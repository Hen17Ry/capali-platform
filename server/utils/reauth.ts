import { eq } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'
import { httpError } from './http'
import { verifyUserPassword } from './password'
import { getRedisSession } from './session'

/** Compte sans mot de passe (créé avec Google) : la session doit avoir été ouverte il y a moins de 15 minutes. */
export const RECENT_LOGIN_MS = 15 * 60 * 1000

/**
 * Vérifie l'identité de la personne connectée avant une action irréversible : son mot de passe, ou, pour un compte
 * Google sans mot de passe, une connexion de moins de 15 minutes. Utilisée par la suppression de son propre compte et
 * par la suppression d'un compte par un administrateur (PD-13). Renvoie la méthode employée (pour le journal d'audit).
 */
export async function assertIdentityConfirmed(
  user: { id: string, sessionId: string },
  password: string | undefined,
  recentLoginMessage = 'Pour confirmer, reconnectez-vous avec Google puis recommencez (connexion de moins de 15 minutes).'
): Promise<'password' | 'recent_login'> {
  const [account] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, user.id)).limit(1)
  if (account?.passwordHash) {
    if (!(password && await verifyUserPassword(password, account.passwordHash))) {
      throw httpError(400, 'Mot de passe incorrect.', 'VALIDATION_ERROR', { field: 'password' })
    }
    return 'password'
  }
  const session = await getRedisSession(user.sessionId)
  if (!session?.createdAt || Date.now() - session.createdAt > RECENT_LOGIN_MS) {
    throw httpError(403, recentLoginMessage, 'FORBIDDEN', { reason: 'recent_login_required' })
  }
  return 'recent_login'
}
