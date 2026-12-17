import { createHmac, timingSafeEqual } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { db } from '../db'
import { paymentAttempts, paymentEvents } from '../db/schema'
import { getConfig } from './config'
import { logger } from './logger'
import {
  applyRefundState,
  findAttemptByProviderReference,
  flagAttemptForReview,
  findAttemptByReference,
  legacyTransactionOwner,
  logPaymentEvent,
  markAttemptFailed,
  markAttemptSucceeded,
  scheduleRecheck,
  type PaymentAttempt,
  type PaymentSource,
} from './paymentAttempts'

/**
 * Kkiapay (Mobile Money, francs CFA). Capacités officielles utilisées (docs/qa/PAYMENT_RECONCILIATION.md §2) :
 * - vérification d'une transaction : POST /api/v1/transactions/status {transactionId}, clés en en-têtes
 *   (x-api-key, x-secret-key, x-private-key) — mêmes chemin et en-têtes que les SDK officiels Node et PHP ;
 * - `partnerId` : identifiant libre passé au widget, renvoyé par la vérification et par le webhook ;
 * - webhook : en-tête `x-kkiapay-secret`, 5 nouvelles tentatives rapprochées si la réponse n'est pas 2xx.
 * Kkiapay ne propose aucune recherche de transaction : sans identifiant de transaction (ni retour du navigateur,
 * ni webhook), un paiement ne peut pas être retrouvé automatiquement.
 */

export interface KkiapayTransaction {
  transactionId: string
  status: string
  amount: number
  partnerId: string
  currency: string | null
  failureCode: string | null
  payerEmail: string | null
}

/** Kkiapay injoignable, en erreur ou limitant le débit : rien n'est conclu, on revérifiera. */
export class KkiapayUnavailableError extends Error {
  constructor(readonly reason: string) {
    super(`Kkiapay indisponible (${reason})`)
  }
}

/** `null` : transaction inconnue de Kkiapay. */
export type KkiapayFetcher = (transactionId: string) => Promise<KkiapayTransaction | null>

const NOT_FOUND_STATUSES = new Set([
  'TRANSACTION_NOT_FOUND',
  'INVALID_TRANSACTION',
  'INVALID_TRANSACTION_TYPE',
])

const defaultFetcher: KkiapayFetcher = async (transactionId) => {
  const { publicKey, secretKey, privateKey, sandbox, apiBase } = getConfig().kkiapay
  if (!publicKey || !secretKey || !privateKey) throw new KkiapayUnavailableError('not_configured')
  const base = apiBase || (sandbox ? 'https://api-sandbox.kkiapay.me' : 'https://api.kkiapay.me')

  let response: Response
  try {
    response = await fetch(`${base}/api/v1/transactions/status`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'x-api-key': publicKey,
        'x-secret-key': secretKey,
        'x-private-key': privateKey,
      },
      body: JSON.stringify({ transactionId }),
      signal: AbortSignal.timeout(10_000),
    })
  } catch (error) {
    throw new KkiapayUnavailableError(
      error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network'
    )
  }

  if (response.status === 401 || response.status === 403) {
    logger.error('kkiapay.auth_failed', { status: response.status })
    throw new KkiapayUnavailableError('auth')
  }
  if (response.status === 429 || response.status >= 500)
    throw new KkiapayUnavailableError(`http_${response.status}`)

  let body: Record<string, unknown>
  try {
    body = (await response.json()) as Record<string, unknown>
  } catch {
    if (response.status === 404) return null
    throw new KkiapayUnavailableError('invalid_response')
  }
  const status = String(body.status ?? '').toUpperCase()
  if (response.status === 404 || NOT_FOUND_STATUSES.has(status)) return null
  if (!response.ok) throw new KkiapayUnavailableError(`http_${response.status}`)

  const client = (body.client ?? {}) as Record<string, unknown>
  return {
    transactionId,
    status,
    amount: Number(body.amount),
    partnerId: typeof body.partnerId === 'string' ? body.partnerId.trim() : '',
    currency: typeof body.currency === 'string' ? body.currency.toUpperCase() : null,
    failureCode:
      typeof body.failureCode === 'string' && body.failureCode
        ? body.failureCode.slice(0, 60)
        : null,
    payerEmail: typeof client.email === 'string' ? client.email.toLowerCase() : null,
  }
}

let fetcher: KkiapayFetcher = defaultFetcher

export function fetchKkiapayTransaction(transactionId: string): Promise<KkiapayTransaction | null> {
  return fetcher(transactionId)
}

/** Pour les tests unitaires : remplace l'appel à l'API Kkiapay. */
export function setKkiapayFetcher(custom: KkiapayFetcher | null): void {
  fetcher = custom ?? defaultFetcher
}

// ─── Webhook ───────────────────────────────────────────────────────────────

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

/**
 * En-tête `x-kkiapay-secret`. La documentation le décrit comme « une signature » construite avec le secret saisi
 * dans le tableau de bord, sans préciser l'algorithme. On accepte donc le secret lui-même et un HMAC-SHA256 du
 * corps (hexadécimal, base64, base64 encodé pour URL, forme du helper `hash()` du SDK PHP officiel) : chaque forme
 * exige de connaître le secret. Comparaisons en temps constant.
 *
 * Le corps du webhook n'est de toute façon jamais cru : seul l'identifiant de transaction est retenu, et la
 * transaction est revérifiée auprès de l'API Kkiapay avant toute écriture.
 */
export function isAuthenticKkiapayWebhook(
  header: string | undefined,
  rawBody: string,
  secret: string
): boolean {
  if (!header || !secret) return false
  const value = header.trim()
  const mac = createHmac('sha256', secret).update(rawBody, 'utf8').digest()
  const candidates = [
    secret,
    mac.toString('hex'),
    mac.toString('base64'),
    encodeURIComponent(mac.toString('base64')),
  ]
  let match = false
  for (const candidate of candidates) match = safeEqual(value, candidate) || match
  return match
}

// ─── Traitement d'une transaction ──────────────────────────────────────────

export type KkiapayOutcome =
  | { kind: 'completed' | 'already_completed' }
  | { kind: 'pending' } // paiement encore en cours chez l'opérateur : revérifié automatiquement
  | { kind: 'retry_scheduled'; reason: string } // Kkiapay indisponible : revérifié automatiquement
  | { kind: 'failed'; reason: string }
  | { kind: 'refunded' }
  | { kind: 'needs_review'; reason: string }
  | {
      kind: 'rejected'
      code:
        | 'foreign_transaction'
        | 'amount_mismatch'
        | 'transaction_reused'
        | 'not_found'
        | 'attempt_conflict'
        | 'failed_unproven'
    }
  | { kind: 'unmatched' }

const SETTLED = new Set(['succeeded', 'refunded', 'partially_refunded'])

/**
 * Transactions déjà annoncées pour une tentative, les plus récentes d'abord. `trusted` : annoncée par le webhook
 * authentifié (ou déjà rattachée) ; une transaction seulement proposée par un navigateur ne l'est pas.
 */
export async function knownTransactions(
  attempt: PaymentAttempt
): Promise<Array<{ transactionId: string; trusted: boolean }>> {
  const rows = await db
    .select({ ref: paymentEvents.providerReference, source: paymentEvents.source })
    .from(paymentEvents)
    .where(
      and(eq(paymentEvents.attemptId, attempt.id), eq(paymentEvents.type, 'transaction_received'))
    )
    .orderBy(desc(paymentEvents.createdAt))
    .limit(20)
  const known = new Map<string, boolean>()
  if (attempt.providerReference) known.set(attempt.providerReference, true)
  for (const row of rows) {
    if (row.ref) known.set(row.ref, (known.get(row.ref) ?? false) || row.source === 'webhook')
  }
  return [...known].slice(0, 5).map(([transactionId, trusted]) => ({ transactionId, trusted }))
}

async function rememberTransaction(
  attempt: PaymentAttempt,
  transactionId: string,
  source: PaymentSource
): Promise<void> {
  const [known] = await db
    .select({ id: paymentEvents.id })
    .from(paymentEvents)
    .where(
      and(
        eq(paymentEvents.attemptId, attempt.id),
        eq(paymentEvents.type, 'transaction_received'),
        eq(paymentEvents.providerReference, transactionId)
      )
    )
    .limit(1)
  if (!known)
    await logPaymentEvent(db, {
      attemptId: attempt.id,
      source,
      type: 'transaction_received',
      providerReference: transactionId,
    })
}

async function refreshAttempt(id: string): Promise<PaymentAttempt> {
  const [attempt] = await db
    .select()
    .from(paymentAttempts)
    .where(eq(paymentAttempts.id, id))
    .limit(1)
  return attempt!
}

/**
 * Traite une transaction Kkiapay annoncée par le navigateur, le webhook, le rapprochement ou un administrateur.
 * Idempotent et sûr en cas d'appels simultanés. Rien n'est écrit sur la seule foi de l'appelant :
 * statut, montant, `partnerId` et unicité viennent de l'API Kkiapay et de la base.
 *
 * Preuve d'appartenance : `partnerId` renvoyé par Kkiapay = référence de la tentative, ou (si Kkiapay ne le
 * renvoie pas) webhook authentifié. Sans preuve, un échec ou un montant anormal est refusé sans modifier la
 * tentative : un tiers ne peut pas faire échouer le paiement d'un autre.
 */
export async function processKkiapayTransaction(
  transactionId: string,
  ctx: {
    source: PaymentSource
    attempt?: PaymentAttempt | null
    partnerHint?: string | null
    /** Transaction annoncée auparavant par le webhook authentifié (revérification). */
    trusted?: boolean
  }
): Promise<KkiapayOutcome> {
  const owner = await findAttemptByProviderReference(transactionId)
  let attempt = ctx.attempt ?? owner ?? null
  let lookup: KkiapayTransaction | null | undefined

  // Webhook ou transaction inconnue : la tentative se retrouve par le partnerId renvoyé par l'API Kkiapay.
  if (!attempt) {
    try {
      lookup = await fetchKkiapayTransaction(transactionId)
    } catch (error) {
      if (!(error instanceof KkiapayUnavailableError)) throw error
      lookup = undefined
    }
    const partnerId = lookup?.partnerId || ctx.partnerHint || ''
    attempt = partnerId ? await findAttemptByReference(partnerId) : null
    if (!attempt) {
      // Une seule trace par transaction : les nouvelles tentatives du rapprochement ne la répètent pas.
      if (ctx.source !== 'reconciliation' && lookup !== undefined) {
        await logPaymentEvent(db, {
          attemptId: null,
          source: ctx.source,
          type: 'unmatched',
          providerReference: transactionId,
          detail: { partnerId: partnerId || null, status: lookup?.status ?? null },
        })
      }
      logger.warn('payment.kkiapay_unmatched', {
        source: ctx.source,
        hasPartnerId: Boolean(partnerId),
      })
      return { kind: 'unmatched' }
    }
  }

  if (attempt.provider !== 'kkiapay') return { kind: 'rejected', code: 'attempt_conflict' }
  if (owner && owner.id !== attempt.id) {
    await logPaymentEvent(db, {
      attemptId: attempt.id,
      source: ctx.source,
      type: 'transaction_reused',
      providerReference: transactionId,
    })
    return { kind: 'rejected', code: 'transaction_reused' }
  }
  if (
    !owner &&
    (await legacyTransactionOwner(transactionId, {
      donationId: attempt.donationId,
      attendeeId: attempt.attendeeId,
    }))
  ) {
    await logPaymentEvent(db, {
      attemptId: attempt.id,
      source: ctx.source,
      type: 'transaction_reused',
      providerReference: transactionId,
    })
    return { kind: 'rejected', code: 'transaction_reused' }
  }
  if (
    SETTLED.has(attempt.status) &&
    attempt.providerReference === transactionId &&
    ctx.source !== 'admin'
  ) {
    return { kind: 'already_completed' }
  }

  if (lookup === undefined) {
    try {
      lookup = await fetchKkiapayTransaction(transactionId)
    } catch (error) {
      if (!(error instanceof KkiapayUnavailableError)) throw error
      // Rien n'est conclu : la transaction est retenue et sera revérifiée (avec délai croissant).
      await rememberTransaction(attempt, transactionId, ctx.source)
      if (!SETTLED.has(attempt.status))
        await scheduleRecheck(attempt, {
          source: ctx.source,
          reason: error.reason,
          providerReference: transactionId,
        })
      logger.warn('payment.kkiapay_unavailable', {
        reason: error.reason,
        attemptId: attempt.id,
        source: ctx.source,
      })
      return { kind: 'retry_scheduled', reason: error.reason }
    }
  }

  if (!lookup) {
    if (ctx.source === 'browser') return { kind: 'rejected', code: 'not_found' }
    // Webhook ou revérification : Kkiapay peut ne pas encore la connaître ; abandon après plusieurs essais.
    await rememberTransaction(attempt, transactionId, ctx.source)
    if (!SETTLED.has(attempt.status))
      await scheduleRecheck(attempt, {
        source: ctx.source,
        reason: 'not_found',
        providerReference: transactionId,
      })
    return { kind: 'retry_scheduled', reason: 'not_found' }
  }

  // Appartenance : le partnerId renvoyé par Kkiapay doit être la référence de cette tentative.
  if (lookup.partnerId && lookup.partnerId !== attempt.reference) {
    const real = await findAttemptByReference(lookup.partnerId)
    const sameTarget =
      real &&
      ((real.donationId && real.donationId === attempt.donationId) ||
        (real.attendeeId && real.attendeeId === attempt.attendeeId))
    if (!sameTarget) {
      await logPaymentEvent(db, {
        attemptId: attempt.id,
        source: ctx.source,
        type: 'foreign_transaction',
        providerReference: transactionId,
      })
      logger.warn('payment.kkiapay_foreign_transaction', {
        attemptId: attempt.id,
        source: ctx.source,
      })
      return { kind: 'rejected', code: 'foreign_transaction' }
    }
    attempt = real // ancienne tentative du même don ou de la même inscription
  }
  const proven = Boolean(lookup.partnerId) || ctx.source === 'webhook' || ctx.trusted === true
  if (!lookup.partnerId)
    logger.warn('payment.kkiapay_partner_id_missing', { attemptId: attempt.id, source: ctx.source })
  if (proven) await rememberTransaction(attempt, transactionId, ctx.source)

  const detail = {
    status: lookup.status,
    amount: lookup.amount,
    expected: attempt.amount,
    partnerIdMatches: lookup.partnerId ? true : null,
    ...(lookup.failureCode ? { failureCode: lookup.failureCode } : {}),
  }

  if (lookup.currency && lookup.currency !== attempt.currency) {
    if (!proven) return { kind: 'rejected', code: 'amount_mismatch' }
    await flagAttemptForReview(attempt, ctx.source, transactionId, 'currency_mismatch', {
      ...detail,
      currency: lookup.currency,
    })
    return { kind: 'needs_review', reason: 'currency_mismatch' }
  }

  switch (lookup.status) {
    case 'SUCCESS': {
      if (SETTLED.has(attempt.status)) {
        if (attempt.providerReference === transactionId) return { kind: 'already_completed' }
        // Deuxième paiement réussi pour une tentative déjà réglée : à rembourser par un humain.
        await logPaymentEvent(db, {
          attemptId: attempt.id,
          source: ctx.source,
          type: 'duplicate_payment',
          providerReference: transactionId,
          detail,
        })
        logger.error('payment.duplicate_payment', {
          attemptId: attempt.id,
          reference: attempt.reference,
        })
        return { kind: 'needs_review', reason: 'duplicate_payment' }
      }
      if (lookup.amount !== attempt.amount) {
        logger.warn('payment.amount_mismatch', {
          attemptId: attempt.id,
          expected: attempt.amount,
          received: lookup.amount,
        })
        if (proven)
          await flagAttemptForReview(attempt, ctx.source, transactionId, 'amount_mismatch', detail)
        return { kind: 'rejected', code: 'amount_mismatch' }
      }
      try {
        const outcome = await markAttemptSucceeded(attempt, {
          source: ctx.source,
          providerReference: transactionId,
          detail,
        })
        if (outcome === 'needs_review') return { kind: 'needs_review', reason: 'already_settled' }
        if (outcome === 'already_completed') {
          const current = await refreshAttempt(attempt.id)
          if (current.providerReference !== transactionId)
            return { kind: 'rejected', code: 'attempt_conflict' }
        }
        return { kind: outcome }
      } catch (error) {
        const err = error as { code?: string; cause?: { code?: string } }
        if (err?.code === '23505' || err?.cause?.code === '23505')
          return { kind: 'rejected', code: 'transaction_reused' }
        throw error
      }
    }
    case 'PENDING':
      if (!proven) return { kind: 'rejected', code: 'failed_unproven' }
      if (!SETTLED.has(attempt.status))
        await scheduleRecheck(attempt, {
          source: ctx.source,
          reason: 'pending',
          providerReference: transactionId,
        })
      return { kind: 'pending' }
    case 'REVERTED':
      if (SETTLED.has(attempt.status) && attempt.providerReference === transactionId) {
        await applyRefundState(attempt, {
          source: ctx.source,
          amountRefunded: attempt.amount,
          detail,
        })
        return { kind: 'refunded' }
      }
    // fallthrough : une transaction annulée avant règlement est un échec
    default: {
      if (!proven) return { kind: 'rejected', code: 'failed_unproven' }
      const reason = `kkiapay_${lookup.status.toLowerCase() || 'unknown'}${lookup.failureCode ? `:${lookup.failureCode}` : ''}`
      if (attempt.status === 'pending') {
        await markAttemptFailed(attempt, {
          source: ctx.source,
          status: 'failed',
          reason,
          providerReference: transactionId,
          detail,
        })
      } else {
        await logPaymentEvent(db, {
          attemptId: attempt.id,
          source: ctx.source,
          type: 'transaction_failed',
          providerReference: transactionId,
          detail,
        })
      }
      return { kind: 'failed', reason }
    }
  }
}
