import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { galleries } from '~~/server/db/schema'
import { galleryInputSchema } from '~~/server/utils/content'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { ensureEventExists } from '~~/server/utils/galleries'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const input = await validateBody(event, galleryInputSchema)
  await ensureEventExists(input.eventId)

  const [updated] = await db.update(galleries)
    .set({ ...input, updatedAt: new Date() })
    .where(eq(galleries.id, id))
    .returning({ id: galleries.id })
  if (!updated) throw httpError(404, 'Galerie introuvable.', 'NOT_FOUND')

  return { success: true }
})
