import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { setUserSuspended } from '~~/server/utils/adminUsers'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { recordAudit } from '~~/server/utils/audit'
import { logger } from '~~/server/utils/logger'
import { deleteAllUserSessions } from '~~/server/utils/session'
import { defineAdminHandler } from '~~/server/utils/auth'

const bodySchema = z.object({
  action: z.enum(['suspend', 'unsuspend']).optional(),
  isAdmin: z.boolean().optional(),
  status: z.enum(['predeparture', 'newcomer', 'installed', 'mentor']).optional(),
}).refine(body => body.action !== undefined || body.isAdmin !== undefined || body.status !== undefined, 'Aucune modification fournie.')

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const body = await validateBody(event, bodySchema)
  const adminId = (event.context.adminUser as { id: string }).id

  if (body.action) {
    const updated = await setUserSuspended(id, body.action === 'suspend', adminId)
    if (body.isAdmin === undefined && body.status === undefined) return { data: updated }
  }

  if (body.isAdmin === false && id === adminId) {
    throw httpError(400, 'Vous ne pouvez pas retirer vos propres droits d\'administrateur.')
  }

  const updates: Partial<typeof users.$inferInsert> = {}
  if (body.isAdmin !== undefined) updates.isAdmin = body.isAdmin
  if (body.status !== undefined) updates.status = body.status

  const [updated] = await db.update(users).set(updates).where(eq(users.id, id))
    .returning({ id: users.id, name: users.name, email: users.email })
  if (!updated) throw httpError(404, 'Utilisateur introuvable.', 'NOT_FOUND')

  // Changement de droits : les sessions ouvertes sont fermées pour repartir sur le nouveau rôle.
  if (body.isAdmin !== undefined) await deleteAllUserSessions(id)
  logger.info('admin.user_updated', { adminId, userId: id, fields: Object.keys(updates) })
  await recordAudit({ actorId: adminId, action: 'admin.user_updated', targetType: 'user', targetId: id, metadata: { isAdmin: body.isAdmin, status: body.status } })
  return { data: updated }
})
