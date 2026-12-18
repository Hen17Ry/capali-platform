import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'

export const emailOutboxStatusEnum = pgEnum('email_outbox_status', ['pending', 'sending', 'sent', 'failed'])

/**
 * File d'envoi durable des emails importants sans jeton (rappels, confirmations de paiement, alertes) :
 * server/utils/emailOutbox.ts. On y garde le gabarit et ses paramètres, jamais le HTML rendu.
 * Un email n'est « envoyé » qu'après l'accusé de réception de Resend (`providerId`).
 */
export const emailOutbox = pgTable(
  'email_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    template: varchar('template', { length: 64 }).notNull(),
    recipient: varchar('recipient', { length: 320 }).notNull(),
    params: jsonb('params').notNull(),
    /** Idempotence : un même email (rappel d'un inscrit, confirmation d'un paiement) n'est mis en file qu'une fois. */
    dedupeKey: varchar('dedupe_key', { length: 200 }).unique(),
    status: emailOutboxStatusEnum('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at').notNull().defaultNow(),
    /** Envoi en cours jusqu'à cette date ; au-delà (serveur arrêté pendant l'envoi), l'email est repris. */
    lockedUntil: timestamp('locked_until'),
    lastError: text('last_error'),
    providerId: varchar('provider_id', { length: 100 }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    sentAt: timestamp('sent_at'),
  },
  (table) => [index('email_outbox_due_idx').on(table.status, table.nextAttemptAt)]
)
