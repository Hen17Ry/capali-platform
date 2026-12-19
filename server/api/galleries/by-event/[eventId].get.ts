import { db } from '~~/server/db'
import { galleries } from '~~/server/db/schema'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { uuidSchema, validateParams } from '~~/server/utils/http'

export default defineEventHandler(async (event) => {
  const { eventId } = validateParams(event, z.object({ eventId: uuidSchema }))

  const [galleryData] = await db.select().from(galleries).where(eq(galleries.eventId, eventId))

  if (!galleryData) {
    return { data: null } // Ne pas lever d'erreur 404, renvoyer simplement null si aucune galerie n'existe
  }

  return { data: galleryData }
})
