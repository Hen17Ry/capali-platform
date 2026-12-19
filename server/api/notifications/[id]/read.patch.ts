import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { notifications } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'

/** Marque une notification du membre comme lue (cahier des charges §7.2 : PATCH /notifications/:id/read). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, idParamSchema)
  const [updated] = await db.update(notifications).set({ isRead: true })
    .where(and(eq(notifications.id, id), eq(notifications.userId, user.id)))
    .returning({ id: notifications.id })
  if (!updated) throw httpError(404, 'Notification introuvable.', 'NOT_FOUND')
  return { success: true }
})
