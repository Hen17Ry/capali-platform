import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~~/server/db'
import { resources } from '~~/server/db/schema'
import { validateQuery } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
  perPage: z.coerce.number().int().min(1).max(50).catch(20).default(20),
})

export default defineAdminHandler(async (event) => {
  const { page, perPage } = validateQuery(event, querySchema)
  const offset = (page - 1) * perPage

  const countResult = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(resources)
  const total = countResult[0]?.count ?? 0

  const rows = await db
    .select()
    .from(resources)
    .orderBy(sql`${resources.createdAt} DESC`)
    .limit(perPage)
    .offset(offset)

  return {
    data: rows,
    meta: { total, page, perPage, totalPages: Math.ceil(total / perPage) },
  }
})
