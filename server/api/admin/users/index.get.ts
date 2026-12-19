import { and, asc, desc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { defineAdminHandler } from '~~/server/utils/auth'
import { escapeLike, validateQuery } from '~~/server/utils/http'

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  perPage: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().max(100).default(''),
  /** Situation déclarée (§4.1). */
  status: z.enum(['predeparture', 'newcomer', 'installed', 'mentor']).optional(),
  /** État du compte : actif, suspendu, email non confirmé. */
  state: z.enum(['active', 'suspended', 'unverified']).optional(),
  role: z.enum(['admin', 'member']).optional(),
  sort: z.enum(['newest', 'oldest', 'name']).default('newest'),
})

/** Liste des comptes (hors comptes supprimés) : recherche, filtres, tri et pagination côté serveur. */
export default defineAdminHandler(async (event) => {
  const { page, perPage, search, status, state, role, sort } = validateQuery(event, querySchema)

  const conditions: SQL[] = [isNull(users.deletedAt)]
  if (search) {
    const pattern = `%${escapeLike(search)}%`
    conditions.push(or(ilike(users.name, pattern), ilike(users.email, pattern))!)
  }
  if (status) conditions.push(eq(users.status, status))
  if (role) conditions.push(eq(users.isAdmin, role === 'admin'))
  if (state === 'suspended') conditions.push(isNotNull(users.suspendedAt))
  if (state === 'active') conditions.push(isNull(users.suspendedAt), isNotNull(users.emailVerifiedAt))
  if (state === 'unverified') conditions.push(isNull(users.emailVerifiedAt))
  const where = and(...conditions)

  const [{ count: total } = { count: 0 }] = await db.select({ count: sql<number>`count(*)::int` }).from(users).where(where)

  const order = sort === 'name'
    ? [asc(sql`lower(${users.name})`), desc(users.createdAt)]
    : sort === 'oldest' ? [asc(users.createdAt)] : [desc(users.createdAt)]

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
    .where(where)
    .orderBy(...order)
    .limit(perPage)
    .offset((page - 1) * perPage)

  return {
    data: rows,
    meta: { total, page, perPage, totalPages: Math.ceil(total / perPage) },
  }
})
