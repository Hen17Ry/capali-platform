import { and, asc, desc, eq, ilike, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~~/server/db'
import { resources, resourceThemeEnum } from '~~/server/db/schema'
import { defineAdminHandler } from '~~/server/utils/auth'
import { escapeLike, validateQuery } from '~~/server/utils/http'

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
  perPage: z.coerce.number().int().min(1).max(50).catch(20).default(20),
  search: z.string().trim().max(100).default(''),
  status: z.enum(['draft', 'published']).optional(),
  theme: z.enum(resourceThemeEnum.enumValues).optional(),
  sort: z.enum(['newest', 'oldest', 'title']).default('newest'),
})

/** Ressources du back-office (brouillons compris) : recherche dans le titre, filtres, tri et pagination. */
export default defineAdminHandler(async (event) => {
  const { page, perPage, search, status, theme, sort } = validateQuery(event, querySchema)

  const conditions: SQL[] = []
  if (search) conditions.push(ilike(resources.title, `%${escapeLike(search)}%`))
  if (status) conditions.push(eq(resources.isDraft, status === 'draft'))
  if (theme) conditions.push(eq(resources.theme, theme))
  const where = conditions.length ? and(...conditions) : undefined

  const [{ count: total } = { count: 0 }] = await db.select({ count: sql<number>`count(*)::int` }).from(resources).where(where)
  const order = sort === 'title' ? [asc(sql`lower(${resources.title})`)] : sort === 'oldest' ? [asc(resources.createdAt)] : [desc(resources.createdAt)]

  const rows = await db
    .select()
    .from(resources)
    .where(where)
    .orderBy(...order)
    .limit(perPage)
    .offset((page - 1) * perPage)

  return {
    data: rows,
    meta: { total, page, perPage, totalPages: Math.ceil(total / perPage) },
  }
})
