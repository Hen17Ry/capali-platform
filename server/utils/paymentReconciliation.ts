import { and, desc, eq, gt, inArray, isNotNull, isNull, lte, lt, notInArray } from 'drizzle-orm'
import { db } from '../db'
import { paymentAttempts, paymentEvents, users } from '../db/schema'
import { emailService } from './email'
import { knownTransactions, processKkiapayTransaction } from './kkiapay'
import { logger } from './logger'
import { createNotification } from './notifications'
import {
  getAttempt,
  markAttemptFailed,
  scheduleRecheck,
  type PaymentAttempt,
  type PaymentSource,
} from './paymentAttempts'
import { confirmStripeSession, failStripeSession, getStripe, syncStripeCharge } from './payments'

/**
 * Rapprochement automatique des paiements (tâche planifiée toutes les 2 minutes, verrou Redis : une seule instance).
 * Voir docs/qa/PAYMENT_RECONCILIATION.md §5.
 *
 * 1. Tentatives à revérifier (`next_check_at` échu) : prestataire indisponible, paiement encore en cours,
 *    transaction annoncée par le webhook mais pas encore vérifiée (redémarrage du serveur pendant le traitement).
 * 2. Sessions Stripe relues après leur expiration : filet si un webhook a été perdu.
 * 3. Expiration des tentatives restées sans transaction connue (paiement abandonné, ou Kkiapay sans retour
 *    du navigateur ni webhook : voir les limites).
 * 4. Transactions reçues récemment qu'aucune tentative ne réclamait : nouvelle tentative de rattachement.
 */
export const ATTEMPT_EXPIRY_MS = 2 * 3600_000
const UNMATCHED_RETRY_WINDOW_MS = 2 * 3600_000
/** Un webhook en cours de traitement n'est pas repris par le rapprochement. */
const WEBHOOK_GRACE_MS = 60_000
const BATCH = 50

export interface ReconciliationReport {
  checked: number
  succeeded: number
  failed: number
  expired: number
  stillPending: number
  unmatchedRetried: number
}

export type VerifyResult =
  | 'succeeded'
  | 'already_settled'
  | 'failed'
  | 'expired'
  | 'pending'
  | 'refunded'
  | 'needs_review'
  | 'no_transaction'
  | 'unchanged'
  | 'rejected'

/** Revérifie une tentative auprès de son prestataire (rapprochement ou bouton « Vérifier » du back-office). */
export async function verifyAttempt(
  attempt: PaymentAttempt,
  source: Extract<PaymentSource, 'reconciliation' | 'admin'>
): Promise<VerifyResult> {
  if (attempt.provider === 'stripe') return verifyStripeAttempt(attempt, source)

  const known = await knownTransactions(attempt)
  if (!known.length) {
    if (attempt.nextCheckAt)
      await db
        .update(paymentAttempts)
        .set({ nextCheckAt: null })
        .where(eq(paymentAttempts.id, attempt.id))
    return 'no_transaction'
  }
  let rescheduled = false
  let last: VerifyResult = 'unchanged'
  for (const { transactionId, trusted } of known) {
    const current = (await getAttempt(attempt.id))!
    const outcome = await processKkiapayTransaction(transactionId, {
      source,
      attempt: current,
      trusted,
    })
    switch (outcome.kind) {
      case 'completed':
        return 'succeeded'
      case 'already_completed':
        last = 'already_settled'
        break
      case 'refunded':
        return 'refunded'
      case 'needs_review':
        return 'needs_review'
      case 'failed':
        last = 'failed'
        break
      case 'pending':
      case 'retry_scheduled':
        rescheduled = true
        last = 'pending'
        break
      default:
        last = last === 'unchanged' ? 'rejected' : last
    }
  }
  // Rien de concluant ni de reprogrammé : on cesse de revérifier (l'expiration fera le reste).
  if (!rescheduled) {
    await db
      .update(paymentAttempts)
      .set({ nextCheckAt: null })
      .where(and(eq(paymentAttempts.id, attempt.id), lte(paymentAttempts.nextCheckAt, new Date())))
  }
  return last
}

async function verifyStripeAttempt(
  attempt: PaymentAttempt,
  source: Extract<PaymentSource, 'reconciliation' | 'admin'>
): Promise<VerifyResult> {
  if (!attempt.providerReference) return 'no_transaction'
  let session
  try {
    session = await getStripe().checkout.sessions.retrieve(attempt.providerReference)
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode
    if (status === 404) {
      await markAttemptFailed(attempt, {
        source,
        status: 'failed',
        reason: 'stripe_session_not_found',
        providerReference: attempt.providerReference,
      })
      return 'failed'
    }
    await scheduleRecheck(attempt, {
      source,
      reason: 'stripe_unavailable',
      providerReference: attempt.providerReference,
    })
    return 'pending'
  }

  if (session.payment_status === 'paid') {
    const before = attempt.status
    const outcome = await confirmStripeSession(session, source).catch((error) => {
      logger.warn('payment.stripe_reconcile_rejected', {
        attemptId: attempt.id,
        error: (error as Error).message,
      })
      return null
    })
    // Remboursements éventuels, relus à chaque vérification manuelle.
    const pi =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id
    if (source === 'admin' && pi) {
      const intent = await getStripe()
        .paymentIntents.retrieve(pi)
        .catch(() => null)
      const chargeId =
        typeof intent?.latest_charge === 'string' ? intent.latest_charge : intent?.latest_charge?.id
      if (chargeId) {
        const refund = await syncStripeCharge(chargeId, source)
        if (refund === 'refunded') return 'refunded'
      }
    }
    if (outcome === 'completed') return 'succeeded'
    if (outcome === 'needs_review') return 'needs_review'
    return before === 'pending' ? 'rejected' : 'already_settled'
  }
  if (session.status === 'expired') {
    await failStripeSession(session, 'expired', source)
    return 'expired'
  }
  // Session encore ouverte : relue après son expiration.
  await db
    .update(paymentAttempts)
    .set({
      nextCheckAt: new Date((session.expires_at + 300) * 1000),
      lastCheckedAt: new Date(),
      checkCount: attempt.checkCount + 1,
    })
    .where(eq(paymentAttempts.id, attempt.id))
  return 'pending'
}

export async function reconcilePayments(now = new Date()): Promise<ReconciliationReport> {
  const report: ReconciliationReport = {
    checked: 0,
    succeeded: 0,
    failed: 0,
    expired: 0,
    stillPending: 0,
    unmatchedRetried: 0,
  }
  const tally = (result: VerifyResult) => {
    report.checked++
    if (result === 'succeeded') report.succeeded++
    else if (result === 'failed') report.failed++
    else if (result === 'expired') report.expired++
    else if (result === 'pending') report.stillPending++
  }

  // 1 et 2 : tentatives dues (une tentative expirée ou en échec peut encore recevoir un paiement annoncé par le webhook).
  const due = await db
    .select()
    .from(paymentAttempts)
    .where(
      and(
        inArray(paymentAttempts.status, ['pending', 'expired', 'failed']),
        isNotNull(paymentAttempts.nextCheckAt),
        lte(paymentAttempts.nextCheckAt, now)
      )
    )
    .orderBy(paymentAttempts.nextCheckAt)
    .limit(BATCH)
  for (const attempt of due) {
    try {
      tally(await verifyAttempt(attempt, 'reconciliation'))
    } catch (error) {
      logger.error('payment.reconcile_attempt_failed', { error, attemptId: attempt.id })
    }
  }

  // 3 : tentatives sans rien à vérifier, trop anciennes.
  const stale = await db
    .select()
    .from(paymentAttempts)
    .where(
      and(
        eq(paymentAttempts.status, 'pending'),
        isNull(paymentAttempts.nextCheckAt),
        lt(paymentAttempts.createdAt, new Date(now.getTime() - ATTEMPT_EXPIRY_MS))
      )
    )
    .limit(BATCH)
  const manualReview: string[] = []
  for (const attempt of stale) {
    try {
      const result =
        attempt.provider === 'stripe' || (await knownTransactions(attempt)).length
          ? await verifyAttempt(attempt, 'reconciliation')
          : 'no_transaction'
      // Kkiapay sans aucun identifiant de transaction : rien ne permet de la rechercher chez le prestataire.
      if (result === 'no_transaction' && attempt.provider === 'kkiapay') manualReview.push(attempt.reference)
      // Aucune transaction exploitable (paiement abandonné, transaction refusée faute de preuve) : expiration.
      if (result === 'no_transaction' || result === 'rejected' || result === 'unchanged') {
        if (
          await markAttemptFailed(attempt, {
            source: 'reconciliation',
            status: 'expired',
            reason: 'no_payment_received',
          })
        )
          report.expired++
        continue
      }
      tally(result)
    } catch (error) {
      logger.error('payment.reconcile_attempt_failed', { error, attemptId: attempt.id })
    }
  }

  // 4 : transactions annoncées par le webhook jamais rattachées à une tentative : Kkiapay injoignable au moment du
  // webhook sans partnerId exploitable, serveur arrêté pendant le traitement, partnerId inconnu…
  const attached = db
    .select({ ref: paymentEvents.providerReference })
    .from(paymentEvents)
    .where(and(isNotNull(paymentEvents.attemptId), isNotNull(paymentEvents.providerReference)))
  const unmatched = await db
    .selectDistinct({ ref: paymentEvents.providerReference })
    .from(paymentEvents)
    .where(
      and(
        isNull(paymentEvents.attemptId),
        inArray(paymentEvents.type, ['webhook_received', 'unmatched']),
        isNotNull(paymentEvents.providerReference),
        gt(paymentEvents.createdAt, new Date(now.getTime() - UNMATCHED_RETRY_WINDOW_MS)),
        lt(paymentEvents.createdAt, new Date(now.getTime() - WEBHOOK_GRACE_MS)),
        notInArray(paymentEvents.providerReference, attached)
      )
    )
    .limit(20)
  for (const { ref } of unmatched) {
    if (!ref) continue
    report.unmatchedRetried++
    await processKkiapayTransaction(ref, { source: 'reconciliation', trusted: true }).catch(
      (error) => logger.error('payment.reconcile_unmatched_failed', { error })
    )
  }

  if (manualReview.length) await alertManualReconciliation(manualReview)

  if (report.checked || report.expired || report.unmatchedRetried)
    logger.info('payment.reconciliation_run', { ...report, manualReview: manualReview.length })
  return report
}

/**
 * Tentatives Kkiapay expirées sans aucun identifiant de transaction (docs/qa/PAYMENT_RECONCILIATION.md §8) : l'API ne
 * permet pas de rechercher une transaction par référence. Un paiement a pu aboutir si le navigateur a été fermé avant
 * la confirmation et que toutes les livraisons du webhook ont échoué : l'équipe est alertée (cloche + email) pour
 * vérifier dans le tableau de bord Kkiapay, puis utiliser « Vérifier » dans /admin/payments avec l'identifiant trouvé.
 */
export async function alertManualReconciliation(references: string[]): Promise<void> {
  try {
    const admins = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.isAdmin, true), isNull(users.deletedAt), isNull(users.suspendedAt)))
    await createNotification(admins.map(admin => admin.id), 'admin_message', {
      link: '/admin/payments?status=expired&provider=kkiapay',
      params: { kind: 'manual_reconciliation', count: references.length },
    })
    void emailService.sendAdminAlert(
      'Paiements Mobile Money à vérifier manuellement',
      `${references.length} tentative(s) Kkiapay ont expiré sans identifiant de transaction (${references.slice(0, 10).join(', ')}${references.length > 10 ? '…' : ''}). Vérifiez dans le tableau de bord Kkiapay qu'aucun paiement n'a abouti (champ « partnerId »), puis rapprochez-le depuis /admin/payments. Procédure : docs/qa/PAYMENT_RECONCILIATION.md §8.`,
    )
    logger.warn('payment.manual_reconciliation_needed', { count: references.length })
  }
  catch (error) {
    logger.error('payment.manual_reconciliation_alert_failed', { error })
  }
}

/** Liste pour le back-office : transactions ou remboursements reçus mais rattachés à aucune tentative. */
export async function unmatchedTransactions(limit = 50) {
  const attached = db
    .select({ ref: paymentEvents.providerReference })
    .from(paymentEvents)
    .where(and(isNotNull(paymentEvents.attemptId), isNotNull(paymentEvents.providerReference)))
  return db
    .select()
    .from(paymentEvents)
    .where(
      and(
        isNull(paymentEvents.attemptId),
        inArray(paymentEvents.type, ['unmatched', 'refund_unmatched']),
        isNotNull(paymentEvents.providerReference),
        notInArray(paymentEvents.providerReference, attached)
      )
    )
    .orderBy(desc(paymentEvents.createdAt))
    .limit(limit)
}
