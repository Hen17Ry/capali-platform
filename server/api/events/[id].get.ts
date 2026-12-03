import { eq, getTableColumns } from 'drizzle-orm'
import { db } from '~~/server/db'
import { events } from '~~/server/db/schema'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'

const { createdBy: _createdBy, ...publicColumns } = getTableColumns(events)

export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const [eventData] = await db.select(publicColumns).from(events).where(eq(events.id, id)).limit(1)
  if (!eventData) throw httpError(404, 'Événement introuvable.', 'NOT_FOUND')
  return { data: eventData }
})
