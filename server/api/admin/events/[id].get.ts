import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { events } from '~~/server/db/schema'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const [eventRecord] = await db.select().from(events).where(eq(events.id, id))
  if (!eventRecord) throw httpError(404, 'Événement introuvable.', 'NOT_FOUND')
  return { data: eventRecord }
})
