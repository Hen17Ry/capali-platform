import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { notifications } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'

/** Marque toutes les notifications du membre comme lues. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const updated = await db.update(notifications).set({ isRead: true })
    .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false)))
    .returning({ id: notifications.id })
  return { success: true, updated: updated.length }
})
