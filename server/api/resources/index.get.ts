import { z } from 'zod'
import { and, eq, ilike, or, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { resourceCountryEnum, resourceLevelEnum, resourceThemeEnum, resourceTypeEnum, resources } from '~~/server/db/schema'
import { escapeLike, validateQuery } from '~~/server/utils/http'

const querySchema = z.object({
  q: z.string().trim().max(100).optional(),
  theme: z.enum(resourceThemeEnum.enumValues).optional().catch(undefined),
  type: z.enum(resourceTypeEnum.enumValues).optional().catch(undefined),
  level: z.enum(resourceLevelEnum.enumValues).optional().catch(undefined),
  country: z.enum(resourceCountryEnum.enumValues).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(20),
})

/** Ressources publiées : recherche plein texte, filtres combinables, pagination. */
export default defineEventHandler(async (event) => {
  const { q, theme, type, level, country, page, perPage } = validateQuery(event, querySchema)

  const conditions = [eq(resources.isDraft, false)]
  if (theme) conditions.push(eq(resources.theme, theme))
  if (type) conditions.push(eq(resources.type, type))
  if (level) conditions.push(eq(resources.targetLevel, level))
  if (country) conditions.push(eq(resources.targetCountry, country))
  if (q) {
    const pattern = `%${escapeLike(q)}%`
    conditions.push(or(ilike(resources.title, pattern), ilike(resources.content, pattern), ilike(resources.excerpt, pattern))!)
  }
  const where = and(...conditions)

  const [[countRow], rows] = await Promise.all([
    db.select({ count: sql<number>`count(*)::int` }).from(resources).where(where),
    db.select({
      id: resources.id,
      title: resources.title,
      excerpt: resources.excerpt,
      coverImage: resources.coverImage,
      type: resources.type,
      theme: resources.theme,
      targetCountry: resources.targetCountry,
      targetLevel: resources.targetLevel,
      sourceUrl: resources.sourceUrl,
      sourcePlatform: resources.sourcePlatform,
      publishedAt: resources.publishedAt,
    })
      .from(resources)
      .where(where)
      .orderBy(sql`${resources.publishedAt} desc nulls last`)
      .limit(perPage)
      .offset((page - 1) * perPage),
  ])

  const total = countRow?.count ?? 0
  return { data: rows, meta: { total, page, perPage, totalPages: Math.ceil(total / perPage) } }
})
