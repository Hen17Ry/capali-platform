import { eq, getTableColumns } from 'drizzle-orm'
import { db } from '~~/server/db'
import { events } from '~~/server/db/schema'
import { registrationStatus, reservedSeatsByEvent } from '~~/server/utils/eventRegistration'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'

const { createdBy: _createdBy, ...publicColumns } = getTableColumns(events)

export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const [eventData] = await db.select(publicColumns).from(events).where(eq(events.id, id)).limit(1)
  if (!eventData) throw httpError(404, 'Événement introuvable.', 'NOT_FOUND')
  const reserved = eventData.isLimited && eventData.maxAttendees ? await reservedSeatsByEvent([eventData.id]) : new Map<string, number>()
  return { data: { ...eventData, registration: registrationStatus(eventData, reserved.get(eventData.id) ?? 0) } }
})
