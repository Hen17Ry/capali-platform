import { and, eq, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { resources, users } from '~~/server/db/schema'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { sanitizeResourceContent } from '~~/server/utils/sanitize'
import { isNewView } from '~~/server/utils/views'

/** Ressource publiée. Le HTML est assaini à la lecture aussi (contenus créés avant l'assainissement à l'écriture). */
export default defineEventHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)

  const [resource] = await db
    .select({
      id: resources.id,
      title: resources.title,
      excerpt: resources.excerpt,
      content: resources.content,
      coverImage: resources.coverImage,
      type: resources.type,
      theme: resources.theme,
      targetCountry: resources.targetCountry,
      targetLevel: resources.targetLevel,
      videoId: resources.videoId,
      sourceUrl: resources.sourceUrl,
      sourcePlatform: resources.sourcePlatform,
      publishedAt: resources.publishedAt,
      createdAt: resources.createdAt,
      authorName: users.name,
      authorAvatar: users.avatarUrl,
    })
    .from(resources)
    .leftJoin(users, eq(resources.authorId, users.id))
    .where(and(eq(resources.id, id), eq(resources.isDraft, false)))
    .limit(1)

  if (!resource) throw httpError(404, 'Ressource introuvable.', 'NOT_FOUND')
  // « Ressources les plus consultées » du tableau de bord (§4.5) : une vue par visiteur et par jour.
  if (await isNewView(event, 'resource', id)) {
    await db.update(resources).set({ viewCount: sql`${resources.viewCount} + 1` }).where(eq(resources.id, id))
  }
  return { data: { ...resource, content: sanitizeResourceContent(resource.content) } }
})
