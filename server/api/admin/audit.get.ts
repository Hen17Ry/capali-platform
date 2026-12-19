import { z } from 'zod'
import { and, count, desc, eq, gte, like, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '~~/server/db'
import { auditLogs, users } from '~~/server/db/schema'
import { defineAdminHandler } from '~~/server/utils/auth'
import { escapeLike, validateQuery } from '~~/server/utils/http'

const querySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Préfixe d'action : `forum.`, `moderation.`, `admin.`, `account.`… */
  action: z.string().trim().regex(/^[a-z_.]{1,40}$/).optional(),
  targetType: z.string().trim().regex(/^[a-z_]{1,40}$/).optional(),
  targetId: z.string().trim().max(64).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
})

/** Journal d'audit (back-office) : qui a fait quoi, sur quel élément et quand. Conservation 365 jours. */
export default defineAdminHandler(async (event) => {
  const { page, limit, action, targetType, targetId, days } = validateQuery(event, querySchema)
  const actor = alias(users, 'actor')

  const conditions: SQL[] = []
  if (action) conditions.push(like(auditLogs.action, `${escapeLike(action)}%`))
  if (targetType) conditions.push(eq(auditLogs.targetType, targetType))
  if (targetId) conditions.push(eq(auditLogs.targetId, targetId))
  if (days) conditions.push(gte(auditLogs.createdAt, new Date(Date.now() - days * 86_400_000)))
  const where = conditions.length ? and(...conditions) : undefined

  const [rows, [total]] = await Promise.all([
    db.select({
      id: auditLogs.id,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      metadata: auditLogs.metadata,
      createdAt: auditLogs.createdAt,
      actorId: auditLogs.actorId,
      actorName: actor.name,
    }).from(auditLogs).leftJoin(actor, eq(actor.id, auditLogs.actorId)).where(where)
      .orderBy(desc(auditLogs.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ value: count() }).from(auditLogs).where(where),
  ])
  const totalCount = total?.value ?? 0
  return { data: rows, meta: { total: totalCount, page, perPage: limit, totalPages: Math.ceil(totalCount / limit) } }
})
