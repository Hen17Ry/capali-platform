import { z } from 'zod'
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm'
import { db } from '~~/server/db'
import { paymentAttempts } from '~~/server/db/schema'
import { defineAdminHandler } from '~~/server/utils/auth'
import { validateQuery } from '~~/server/utils/http'
import { unmatchedTransactions } from '~~/server/utils/paymentReconciliation'

const querySchema = z.object({
  status: z.enum(['pending', 'succeeded', 'failed', 'expired', 'refunded', 'partially_refunded', 'needs_review']).optional(),
  provider: z.enum(['stripe', 'kkiapay']).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
})

const PAGE_SIZE = 50

/** Suivi des paiements : tentatives, état chez le prestataire et anomalies à examiner. */
export default defineAdminHandler(async (event) => {
  const query = validateQuery(event, querySchema)
  const filters = and(
    query.status ? eq(paymentAttempts.status, query.status) : undefined,
    query.provider ? eq(paymentAttempts.provider, query.provider) : undefined,
    query.search
      ? or(ilike(paymentAttempts.reference, `%${query.search}%`), ilike(paymentAttempts.providerReference, `%${query.search}%`))
      : undefined,
  )

  const [rows, [counts], unmatched] = await Promise.all([
    db.select().from(paymentAttempts).where(filters)
      .orderBy(desc(paymentAttempts.createdAt))
      .limit(PAGE_SIZE).offset((query.page - 1) * PAGE_SIZE),
    db.select({
      total: sql<number>`count(*)::int`,
      pending: sql<number>`count(*) filter (where ${paymentAttempts.status} = 'pending')::int`,
      needsReview: sql<number>`count(*) filter (where ${paymentAttempts.status} = 'needs_review')::int`,
    }).from(paymentAttempts).where(filters),
    unmatchedTransactions(20),
  ])

  return {
    data: rows.map(attempt => ({
      id: attempt.id,
      reference: attempt.reference,
      provider: attempt.provider,
      purpose: attempt.purpose,
      amount: attempt.amount,
      currency: attempt.currency,
      status: attempt.status,
      providerReference: attempt.providerReference,
      amountRefunded: attempt.amountRefunded,
      failureReason: attempt.failureReason,
      checkCount: attempt.checkCount,
      createdAt: attempt.createdAt,
      lastCheckedAt: attempt.lastCheckedAt,
      nextCheckAt: attempt.nextCheckAt,
      confirmedAt: attempt.confirmedAt,
    })),
    stats: counts ?? { total: 0, pending: 0, needsReview: 0 },
    unmatched: unmatched.map(entry => ({
      id: entry.id,
      type: entry.type,
      source: entry.source,
      providerReference: entry.providerReference,
      createdAt: entry.createdAt,
    })),
    page: query.page,
    pageSize: PAGE_SIZE,
  }
})
