import { pgTable, uuid, varchar, jsonb, timestamp, index } from 'drizzle-orm/pg-core'
import { users } from './users'

/**
 * Journal d'audit des actions sensibles (modération, décisions sur les comptes et les mentors, sécurité du compte).
 * `metadata` ne contient jamais de secret, de mot de passe, de jeton ni de contenu privé : seulement des identifiants
 * et des libellés d'action. Conservation : 365 jours (purge quotidienne, server/plugins/cron.ts).
 */
export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: varchar('action', { length: 80 }).notNull(),
  targetType: varchar('target_type', { length: 40 }),
  targetId: varchar('target_id', { length: 64 }),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, table => [
  index('audit_logs_created_idx').on(table.createdAt),
  index('audit_logs_target_idx').on(table.targetType, table.targetId),
  index('audit_logs_actor_idx').on(table.actorId),
])
