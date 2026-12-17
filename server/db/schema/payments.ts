import {
  pgTable,
  uuid,
  varchar,
  integer,
  timestamp,
  pgEnum,
  jsonb,
  index,
} from 'drizzle-orm/pg-core'
import { donations } from './donations'
import { eventAttendees } from './events'

/**
 * Tentatives de paiement (une par passage au paiement) et journal de leurs opérations.
 * Voir docs/qa/PAYMENT_RECONCILIATION.md.
 *
 * - `reference` : référence interne unique, transmise au prestataire (Kkiapay : `partnerId`) et renvoyée par lui.
 * - `providerReference` : session Stripe Checkout ou transaction Kkiapay, une seule fois dans toute la table.
 * - Montants dans l'unité minimale de la devise : centimes d'euro (Stripe), francs CFA (Kkiapay, XOF sans décimale).
 * - Les liens vers le don ou l'inscription passent à NULL si ceux-ci sont supprimés : la trace financière reste.
 */
export const paymentAttemptProviderEnum = pgEnum('payment_attempt_provider', ['stripe', 'kkiapay'])
export const paymentPurposeEnum = pgEnum('payment_purpose', ['donation', 'event_ticket'])
export const paymentAttemptStatusEnum = pgEnum('payment_attempt_status', [
  'pending',
  'succeeded',
  'failed',
  'expired',
  'refunded',
  'partially_refunded',
  'needs_review',
])

export const paymentAttempts = pgTable(
  'payment_attempts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reference: varchar('reference', { length: 40 }).notNull().unique(),
    provider: paymentAttemptProviderEnum('provider').notNull(),
    purpose: paymentPurposeEnum('purpose').notNull(),
    donationId: uuid('donation_id').references(() => donations.id, { onDelete: 'set null' }),
    attendeeId: uuid('attendee_id').references(() => eventAttendees.id, { onDelete: 'set null' }),
    amount: integer('amount').notNull(),
    currency: varchar('currency', { length: 3 }).notNull(),
    status: paymentAttemptStatusEnum('status').notNull().default('pending'),
    providerReference: varchar('provider_reference', { length: 255 }).unique(),
    // Stripe : PaymentIntent de la session, pour rattacher les remboursements.
    providerPaymentId: varchar('provider_payment_id', { length: 255 }),
    amountRefunded: integer('amount_refunded').notNull().default(0),
    failureReason: varchar('failure_reason', { length: 300 }),
    checkCount: integer('check_count').notNull().default(0),
    lastCheckedAt: timestamp('last_checked_at'),
    nextCheckAt: timestamp('next_check_at'),
    confirmedAt: timestamp('confirmed_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => [
    index('payment_attempts_due_idx').on(table.status, table.nextCheckAt),
    index('payment_attempts_donation_idx').on(table.donationId),
    index('payment_attempts_attendee_idx').on(table.attendeeId),
    index('payment_attempts_payment_id_idx').on(table.providerPaymentId),
  ]
)

/**
 * Journal d'audit des opérations financières : qui (navigateur, webhook, rapprochement, administrateur) a fait quoi,
 * avec quel résultat. Aucun secret ni donnée de carte ; pas de nom, téléphone ni email du payeur.
 * `attemptId` NULL : transaction reçue qu'aucune tentative ne réclame (à examiner).
 */
export const paymentEvents = pgTable(
  'payment_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    attemptId: uuid('attempt_id').references(() => paymentAttempts.id, { onDelete: 'cascade' }),
    source: varchar('source', { length: 20 }).notNull(),
    type: varchar('type', { length: 50 }).notNull(),
    providerReference: varchar('provider_reference', { length: 255 }),
    detail: jsonb('detail').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => [
    index('payment_events_attempt_idx').on(table.attemptId, table.createdAt),
    index('payment_events_reference_idx').on(table.providerReference),
  ]
)
