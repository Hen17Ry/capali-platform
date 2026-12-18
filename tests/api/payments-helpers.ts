import Stripe from 'stripe'
import { inject } from 'vitest'
import { TEST_ENV } from './env'

const mockUrl = () => inject('paymentMockUrl')

export interface MockSession {
  id: string
  metadata: Record<string, string>
  client_reference_id: string | null
  amount_total: number
  payment_status: string
  url: string
  success_url: string
  cancel_url: string
}

export async function mockSessions(): Promise<MockSession[]> {
  return (await fetch(`${mockUrl()}/__mock/sessions`)).json() as Promise<MockSession[]>
}

export async function findSession(predicate: (session: MockSession) => boolean): Promise<MockSession> {
  const session = (await mockSessions()).find(predicate)
  if (!session) throw new Error('session Stripe simulée introuvable')
  return session
}

export async function payMockSession(id: string, override: { amount_total?: number } = {}) {
  await fetch(`${mockUrl()}/__mock/sessions/${id}/pay`, { method: 'POST', body: JSON.stringify(override) })
}

export async function declareKkiapayTransaction(transactionId: string, status: string, amount: number) {
  await fetch(`${mockUrl()}/__mock/kkiapay`, { method: 'POST', body: JSON.stringify({ transactionId, status, amount }) })
}

/** Publie des mots de passe dans la « fuite » simulée, ou met le service en panne. */
export async function mockPwned(options: { passwords?: string[], down?: boolean }) {
  await fetch(`${mockUrl()}/__mock/pwned`, { method: 'POST', body: JSON.stringify(options) })
}

const stripe = new Stripe(TEST_ENV.stripeSecretKey)

/** Corps et signature d'un webhook Stripe, signés avec le secret du serveur de test. */
export function signedWebhook(event: Record<string, unknown>, secret = TEST_ENV.stripeWebhookSecret) {
  const payload = JSON.stringify(event)
  return { payload, signature: stripe.webhooks.generateTestHeaderString({ payload, secret }) }
}

export interface KkiapayMockTransaction {
  status: string
  amount: number
  partnerId?: string
  failureCode?: string
  client?: { email?: string }
  delayMs?: number
}

/** Déclare (ou met à jour) une transaction connue du faux Kkiapay, avec son partnerId. */
export async function setKkiapayTransaction(transactionId: string, transaction: KkiapayMockTransaction) {
  await fetch(`${mockUrl()}/__mock/kkiapay`, { method: 'POST', body: JSON.stringify({ transactionId, ...transaction }) })
}

/** Simule une panne de l'API Kkiapay (503). */
export async function setKkiapayOutage(down: boolean) {
  await fetch(`${mockUrl()}/__mock/kkiapay/outage`, { method: 'POST', body: JSON.stringify({ down }) })
}

/** Nombre d'appels de vérification reçus par le faux Kkiapay pour une transaction. */
export async function kkiapayCalls(transactionId: string): Promise<number> {
  const response = await fetch(`${mockUrl()}/__mock/kkiapay/calls/${transactionId}`)
  return ((await response.json()) as { calls: number }).calls
}

export async function expireMockSession(id: string) {
  await fetch(`${mockUrl()}/__mock/sessions/${id}/expire`, { method: 'POST' })
}

/** Remboursement « émis depuis le tableau de bord Stripe » : montant remboursé cumulé, en centimes. */
export async function refundMockCharge(chargeId: string, amountRefunded: number) {
  await fetch(`${mockUrl()}/__mock/charges/${chargeId}/refund`, { method: 'POST', body: JSON.stringify({ amountRefunded }) })
}

/** Webhook Kkiapay signé avec le secret du serveur de test (en-tête `x-kkiapay-secret`). */
export function kkiapayWebhook(payload: Record<string, unknown>, secret: string | null = TEST_ENV.kkiapay.webhookSecret) {
  return {
    body: JSON.stringify(payload),
    headers: { 'content-type': 'application/json', ...(secret === null ? {} : { 'x-kkiapay-secret': secret }) },
  }
}
