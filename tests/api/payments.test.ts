import crypto from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { db, schema, uniqueEmail } from './db'
import { BASE_URL } from './env'
import { declareKkiapayTransaction, findSession, payMockSession, signedWebhook } from './payments-helpers'

const donor = () => ({ firstName: 'Awa', lastName: 'Koffi', email: uniqueEmail('donatrice'), amount: 25 })

async function donation(id: string) {
  const [row] = await db.select().from(schema.donations).where(eq(schema.donations.id, id))
  return row!
}

async function startStripeDonation(amount = 25) {
  const client = new ApiClient()
  const response = await client.post('/api/donate/stripe', { ...donor(), amount })
  expect(response.status).toBe(200)
  const session = await findSession(candidate => candidate.url === response.body.url)
  return { client, session, donationId: session.client_reference_id! }
}

describe('don par carte (Stripe)', () => {
  it('le montant facturé est celui du don, en centimes', async () => {
    const { session } = await startStripeDonation(40)
    expect(session.amount_total).toBe(4000)
  })

  it('refuse les montants non entiers ou négatifs', async () => {
    for (const amount of [12.5, -10, 0]) {
      expect((await new ApiClient().post('/api/donate/stripe', { ...donor(), amount })).status).toBe(400)
    }
  })

  it('ne valide le don qu\'après paiement, une seule fois', async () => {
    const { client, session, donationId } = await startStripeDonation()
    expect((await client.post('/api/donate/verify', { sessionId: session.id })).status).toBe(402)
    expect((await donation(donationId)).status).toBe('pending')

    await payMockSession(session.id)
    const first = await client.post('/api/donate/verify', { sessionId: session.id })
    expect(first.body).toEqual({ success: true, status: 'completed' })
    const second = await client.post('/api/donate/verify', { sessionId: session.id })
    expect(second.body).toEqual({ success: true, status: 'already_completed' })
    expect(await donation(donationId)).toMatchObject({ status: 'completed', transactionId: session.id })
  })

  it('refuse un paiement d\'un montant différent', async () => {
    const { client, session, donationId } = await startStripeDonation(50)
    await payMockSession(session.id, { amount_total: 100 })
    expect((await client.post('/api/donate/verify', { sessionId: session.id })).status).toBe(400)
    expect((await donation(donationId)).status).toBe('pending')
  })
})

describe('webhook Stripe', () => {
  const post = (payload: string, signature: string) => fetch(`${BASE_URL}/api/webhooks/stripe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': signature },
    body: payload,
  })

  it('refuse une signature invalide', async () => {
    const { payload } = signedWebhook({ id: 'evt_1', type: 'checkout.session.completed', data: { object: {} } })
    const forged = signedWebhook({ id: 'evt_1' }, 'whsec_autre_secret').signature
    expect((await post(payload, forged)).status).toBe(400)
  })

  it('valide le don à la réception de checkout.session.completed', async () => {
    const { session, donationId } = await startStripeDonation(30)
    await payMockSession(session.id)
    const paid = { ...session, payment_status: 'paid', status: 'complete', currency: 'eur', amount_total: 3000 }
    const { payload, signature } = signedWebhook({ id: `evt_${crypto.randomUUID()}`, object: 'event', type: 'checkout.session.completed', data: { object: paid } })
    expect((await post(payload, signature)).status).toBe(200)
    expect((await donation(donationId)).status).toBe('completed')
  })

  it('ignore une session qui ne correspond à aucun don (pas de crédit)', async () => {
    const { session, donationId } = await startStripeDonation(30)
    const fake = { ...session, id: 'cs_test_autresession000000', payment_status: 'paid', currency: 'eur', amount_total: 3000 }
    const { payload, signature } = signedWebhook({ id: `evt_${crypto.randomUUID()}`, object: 'event', type: 'checkout.session.completed', data: { object: fake } })
    expect((await post(payload, signature)).status).toBe(200)
    expect((await donation(donationId)).status).toBe('pending')
  })
})

describe('don Mobile Money (Kkiapay)', () => {
  async function startKkiapayDonation(amount = 10) {
    const client = new ApiClient()
    const response = await client.post('/api/donate/kkiapay', { ...donor(), amount })
    expect(response.status).toBe(200)
    return { client, donationId: response.body.id as string, amountXof: response.body.amountXof as number }
  }

  it('vérifie la transaction auprès de Kkiapay avant de valider', async () => {
    const { client, donationId, amountXof } = await startKkiapayDonation()
    expect(amountXof).toBe(6560)
    await declareKkiapayTransaction('tx-kkiapay-ok', 'SUCCESS', amountXof)
    const response = await client.post('/api/donate/verify-kkiapay', { donationId, transactionId: 'tx-kkiapay-ok' })
    expect(response.body).toEqual({ success: true, status: 'completed' })
  })

  it('refuse une transaction échouée ou d\'un montant insuffisant', async () => {
    const { client, donationId, amountXof } = await startKkiapayDonation()
    await declareKkiapayTransaction('tx-kkiapay-failed', 'FAILED', amountXof)
    expect((await client.post('/api/donate/verify-kkiapay', { donationId, transactionId: 'tx-kkiapay-failed' })).status).toBe(402)
    await declareKkiapayTransaction('tx-kkiapay-low', 'SUCCESS', 100)
    expect((await client.post('/api/donate/verify-kkiapay', { donationId, transactionId: 'tx-kkiapay-low' })).status).toBe(400)
    expect((await donation(donationId)).status).toBe('pending')
  })

  it('une même transaction ne peut pas valider deux dons', async () => {
    const first = await startKkiapayDonation()
    const second = await startKkiapayDonation()
    await declareKkiapayTransaction('tx-kkiapay-shared', 'SUCCESS', first.amountXof)
    expect((await first.client.post('/api/donate/verify-kkiapay', { donationId: first.donationId, transactionId: 'tx-kkiapay-shared' })).status).toBe(200)
    expect((await second.client.post('/api/donate/verify-kkiapay', { donationId: second.donationId, transactionId: 'tx-kkiapay-shared' })).status).toBe(409)
    expect((await donation(second.donationId)).status).toBe('pending')
  })
})

describe('événement payant', () => {
  it('le prix vient de l\'événement, jamais du client, et la place est confirmée après paiement', async () => {
    const [event] = await db.insert(schema.events).values({
      title: 'Atelier CV',
      type: 'online',
      eventDate: new Date(Date.now() + 7 * 24 * 3600_000),
      isPaid: true,
      priceEur: 15,
    }).returning()
    const client = new ApiClient()
    const registration = await client.post(`/api/events/${event!.id}/register`, {
      name: 'Awa Koffi',
      email: uniqueEmail('participante'),
      paymentProvider: 'stripe',
      priceEur: 0,
      amount: 1,
    })
    expect(registration.body).toMatchObject({ success: true, status: 'pending', provider: 'stripe' })
    const session = await findSession(candidate => candidate.metadata.eventId === event!.id)
    expect(session.amount_total).toBe(1500)

    await payMockSession(session.id)
    const verify = await client.post(`/api/events/${event!.id}/verify`, { provider: 'stripe', attendeeId: session.metadata.attendeeId, sessionId: session.id })
    expect(verify.body.status).toBe('completed')
    const [attendee] = await db.select().from(schema.eventAttendees).where(eq(schema.eventAttendees.id, session.metadata.attendeeId!))
    expect(attendee?.paymentStatus).toBe('paid')
  })
})
