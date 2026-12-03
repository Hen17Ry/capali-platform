import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { resources } from '~~/server/db/schema'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'

export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const [deleted] = await db.delete(resources).where(eq(resources.id, id)).returning({ id: resources.id })
  if (!deleted) throw httpError(404, 'Ressource introuvable.', 'NOT_FOUND')
  return { data: null, message: 'Ressource supprimée.' }
})
