import { z } from 'zod'
import { and, count, desc, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { notifications } from '~~/server/db/schema'
import { requireUser } from '~~/server/utils/auth'
import { validateQuery } from '~~/server/utils/http'

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  unread: z.enum(['true', 'false']).optional(),
})

/** Notifications du membre connecté, les plus récentes d'abord, avec le nombre de non lues (badge de la cloche). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { page, limit, unread } = validateQuery(event, querySchema)

  const mine = eq(notifications.userId, user.id)
  const filter = unread === 'true' ? and(mine, eq(notifications.isRead, false)) : mine
  const [rows, [totalRow], [unreadRow]] = await Promise.all([
    db.select({
      id: notifications.id,
      type: notifications.type,
      payload: notifications.payload,
      isRead: notifications.isRead,
      createdAt: notifications.createdAt,
    }).from(notifications).where(filter).orderBy(desc(notifications.createdAt), desc(notifications.id))
      .limit(limit).offset((page - 1) * limit),
    db.select({ value: count() }).from(notifications).where(filter),
    db.select({ value: count() }).from(notifications).where(and(mine, eq(notifications.isRead, false))),
  ])
  const total = totalRow?.value ?? 0
  return {
    data: rows,
    meta: { total, page, perPage: limit, totalPages: Math.ceil(total / limit), unread: unreadRow?.value ?? 0 },
  }
})
