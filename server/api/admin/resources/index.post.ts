import { db } from '~~/server/db'
import { resources } from '~~/server/db/schema'
import { announceNewResource } from '~~/server/utils/alerts'
import { resourceInputSchema } from '~~/server/utils/content'
import { httpError, validateBody } from '~~/server/utils/http'
import { sanitizeResourceContent } from '~~/server/utils/sanitize'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const body = await validateBody(event, resourceInputSchema)

  const [created] = await db.insert(resources).values({
    ...body,
    content: sanitizeResourceContent(body.content),
    authorId: (event.context.adminUser as { id: string }).id,
    publishedAt: body.isDraft ? null : new Date(),
  }).returning()
  if (!created) throw httpError(500, 'Impossible de créer la ressource.')

  if (!created.isDraft) announceNewResource(created)
  return { data: created }
})
