import { db } from '~~/server/db'
import { galleries, events } from '~~/server/db/schema'
import { eq } from 'drizzle-orm'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'

export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)

  const [gallery] = await db
    .select({
      id: galleries.id,
      description: galleries.description,
      images: galleries.images,
      createdAt: galleries.createdAt,
      eventTitle: events.title,
    })
    .from(galleries)
    .leftJoin(events, eq(galleries.eventId, events.id))
    .where(eq(galleries.id, id))

  if (!gallery) throw httpError(404, 'Galerie introuvable.', 'NOT_FOUND')

  return { data: gallery }
})
