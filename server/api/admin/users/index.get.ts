import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { z } from 'zod'
import { sql, isNull, ilike, or } from 'drizzle-orm'
import { escapeLike, validateQuery } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const { page, perPage, search } = validateQuery(event, z.object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    perPage: z.coerce.number().int().min(1).max(50).default(20),
    search: z.string().trim().max(100).default(''),
  }))
  const offset = (page - 1) * perPage

  const conditions = [isNull(users.deletedAt)]

  if (search.trim()) {
    conditions.push(
      or(
        ilike(users.name, `%${escapeLike(search)}%`),
        ilike(users.email, `%${escapeLike(search)}%`),
      )!
    )
  }

  const whereClause = conditions.length > 1
    ? sql`${conditions.reduce((acc, c, i) => i === 0 ? c : sql`${acc} AND ${c}`)}`
    : conditions[0]

  const countResult = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(whereClause)
  const total = countResult[0]?.count ?? 0

  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      status: users.status,
      isAdmin: users.isAdmin,
      avatarUrl: users.avatarUrl,
      suspendedAt: users.suspendedAt,
      emailVerifiedAt: users.emailVerifiedAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(whereClause)
    .orderBy(sql`${users.createdAt} DESC`)
    .limit(perPage)
    .offset(offset)

  return {
    data: rows,
    meta: { total, page, perPage, totalPages: Math.ceil(total / perPage) },
  }
})
