import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { events } from '~~/server/db/schema'
import { eventPatchSchema, normalizeEventPricing } from '~~/server/utils/content'
import { httpError, idParamSchema, validatePatchBody, validateParams } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const body = normalizeEventPricing(await validatePatchBody(event, eventPatchSchema))
  if (Object.keys(body).length === 0) throw httpError(400, 'Aucune modification fournie.')

  const [updated] = await db.update(events)
    .set({ ...body, ...(body.priceEur === null ? { priceEur: 0 } : {}) })
    .where(eq(events.id, id))
    .returning()
  if (!updated) throw httpError(404, 'Événement introuvable.', 'NOT_FOUND')
  return { data: updated }
})
