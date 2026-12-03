import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorshipRequests } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'

/** Le mentoré retire une demande encore en attente (pour en adresser une à un autre mentor, par exemple). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, idParamSchema)

  const [cancelled] = await db.update(mentorshipRequests)
    .set({ status: 'cancelled', updatedAt: new Date() })
    .where(and(eq(mentorshipRequests.id, id), eq(mentorshipRequests.menteeId, user.id), eq(mentorshipRequests.status, 'pending')))
    .returning({ id: mentorshipRequests.id })
  if (!cancelled) throw httpError(404, 'Aucune demande en attente à annuler.', 'NOT_FOUND')

  return { success: true, message: 'Demande annulée.' }
})
