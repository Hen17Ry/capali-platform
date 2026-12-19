import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { resources } from '~~/server/db/schema'
import { announceNewResource } from '~~/server/utils/alerts'
import { resourceInputSchema } from '~~/server/utils/content'
import { httpError, idParamSchema, validatePatchBody, validateParams } from '~~/server/utils/http'
import { sanitizeResourceContent } from '~~/server/utils/sanitize'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const body = await validatePatchBody(event, resourceInputSchema.partial())

  const [current] = await db.select({ isDraft: resources.isDraft, publishedAt: resources.publishedAt }).from(resources).where(eq(resources.id, id)).limit(1)
  if (!current) throw httpError(404, 'Ressource introuvable.', 'NOT_FOUND')

  // Première publication : date de publication et alerte aux membres (une seule fois).
  const firstPublication = body.isDraft === false && current.isDraft && !current.publishedAt
  const [updated] = await db.update(resources).set({
    ...body,
    ...(body.content !== undefined ? { content: sanitizeResourceContent(body.content) } : {}),
    ...(body.isDraft === false && current.isDraft ? { publishedAt: current.publishedAt ?? new Date() } : {}),
    updatedAt: new Date(),
  }).where(eq(resources.id, id)).returning()
  if (!updated) throw httpError(404, 'Ressource introuvable.', 'NOT_FOUND')

  if (firstPublication) announceNewResource(updated)
  return { data: updated }
})
