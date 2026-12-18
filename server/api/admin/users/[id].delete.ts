import { z } from 'zod'
import { deleteUserAccount } from '~~/server/utils/account'
import { recordAudit } from '~~/server/utils/audit'
import { defineAdminHandler } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'

const bodySchema = z.object({
  confirmation: z.string().trim().refine(value => ['SUPPRIMER', 'DELETE'].includes(value.toUpperCase()), 'Saisissez SUPPRIMER pour confirmer.'),
})

/**
 * Suppression d'un compte par l'équipe (cahier des charges §4.5 : « suspendre ou supprimer »), avec la même
 * anonymisation que la suppression demandée par le membre (server/utils/account.ts). Irréversible : confirmation
 * saisie en toutes lettres ; la suspension reste l'outil réversible.
 */
export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  await validateBody(event, bodySchema)
  const adminId = (event.context.adminUser as { id: string }).id
  if (id === adminId) throw httpError(400, 'Supprimez votre propre compte depuis votre profil.')

  await deleteUserAccount(id)
  logger.warn('admin.user_deleted', { adminId, userId: id })
  await recordAudit({ actorId: adminId, action: 'admin.user_deleted', targetType: 'user', targetId: id })
  return { success: true, message: 'Compte supprimé et données personnelles anonymisées.' }
})
