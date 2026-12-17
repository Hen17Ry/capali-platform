import { db } from '~~/server/db'
import { events } from '~~/server/db/schema'
import { announceNewEvent } from '~~/server/utils/alerts'
import { eventInputSchema, normalizeEventPricing } from '~~/server/utils/content'
import { httpError, validateBody } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const body = normalizeEventPricing(await validateBody(event, eventInputSchema))

  const [created] = await db.insert(events).values({
    ...body,
    priceEur: body.priceEur ?? 0,
    createdBy: (event.context.adminUser as { id: string }).id,
  }).returning()
  if (!created) throw httpError(500, 'Impossible de créer l\'événement.')

  // Alerte envoyée après l'enregistrement, en tâche de fond.
  if (created.eventDate > new Date()) announceNewEvent(created)
  return { data: created }
})
