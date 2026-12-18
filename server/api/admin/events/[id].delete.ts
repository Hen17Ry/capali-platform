import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { eventAttendees, events } from '~~/server/db/schema'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { recordAudit } from '~~/server/utils/audit'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event, admin) => {
  const { id } = validateParams(event, idParamSchema)

  // La suppression efface les inscriptions (cascade) : on garde la trace des billets payés (comptabilité, remboursements).
  const [paid] = await db.select({ id: eventAttendees.id }).from(eventAttendees)
    .where(and(eq(eventAttendees.eventId, id), eq(eventAttendees.paymentStatus, 'paid')))
    .limit(1)
  if (paid) {
    throw httpError(409, 'Cet événement a des billets payés : il ne peut pas être supprimé. Modifiez-le ou contactez les participants.', 'CONFLICT')
  }

  const [deleted] = await db.delete(events).where(eq(events.id, id)).returning({ id: events.id, title: events.title })
  if (!deleted) throw httpError(404, 'Événement introuvable.', 'NOT_FOUND')
  await recordAudit({ actorId: admin.id, action: 'admin.event_deleted', targetType: 'event', targetId: id, metadata: { title: deleted.title } })

  return { data: null, message: 'Événement supprimé.' }
})
