import { eq } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'
import { httpError } from './http'
import { logger } from './logger'
import { disconnectUser } from './realtime'
import { deleteAllUserSessions } from './session'

/**
 * Suspension réversible d'un compte par un administrateur : le membre est déconnecté partout
 * et ne peut plus se reconnecter tant que la suspension n'est pas levée.
 */
export async function setUserSuspended(targetId: string, suspended: boolean, adminId: string) {
  if (targetId === adminId) throw httpError(400, 'Vous ne pouvez pas suspendre votre propre compte.')
  const [updated] = await db.update(users)
    .set({ suspendedAt: suspended ? new Date() : null })
    .where(eq(users.id, targetId))
    .returning({ id: users.id, name: users.name, email: users.email })
  if (!updated) throw httpError(404, 'Utilisateur introuvable.', 'NOT_FOUND')
  if (suspended) {
    await deleteAllUserSessions(targetId)
    await disconnectUser(targetId)
  }
  logger.info(suspended ? 'admin.user_suspended' : 'admin.user_unsuspended', { adminId, userId: targetId })
  return updated
}
