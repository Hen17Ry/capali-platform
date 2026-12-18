import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { deleteUserAccount } from '~~/server/utils/account'
import { recordAudit } from '~~/server/utils/audit'
import { defineAdminHandler } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { checkKeyRateLimit } from '~~/server/utils/rateLimit'
import { assertIdentityConfirmed } from '~~/server/utils/reauth'

/** Suppressions par administrateur et par heure : au-delà, il s'agit d'une erreur de manipulation ou d'un abus. */
const ADMIN_DELETIONS_PER_HOUR = 10

const bodySchema = z.object({
  confirmation: z.string().trim().refine(value => ['SUPPRIMER', 'DELETE'].includes(value.toUpperCase()), 'Saisissez SUPPRIMER pour confirmer.'),
  password: z.string().max(200).optional(),
  reason: z.string().trim().min(10, 'Indiquez le motif de la suppression (10 caractères au moins).').max(500),
})

/**
 * Suppression d'un compte par l'équipe (cahier des charges §4.5 : « suspendre ou supprimer »), avec la même
 * anonymisation que la suppression demandée par le membre (server/utils/account.ts). Irréversible (PD-13), donc :
 * - jamais son propre compte (il se supprime depuis le profil) ni un compte administrateur (retirer d'abord le rôle,
 *   ce qui protège aussi le dernier administrateur) ;
 * - mot de passe de l'administrateur (ou connexion Google récente) en plus du mot « SUPPRIMER » saisi ;
 * - motif obligatoire, consigné au journal d'audit avec la méthode de vérification ; tentatives refusées consignées ;
 * - 10 suppressions par heure et par administrateur au plus.
 * La suspension reste l'outil réversible.
 */
export default defineAdminHandler(async (event, admin) => {
  const { id } = validateParams(event, idParamSchema)
  await checkKeyRateLimit('admin-user-delete', admin.id, { windowSeconds: 3600, maxRequests: ADMIN_DELETIONS_PER_HOUR })
  const { password, reason } = await validateBody(event, bodySchema)
  if (id === admin.id) throw httpError(400, 'Supprimez votre propre compte depuis votre profil.')

  const [target] = await db.select({ isAdmin: users.isAdmin, deletedAt: users.deletedAt }).from(users).where(eq(users.id, id)).limit(1)
  if (!target || target.deletedAt) throw httpError(404, 'Compte introuvable.', 'NOT_FOUND')
  if (target.isAdmin) {
    throw httpError(409, 'Ce compte est administrateur : retirez-lui d\'abord ce rôle. Un compte administrateur ne peut pas être supprimé directement.', 'CONFLICT', { reason: 'target_is_admin' })
  }

  let method: 'password' | 'recent_login'
  try {
    method = await assertIdentityConfirmed(admin, password)
  }
  catch (error) {
    logger.warn('admin.user_delete_identity_refused', { adminId: admin.id, userId: id })
    await recordAudit({ actorId: admin.id, action: 'admin.user_delete_refused', targetType: 'user', targetId: id, metadata: { cause: 'identity_not_confirmed' } })
    throw error
  }

  await deleteUserAccount(id)
  logger.warn('admin.user_deleted', { adminId: admin.id, userId: id })
  await recordAudit({ actorId: admin.id, action: 'admin.user_deleted', targetType: 'user', targetId: id, metadata: { reason, verifiedBy: method } })
  return { success: true, message: 'Compte supprimé et données personnelles anonymisées.' }
})
