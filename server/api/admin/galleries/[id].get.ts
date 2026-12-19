import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { galleries } from '~~/server/db/schema'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const [gallery] = await db.select().from(galleries).where(eq(galleries.id, id))
  if (!gallery) throw httpError(404, 'Galerie introuvable.', 'NOT_FOUND')
  return { data: gallery }
})
