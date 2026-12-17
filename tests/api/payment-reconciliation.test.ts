import crypto from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { and, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { ApiClient } from './client'
import { db, schema, signedIn, signedInAdmin, uniqueEmail } from './db'
import { BASE_URL, serverEnv, TEST_ENV } from './env'
import {
  expireMockSession,
  findSession,
  kkiapayCalls,
  kkiapayWebhook,
  payMockSession,
  refundMockCharge,
  setKkiapayOutage,
  setKkiapayTransaction,
  signedWebhook,
} from './payments-helpers'

/**
 * Rapprochement automatique des paiements (docs/qa/PAYMENT_RECONCILIATION.md) : les 15 scénarios de la mission 3
 * (§2.4), les remboursements Stripe (§3) et la vue d'administration (§2.5). Faux Stripe et faux Kkiapay
 * uniquement (tests/api/payment-mock.ts) : aucun paiement réel.
 */

type Admin = Awaited<ReturnType<typeof signedInAdmin>>
let admin: Admin

beforeAll(async () => {
  admin = await signedInAdmin()
})

afterAll(async () => {
  await setKkiapayOutage(false)
})

const donor = () => ({
  firstName: 'Awa',
  lastName: 'Koffi',
  email: uniqueEmail('donatrice'),
  amount: 10,
})
const txId = (label: string) => `${label}-${crypto.randomBytes(4).toString('hex')}`

async function startKkiapayDonation(amount = 10) {
  const client = new ApiClient()
  const response = await client.post('/api/donate/kkiapay', { ...donor(), amount })
  expect(response.status).toBe(200)
  expect(response.body.partnerId).toMatch(/^PAY-[A-Z2-9]{16}$/)
  return {
    client,
    donationId: response.body.id as string,
    amountXof: response.body.amountXof as number,
    partnerId: response.body.partnerId as string,
  }
}

async function paidEvent(
  priceEur = 15,
  overrides: Partial<typeof schema.events.$inferInsert> = {}
) {
  const [event] = await db
    .insert(schema.events)
    .values({
      title: `Atelier ${crypto.randomBytes(3).toString('hex')}`,
      type: 'online',
      eventDate: new Date(Date.now() + 7 * 24 * 3600_000),
      isPaid: true,
      priceEur,
      ...overrides,
    })
    .returning()
  return event!
}

async function donation(id: string) {
  const [row] = await db.select().from(schema.donations).where(eq(schema.donations.id, id))
  return row!
}

async function attendee(id: string) {
  const [row] = await db
    .select()
    .from(schema.eventAttendees)
    .where(eq(schema.eventAttendees.id, id))
  return row!
}

async function attemptByReference(reference: string) {
  const [row] = await db
    .select()
    .from(schema.paymentAttempts)
    .where(eq(schema.paymentAttempts.reference, reference))
  return row!
}

async function attemptForDonation(donationId: string) {
  const [row] = await db
    .select()
    .from(schema.paymentAttempts)
    .where(eq(schema.paymentAttempts.donationId, donationId))
  return row!
}

async function attemptForAttendee(attendeeId: string) {
  const [row] = await db
    .select()
    .from(schema.paymentAttempts)
    .where(eq(schema.paymentAttempts.attendeeId, attendeeId))
  return row!
}

async function events(attemptId: string, type?: string) {
  return db
    .select()
    .from(schema.paymentEvents)
    .where(
      and(
        eq(schema.paymentEvents.attemptId, attemptId),
        type ? eq(schema.paymentEvents.type, type) : undefined
      )
    )
}

function postKkiapayWebhook(
  payload: Record<string, unknown>,
  secret?: string | null,
  url = BASE_URL
) {
  const { body, headers } = kkiapayWebhook(payload, secret)
  return fetch(`${url}/api/webhooks/kkiapay`, { method: 'POST', headers, body })
}

function postStripeWebhook(type: string, object: Record<string, unknown>) {
  const { payload, signature } = signedWebhook({
    id: `evt_${crypto.randomUUID()}`,
    object: 'event',
    type,
    data: { object },
  })
  return fetch(`${BASE_URL}/api/webhooks/stripe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': signature },
    body: payload,
  })
}

/** Rend la tentative « à revérifier maintenant » (au lieu d'attendre le délai croissant). */
async function makeDue(attemptId: string) {
  await db
    .update(schema.paymentAttempts)
    .set({ nextCheckAt: new Date(Date.now() - 1000) })
    .where(eq(schema.paymentAttempts.id, attemptId))
}

/** Vieillit une tentative (abandon simulé). */
async function age(attemptId: string, ms: number) {
  await db
    .update(schema.paymentAttempts)
    .set({ createdAt: new Date(Date.now() - ms) })
    .where(eq(schema.paymentAttempts.id, attemptId))
}

async function reconcile() {
  const response = await admin.client.post('/api/admin/payments/reconcile', {})
  expect(response.status).toBe(200)
  return response.body as {
    checked: number
    succeeded: number
    failed: number
    expired: number
    unmatchedRetried: number
  }
}

describe('Kkiapay : rapprochement automatique côté serveur (§2.4)', () => {
  it('1. succès normal : confirmé par le navigateur, le webhook suivant ne change rien', async () => {
    const { client, donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-normal')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })

    const verify = await client.post('/api/donate/verify-kkiapay', {
      donationId,
      transactionId: tx,
    })
    expect(verify.body).toEqual({ success: true, status: 'completed' })
    expect(
      (
        await postKkiapayWebhook({
          transactionId: tx,
          isPaymentSucces: true,
          partnerId,
          event: 'transaction.success',
        })
      ).status
    ).toBe(200)

    const attempt = await attemptByReference(partnerId)
    expect(attempt).toMatchObject({
      status: 'succeeded',
      providerReference: tx,
      amount: amountXof,
      currency: 'XOF',
    })
    expect(attempt.confirmedAt).not.toBeNull()
    expect((await donation(donationId)).status).toBe('completed')
    expect(await events(attempt.id, 'succeeded')).toHaveLength(1)
  })

  it('2. navigateur fermé juste après le paiement : le webhook seul confirme le don', async () => {
    const { donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-ferme')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })

    // Corps minimal : la tentative est retrouvée par le partnerId que renvoie l'API Kkiapay, pas par le corps.
    expect((await postKkiapayWebhook({ transactionId: tx })).status).toBe(200)
    expect((await donation(donationId)).status).toBe('completed')
    expect((await attemptByReference(partnerId)).status).toBe('succeeded')
  })

  it('3. perte de connexion Internet : billet confirmé sans retour, puis retour tardif du navigateur sans effet', async () => {
    const event = await paidEvent(15)
    const client = new ApiClient()
    const registration = await client.post(`/api/events/${event.id}/register`, {
      name: 'Awa Koffi',
      email: uniqueEmail('participante'),
      paymentProvider: 'kkiapay',
    })
    expect(registration.status).toBe(200)
    const { attendeeId, amountXof, partnerId } = registration.body
    const tx = txId('tx-hors-ligne')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })

    expect((await postKkiapayWebhook({ transactionId: tx, partnerId })).status).toBe(200)
    expect((await attendee(attendeeId)).paymentStatus).toBe('paid')

    // La connexion revient : la page de retour envoie enfin sa demande de confirmation.
    const late = await client.post(`/api/events/${event.id}/verify`, {
      provider: 'kkiapay',
      attendeeId,
      transactionId: tx,
    })
    expect(late.body).toEqual({ success: true, status: 'already_completed' })
    expect(await events((await attemptByReference(partnerId)).id, 'succeeded')).toHaveLength(1)
  })

  it('4. le même webhook reçu plusieurs fois (nouvelles tentatives Kkiapay) : un seul traitement', async () => {
    const { donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-doublon')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => postKkiapayWebhook({ transactionId: tx, partnerId }))
    )
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200])
    const attempt = await attemptByReference(partnerId)
    expect(attempt.status).toBe('succeeded')
    expect(await events(attempt.id, 'succeeded')).toHaveLength(1)
    expect((await donation(donationId)).status).toBe('completed')
  })

  it("5. webhook invalide : refusé sans rien modifier, et son contenu n'est jamais cru", async () => {
    const { donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-invalide')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })
    const payload = { transactionId: tx, partnerId, isPaymentSucces: true }

    expect((await postKkiapayWebhook(payload, null)).status).toBe(401)
    expect((await postKkiapayWebhook(payload, 'pas-le-bon-secret')).status).toBe(401)
    const foreignHmac = crypto
      .createHmac('sha256', 'autre-secret')
      .update(JSON.stringify(payload))
      .digest('hex')
    expect((await postKkiapayWebhook(payload, foreignHmac)).status).toBe(401)
    expect(await kkiapayCalls(tx)).toBe(0) // rien n'a été vérifié pour un appel non authentifié
    expect((await donation(donationId)).status).toBe('pending')

    const malformed = await fetch(`${BASE_URL}/api/webhooks/kkiapay`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-kkiapay-secret': TEST_ENV.kkiapay.webhookSecret,
      },
      body: '{"transactionId":',
    })
    expect(malformed.status).toBe(400)
    expect((await postKkiapayWebhook({ partnerId })).status).toBe(400)

    // Authentifié, mais le corps prétend un succès que l'API Kkiapay dément : c'est l'API qui fait foi.
    const lie = txId('tx-mensonge')
    await setKkiapayTransaction(lie, {
      status: 'FAILED',
      amount: amountXof,
      partnerId,
      failureCode: 'PAYMENT_DECLINED',
    })
    expect(
      (
        await postKkiapayWebhook({
          transactionId: lie,
          partnerId,
          isPaymentSucces: true,
          amount: amountXof,
        })
      ).status
    ).toBe(200)
    expect((await donation(donationId)).status).not.toBe('completed')

    // Forme HMAC-SHA256 du corps (hexadécimal) avec le bon secret : acceptée.
    const body = JSON.stringify({ transactionId: tx })
    const hmac = crypto
      .createHmac('sha256', TEST_ENV.kkiapay.webhookSecret)
      .update(body)
      .digest('hex')
    const signed = await fetch(`${BASE_URL}/api/webhooks/kkiapay`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-kkiapay-secret': hmac },
      body,
    })
    expect(signed.status).toBe(200)
    expect((await donation(donationId)).status).toBe('completed')
  })

  it('6. montant incorrect : jamais validé, paiement signalé pour examen', async () => {
    const browserCase = await startKkiapayDonation()
    const low = txId('tx-montant-nav')
    await setKkiapayTransaction(low, {
      status: 'SUCCESS',
      amount: browserCase.amountXof - 1,
      partnerId: browserCase.partnerId,
    })
    expect(
      (
        await browserCase.client.post('/api/donate/verify-kkiapay', {
          donationId: browserCase.donationId,
          transactionId: low,
        })
      ).status
    ).toBe(400)
    expect((await donation(browserCase.donationId)).status).toBe('pending')

    const webhookCase = await startKkiapayDonation()
    const high = txId('tx-montant-hook')
    await setKkiapayTransaction(high, {
      status: 'SUCCESS',
      amount: webhookCase.amountXof + 500,
      partnerId: webhookCase.partnerId,
    })
    expect((await postKkiapayWebhook({ transactionId: high })).status).toBe(200)
    expect((await donation(webhookCase.donationId)).status).toBe('pending')
    const attempt = await attemptByReference(webhookCase.partnerId)
    expect(attempt).toMatchObject({ status: 'needs_review', failureReason: 'amount_mismatch' })
  })

  it("7. transaction d'une autre opération : refusée, et l'opération d'origine reste confirmable", async () => {
    const owner = await startKkiapayDonation()
    const other = await startKkiapayDonation()
    const tx = txId('tx-autre')
    await setKkiapayTransaction(tx, {
      status: 'SUCCESS',
      amount: owner.amountXof,
      partnerId: owner.partnerId,
    })

    const stolen = await other.client.post('/api/donate/verify-kkiapay', {
      donationId: other.donationId,
      transactionId: tx,
    })
    expect(stolen.status).toBe(400)
    expect((await donation(other.donationId)).status).toBe('pending')
    expect(
      await events((await attemptByReference(other.partnerId)).id, 'foreign_transaction')
    ).toHaveLength(1)

    // Même transaction présentée pour un billet : refusée aussi.
    const event = await paidEvent(10) // même montant en XOF que le don de 10 €
    const registration = await new ApiClient().post(`/api/events/${event.id}/register`, {
      name: 'Tiers',
      email: uniqueEmail('tiers'),
      paymentProvider: 'kkiapay',
    })
    expect(
      (
        await new ApiClient().post(`/api/events/${event.id}/verify`, {
          provider: 'kkiapay',
          attendeeId: registration.body.attendeeId,
          transactionId: tx,
        })
      ).status
    ).toBe(400)

    expect((await postKkiapayWebhook({ transactionId: tx })).status).toBe(200)
    expect((await donation(owner.donationId)).status).toBe('completed')
    expect((await donation(other.donationId)).status).toBe('pending')
  })

  it('8. paiement annulé (widget fermé sans payer) : la tentative expire, le don passe en échec', async () => {
    const { donationId, partnerId } = await startKkiapayDonation()
    const attempt = await attemptByReference(partnerId)
    await age(attempt.id, 3 * 3600_000)

    const report = await reconcile()
    expect(report.expired).toBeGreaterThanOrEqual(1)
    expect(await attemptByReference(partnerId)).toMatchObject({
      status: 'expired',
      failureReason: 'no_payment_received',
    })
    expect((await donation(donationId)).status).toBe('failed')
  })

  it('9. paiement échoué puis réussi au second essai dans le même widget', async () => {
    const { client, donationId, amountXof, partnerId } = await startKkiapayDonation()
    const refused = txId('tx-refuse')
    await setKkiapayTransaction(refused, {
      status: 'FAILED',
      amount: amountXof,
      partnerId,
      failureCode: 'INSUFFICIENT_FUND',
    })
    expect(
      (await postKkiapayWebhook({ transactionId: refused, event: 'transaction.failed' })).status
    ).toBe(200)
    expect(await attemptByReference(partnerId)).toMatchObject({
      status: 'failed',
      failureReason: 'kkiapay_failed:INSUFFICIENT_FUND',
    })
    expect((await donation(donationId)).status).toBe('failed')
    expect(
      (await client.post('/api/donate/verify-kkiapay', { donationId, transactionId: refused }))
        .status
    ).toBe(402)

    const retry = txId('tx-second-essai')
    await setKkiapayTransaction(retry, { status: 'SUCCESS', amount: amountXof, partnerId })
    expect((await postKkiapayWebhook({ transactionId: retry })).status).toBe(200)
    expect(await attemptByReference(partnerId)).toMatchObject({
      status: 'succeeded',
      providerReference: retry,
    })
    expect((await donation(donationId)).status).toBe('completed')
  })

  it("10. paiement toujours en attente chez l'opérateur : revérifié jusqu'à confirmation", async () => {
    const { client, donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-en-cours')
    await setKkiapayTransaction(tx, { status: 'PENDING', amount: amountXof, partnerId })

    expect(
      (await client.post('/api/donate/verify-kkiapay', { donationId, transactionId: tx })).body
    ).toEqual({ success: true, status: 'pending' })
    let attempt = await attemptByReference(partnerId)
    expect(attempt.status).toBe('pending')
    expect(attempt.nextCheckAt).not.toBeNull()
    expect(attempt.checkCount).toBe(1)

    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })
    await makeDue(attempt.id)
    await reconcile()
    attempt = await attemptByReference(partnerId)
    expect(attempt.status).toBe('succeeded')
    expect((await donation(donationId)).status).toBe('completed')
  })

  it("11. Kkiapay temporairement indisponible : rien n'est conclu, le rapprochement termine ensuite", async () => {
    const withPartner = await startKkiapayDonation()
    const withoutPartner = await startKkiapayDonation()
    const tx1 = txId('tx-panne-1')
    const tx2 = txId('tx-panne-2')
    await setKkiapayTransaction(tx1, {
      status: 'SUCCESS',
      amount: withPartner.amountXof,
      partnerId: withPartner.partnerId,
    })
    await setKkiapayTransaction(tx2, {
      status: 'SUCCESS',
      amount: withoutPartner.amountXof,
      partnerId: withoutPartner.partnerId,
    })

    await setKkiapayOutage(true)
    try {
      expect(
        (await postKkiapayWebhook({ transactionId: tx1, partnerId: withPartner.partnerId })).status
      ).toBe(200)
      expect((await postKkiapayWebhook({ transactionId: tx2 })).status).toBe(200)
      const browser = await withPartner.client.post('/api/donate/verify-kkiapay', {
        donationId: withPartner.donationId,
        transactionId: tx1,
      })
      expect(browser.body).toEqual({ success: true, status: 'pending' })
      expect((await donation(withPartner.donationId)).status).toBe('pending')
      const attempt = await attemptByReference(withPartner.partnerId)
      expect(attempt.status).toBe('pending')
      expect(attempt.nextCheckAt).not.toBeNull()
    } finally {
      await setKkiapayOutage(false)
    }

    await makeDue((await attemptByReference(withPartner.partnerId)).id)
    // Webhook sans partnerId reçu pendant la panne : repris par le rapprochement après le délai de grâce.
    await db
      .update(schema.paymentEvents)
      .set({ createdAt: new Date(Date.now() - 5 * 60_000) })
      .where(
        and(
          eq(schema.paymentEvents.providerReference, tx2),
          eq(schema.paymentEvents.type, 'webhook_received')
        )
      )
    await reconcile()
    expect((await donation(withPartner.donationId)).status).toBe('completed')
    expect((await donation(withoutPartner.donationId)).status).toBe('completed')
  })

  it("12. redémarrage du serveur pendant le traitement d'un webhook : repris par le rapprochement", async () => {
    const { donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-redemarrage')
    // L'API Kkiapay répond lentement : le serveur sera tué en pleine vérification.
    await setKkiapayTransaction(tx, {
      status: 'SUCCESS',
      amount: amountXof,
      partnerId,
      delayMs: 20_000,
    })

    const port = await new Promise<number>((resolve) => {
      const probe = createServer()
      probe.listen(0, '127.0.0.1', () => {
        const { port } = probe.address() as { port: number }
        probe.close(() => resolve(port))
      })
    })
    const root = fileURLToPath(new URL('../..', import.meta.url))
    const second = spawn(process.execPath, [`${root}.output/server/index.mjs`], {
      cwd: root,
      env: {
        PATH: process.env.PATH ?? '',
        ...serverEnv(inject('paymentMockUrl')),
        PORT: String(port),
      },
      stdio: 'ignore',
    })
    const secondUrl = `http://127.0.0.1:${port}`
    try {
      for (let i = 0; i < 100; i++) {
        const ok = await fetch(`${secondUrl}/api/health`).then(
          (response) => response.ok,
          () => false
        )
        if (ok) break
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
      void postKkiapayWebhook({ transactionId: tx }, undefined, secondUrl).catch(() => undefined)
      // Réception enregistrée avant la vérification…
      for (let i = 0; i < 50; i++) {
        const [received] = await db
          .select()
          .from(schema.paymentEvents)
          .where(
            and(
              eq(schema.paymentEvents.providerReference, tx),
              eq(schema.paymentEvents.type, 'webhook_received')
            )
          )
        if (received) break
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      // … puis arrêt brutal du serveur pendant l'appel à Kkiapay.
      second.kill('SIGKILL')
      await new Promise((resolve) => second.once('exit', resolve))
    } finally {
      if (second.exitCode === null) second.kill('SIGKILL')
    }

    expect((await donation(donationId)).status).toBe('pending')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })
    await db
      .update(schema.paymentEvents)
      .set({ createdAt: new Date(Date.now() - 5 * 60_000) })
      .where(
        and(
          eq(schema.paymentEvents.providerReference, tx),
          eq(schema.paymentEvents.type, 'webhook_received')
        )
      )
    const report = await reconcile()
    expect(report.unmatchedRetried).toBeGreaterThanOrEqual(1)
    expect((await donation(donationId)).status).toBe('completed')
  }, 60_000)

  it('13. webhook, navigateur, rapprochement et vérification manuelle en même temps : un seul traitement', async () => {
    const { client, donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-simultane')
    // Première notification « en cours » : la transaction est connue et sera revérifiée.
    await setKkiapayTransaction(tx, { status: 'PENDING', amount: amountXof, partnerId })
    expect((await postKkiapayWebhook({ transactionId: tx })).status).toBe(200)
    const attempt = await attemptByReference(partnerId)
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })
    await makeDue(attempt.id)

    const results = await Promise.all([
      postKkiapayWebhook({ transactionId: tx }).then((response) => response.status),
      postKkiapayWebhook({ transactionId: tx }).then((response) => response.status),
      client
        .post('/api/donate/verify-kkiapay', { donationId, transactionId: tx })
        .then((response) => response.status),
      admin.client.post('/api/admin/payments/reconcile', {}).then((response) => response.status),
      admin.client
        .post(`/api/admin/payments/${attempt.id}/verify`, {})
        .then((response) => response.status),
    ])
    expect(results.every((status) => status === 200)).toBe(true)
    expect(await events(attempt.id, 'succeeded')).toHaveLength(1)
    expect((await attemptByReference(partnerId)).status).toBe('succeeded')
    expect((await donation(donationId)).status).toBe('completed')
  })

  it("14. réutilisation d'une transaction déjà traitée : refusée partout", async () => {
    const first = await startKkiapayDonation()
    const second = await startKkiapayDonation()
    const tx = txId('tx-reutilisee')
    await setKkiapayTransaction(tx, {
      status: 'SUCCESS',
      amount: first.amountXof,
      partnerId: first.partnerId,
    })
    expect(
      (
        await first.client.post('/api/donate/verify-kkiapay', {
          donationId: first.donationId,
          transactionId: tx,
        })
      ).status
    ).toBe(200)

    expect(
      (
        await second.client.post('/api/donate/verify-kkiapay', {
          donationId: second.donationId,
          transactionId: tx,
        })
      ).status
    ).toBe(409)
    // Webhook authentifié dont le corps désigne l'autre don : c'est la base (transaction déjà rattachée) qui fait foi.
    expect(
      (await postKkiapayWebhook({ transactionId: tx, partnerId: second.partnerId })).status
    ).toBe(200)
    expect((await donation(second.donationId)).status).toBe('pending')
    expect((await attemptByReference(second.partnerId)).providerReference).toBeNull()
  })

  it("15. paiement réussi sans retour sur le site, notifié après l'expiration de la tentative", async () => {
    const { donationId, amountXof, partnerId } = await startKkiapayDonation()
    const attempt = await attemptByReference(partnerId)
    await age(attempt.id, 3 * 3600_000)
    await reconcile()
    expect((await donation(donationId)).status).toBe('failed')

    const tx = txId('tx-tardif')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })
    expect((await postKkiapayWebhook({ transactionId: tx })).status).toBe(200)
    expect(await attemptByReference(partnerId)).toMatchObject({
      status: 'succeeded',
      providerReference: tx,
    })
    expect((await donation(donationId)).status).toBe('completed')
  })

  it('limite documentée : sans retour du navigateur ni webhook, le paiement ne peut pas être retrouvé', async () => {
    const { donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-introuvable')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })
    await age((await attemptByReference(partnerId)).id, 3 * 3600_000)
    await reconcile()
    // Kkiapay n'offre aucune recherche de transaction : la tentative expire, un humain doit vérifier.
    expect((await attemptByReference(partnerId)).status).toBe('expired')
    expect((await donation(donationId)).status).toBe('failed')
    expect(await kkiapayCalls(tx)).toBe(0)
  })

  it("une transaction annoncée seulement par le navigateur ne peut pas faire échouer le paiement d'un tiers", async () => {
    const victim = await startKkiapayDonation()
    const tx = txId('tx-echec-tiers')
    // Transaction échouée sans partnerId (impossible de prouver qu'elle concerne ce don).
    await setKkiapayTransaction(tx, { status: 'FAILED', amount: victim.amountXof })
    expect(
      (
        await new ApiClient().post('/api/donate/verify-kkiapay', {
          donationId: victim.donationId,
          transactionId: tx,
        })
      ).status
    ).toBe(402)
    expect((await attemptByReference(victim.partnerId)).status).toBe('pending')
    expect((await donation(victim.donationId)).status).toBe('pending')
  })
})

describe('Stripe : rapprochement et remboursements (§3)', () => {
  async function startStripeDonation(amount = 30) {
    const client = new ApiClient()
    const response = await client.post('/api/donate/stripe', { ...donor(), amount })
    expect(response.status).toBe(200)
    const session = await findSession((candidate) => candidate.url === response.body.url)
    return { client, session, donationId: session.client_reference_id! }
  }

  async function paidSessionObject(sessionId: string) {
    const session = await findSession((candidate) => candidate.id === sessionId)
    return {
      ...session,
      object: 'checkout.session',
      status: 'complete',
      payment_status: 'paid',
      currency: 'eur',
    }
  }

  const chargeOf = (sessionId: string) => `ch_mock${sessionId.slice(-12)}`

  async function chargeObject(sessionId: string, amount: number, amountRefunded: number) {
    return {
      id: chargeOf(sessionId),
      object: 'charge',
      amount,
      amount_refunded: amountRefunded,
      refunded: amountRefunded >= amount,
      currency: 'eur',
      payment_intent: `pi_mock${sessionId.slice(-12)}`,
    }
  }

  it("webhook perdu : le rapprochement confirme le paiement après l'expiration de la session", async () => {
    const { session, donationId } = await startStripeDonation()
    const attempt = await attemptForDonation(donationId)
    expect(attempt).toMatchObject({
      provider: 'stripe',
      status: 'pending',
      providerReference: session.id,
      amount: 3000,
      currency: 'EUR',
    })
    expect(attempt.nextCheckAt).not.toBeNull()

    await payMockSession(session.id)
    await makeDue(attempt.id)
    await reconcile()
    expect(await attemptForDonation(donationId)).toMatchObject({
      status: 'succeeded',
      providerPaymentId: `pi_mock${session.id.slice(-12)}`,
    })
    expect((await donation(donationId)).status).toBe('completed')
  })

  it('session expirée sans paiement : tentative expirée, don en échec', async () => {
    const { session, donationId } = await startStripeDonation()
    await expireMockSession(session.id)
    await makeDue((await attemptForDonation(donationId)).id)
    await reconcile()
    expect((await attemptForDonation(donationId)).status).toBe('expired')
    expect((await donation(donationId)).status).toBe('failed')
  })

  it("remboursement total d'un don : don remboursé, événements en double sans effet", async () => {
    const { session, donationId } = await startStripeDonation()
    await payMockSession(session.id)
    expect(
      (await postStripeWebhook('checkout.session.completed', await paidSessionObject(session.id)))
        .status
    ).toBe(200)
    expect((await donation(donationId)).status).toBe('completed')

    await refundMockCharge(chargeOf(session.id), 3000)
    const charge = await chargeObject(session.id, 3000, 3000)
    expect((await postStripeWebhook('charge.refunded', charge)).status).toBe(200)
    expect((await postStripeWebhook('charge.refunded', charge)).status).toBe(200)
    expect(
      (
        await postStripeWebhook('refund.created', {
          id: 're_mock1',
          object: 'refund',
          charge: charge.id,
          amount: 3000,
          status: 'succeeded',
        })
      ).status
    ).toBe(200)

    const attempt = await attemptForDonation(donationId)
    expect(attempt).toMatchObject({ status: 'refunded', amountRefunded: 3000 })
    expect((await donation(donationId)).status).toBe('refunded')
    expect(await events(attempt.id, 'refund_synced')).toHaveLength(1)
  })

  it("remboursement partiel d'un billet : le billet reste valable ; remboursement échoué : état rétabli", async () => {
    const event = await paidEvent(20)
    const client = new ApiClient()
    const registration = await client.post(`/api/events/${event.id}/register`, {
      name: 'Awa Koffi',
      email: uniqueEmail('participante'),
      paymentProvider: 'stripe',
    })
    expect(registration.status).toBe(200)
    const session = await findSession((candidate) => candidate.metadata.eventId === event.id)
    const attendeeId = session.metadata.attendeeId!
    await payMockSession(session.id)
    expect(
      (await postStripeWebhook('checkout.session.completed', await paidSessionObject(session.id)))
        .status
    ).toBe(200)
    expect((await attendee(attendeeId)).paymentStatus).toBe('paid')

    await refundMockCharge(chargeOf(session.id), 500)
    expect(
      (
        await postStripeWebhook('refund.created', {
          id: 're_mock2',
          object: 'refund',
          charge: chargeOf(session.id),
          amount: 500,
          status: 'pending',
        })
      ).status
    ).toBe(200)
    expect(await attemptForAttendee(attendeeId)).toMatchObject({
      status: 'partially_refunded',
      amountRefunded: 500,
    })
    expect((await attendee(attendeeId)).paymentStatus).toBe('paid')

    // Le remboursement échoue chez Stripe : le montant remboursé redescend, l'état précédent revient.
    await refundMockCharge(chargeOf(session.id), 0)
    expect(
      (
        await postStripeWebhook('refund.failed', {
          id: 're_mock2',
          object: 'refund',
          charge: chargeOf(session.id),
          amount: 500,
          status: 'failed',
        })
      ).status
    ).toBe(200)
    expect(await attemptForAttendee(attendeeId)).toMatchObject({
      status: 'succeeded',
      amountRefunded: 0,
    })
    expect((await attendee(attendeeId)).paymentStatus).toBe('paid')
  })

  it("remboursement total d'un billet : billet annulé, la place est libérée", async () => {
    const event = await paidEvent(20, { isLimited: true, maxAttendees: 1 })
    const registration = await new ApiClient().post(`/api/events/${event.id}/register`, {
      name: 'Awa Koffi',
      email: uniqueEmail('participante'),
      paymentProvider: 'stripe',
    })
    expect(registration.status).toBe(200)
    const session = await findSession((candidate) => candidate.metadata.eventId === event.id)
    await payMockSession(session.id)
    expect(
      (await postStripeWebhook('checkout.session.completed', await paidSessionObject(session.id)))
        .status
    ).toBe(200)
    expect(
      (
        await new ApiClient().post(`/api/events/${event.id}/register`, {
          name: 'Autre',
          email: uniqueEmail('autre'),
          paymentProvider: 'stripe',
        })
      ).status
    ).toBe(409)

    await refundMockCharge(chargeOf(session.id), 2000)
    expect(
      (await postStripeWebhook('charge.refunded', await chargeObject(session.id, 2000, 2000)))
        .status
    ).toBe(200)
    expect((await attendee(session.metadata.attendeeId!)).paymentStatus).toBe('refunded')
    expect(
      (
        await new ApiClient().post(`/api/events/${event.id}/register`, {
          name: 'Autre',
          email: uniqueEmail('autre'),
          paymentProvider: 'stripe',
        })
      ).status
    ).toBe(200)
  })

  it('événements dans le désordre : remboursement reçu avant la confirmation du paiement', async () => {
    const { session, donationId } = await startStripeDonation()
    await payMockSession(session.id)
    await refundMockCharge(chargeOf(session.id), 3000)

    expect(
      (await postStripeWebhook('charge.refunded', await chargeObject(session.id, 3000, 3000)))
        .status
    ).toBe(200)
    expect((await attemptForDonation(donationId)).status).toBe('refunded')
    expect((await donation(donationId)).status).toBe('refunded')

    // La confirmation du paiement arrive ensuite : elle ne doit pas « dé-rembourser » le don.
    expect(
      (await postStripeWebhook('checkout.session.completed', await paidSessionObject(session.id)))
        .status
    ).toBe(200)
    expect((await attemptForDonation(donationId)).status).toBe('refunded')
    expect((await donation(donationId)).status).toBe('refunded')
  })

  it("l'historique des remboursements est visible dans le suivi des paiements", async () => {
    const { session, donationId } = await startStripeDonation()
    await payMockSession(session.id)
    await postStripeWebhook('checkout.session.completed', await paidSessionObject(session.id))
    await refundMockCharge(chargeOf(session.id), 1000)
    await postStripeWebhook('charge.refunded', await chargeObject(session.id, 3000, 1000))

    const attempt = await attemptForDonation(donationId)
    const detail = await admin.client.get(`/api/admin/payments/${attempt.id}`)
    expect(detail.status).toBe(200)
    const types = (detail.body.history as Array<{ type: string }>).map((entry) => entry.type)
    expect(types).toEqual(expect.arrayContaining(['created', 'succeeded', 'refund_synced']))
    expect(detail.body.attempt).toMatchObject({
      status: 'partially_refunded',
      amountRefunded: 1000,
      target: 'Don',
    })
  })
})

describe("suivi des paiements dans l'administration (§2.5)", () => {
  it("liste les informations demandées et l'historique des vérifications", async () => {
    const { donationId, amountXof, partnerId } = await startKkiapayDonation()
    const tx = txId('tx-admin')
    await setKkiapayTransaction(tx, { status: 'SUCCESS', amount: amountXof, partnerId })
    await postKkiapayWebhook({ transactionId: tx })

    const list = await admin.client.get(`/api/admin/payments?search=${partnerId}`)
    expect(list.status).toBe(200)
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0]).toMatchObject({
      reference: partnerId,
      providerReference: tx,
      provider: 'kkiapay',
      purpose: 'donation',
      amount: amountXof,
      currency: 'XOF',
      status: 'succeeded',
    })
    for (const field of [
      'createdAt',
      'lastCheckedAt',
      'confirmedAt',
      'failureReason',
      'checkCount',
    ]) {
      expect(list.body.data[0]).toHaveProperty(field)
    }
    expect((await donation(donationId)).status).toBe('completed')

    const detail = await admin.client.get(`/api/admin/payments/${list.body.data[0].id}`)
    expect((detail.body.history as Array<{ type: string }>).map((entry) => entry.type)).toEqual(
      expect.arrayContaining(['created', 'transaction_received', 'succeeded'])
    )
    // Aucune donnée personnelle dans le journal d'audit.
    expect(JSON.stringify(detail.body.history)).not.toMatch(/@|Koffi/)
  })

  it('« Vérifier » interroge le prestataire ; aucune action ne permet de déclarer un paiement réussi', async () => {
    const { donationId, partnerId } = await startKkiapayDonation()
    const attempt = await attemptByReference(partnerId)

    const verify = await admin.client.post(`/api/admin/payments/${attempt.id}/verify`, {})
    expect(verify.status).toBe(200)
    expect(verify.body.result).toBe('no_transaction')
    expect((await donation(donationId)).status).toBe('pending')
    expect(await events(attempt.id, 'manual_check_requested')).toHaveLength(1)

    for (const method of ['patch', 'put'] as const) {
      const response = await admin.client.request(
        method.toUpperCase(),
        `/api/admin/payments/${attempt.id}`,
        { body: { status: 'succeeded' } }
      )
      expect([404, 405]).toContain(response.status)
    }
    expect((await attemptByReference(partnerId)).status).toBe('pending')
  })

  it('réservé aux administrateurs', async () => {
    const { client } = await signedIn()
    expect((await client.get('/api/admin/payments')).status).toBe(403)
    expect((await client.post('/api/admin/payments/reconcile', {})).status).toBe(403)
    expect((await new ApiClient().get('/api/admin/payments')).status).toBe(401)
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.paymentAttempts)
    expect(row!.count).toBeGreaterThan(0)
  })
})
