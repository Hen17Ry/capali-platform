import { db } from '~~/server/db'
import { galleries } from '~~/server/db/schema'
import { galleryInputSchema } from '~~/server/utils/content'
import { validateBody } from '~~/server/utils/http'
import { ensureEventExists } from '~~/server/utils/galleries'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const input = await validateBody(event, galleryInputSchema)
  await ensureEventExists(input.eventId)

  const [gallery] = await db.insert(galleries).values(input).returning()
  return { success: true, data: gallery }
})
