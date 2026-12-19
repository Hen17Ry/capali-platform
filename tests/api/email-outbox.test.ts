import crypto from 'node:crypto'
import { and, eq, like } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, db, schema, signedIn, uniqueEmail } from './db'
import { findSession, payMockSession } from './payments-helpers'
import { startSecondaryServer, type SecondaryServer } from './secondary-server'

/**
 * P3-11 : file d'envoi durable. Instance de test reliée au simulateur Resend (pannes, clé d'idempotence) ;
 * aucun email réel n'est envoyé.
 */
const mockUrl = () => inject('paymentMockUrl')
let server: SecondaryServer
let admin: ApiClient

interface SentEmail { id: string, to: string[], subject: string, idempotencyKey: string | null }
const sentEmails = async (): Promise<SentEmail[]> => (await fetch(`${mockUrl()}/__mock/resend`)).json() as Promise<SentEmail[]>
const injectFailures = (failures: Array<{ status: number, name: string }>) =>
  fetch(`${mockUrl()}/__mock/resend/failures`, { method: 'POST', body: JSON.stringify(failures) })
const processNow = () => admin.post('/api/admin/emails/process', {})

async function outboxRow(id: string) {
  const [row] = await db.select().from(schema.emailOutbox).where(eq(schema.emailOutbox.id, id))
  return row!
}

/** Email en file, dû avant tous les autres (il est réservé le premier). */
async function queued(overrides: Partial<typeof schema.emailOutbox.$inferInsert> = {}) {
  const [row] = await db.insert(schema.emailOutbox).values({
    template: 'adminAlert',
    recipient: uniqueEmail('file'),
    params: { title: 'Alerte de test', message: 'Contenu' },
    nextAttemptAt: new Date('2000-01-01T00:00:00Z'),
    ...overrides,
  }).returning()
  return row!
}

const makeDue = (id: string) => db.update(schema.emailOutbox).set({ nextAttemptAt: new Date('2000-01-01T00:00:00Z') }).where(eq(schema.emailOutbox.id, id))
const sentTo = async (address: string) => (await sentEmails()).filter(email => email.to.includes(address))

beforeAll(async () => {
  server = await startSecondaryServer({ NUXT_RESEND_API_KEY: 're_test_capali_outbox', RESEND_BASE_URL: mockUrl() })
  const account = await createUser({ isAdmin: true, status: 'installed' })
  admin = new ApiClient(server.url)
  await admin.login(account.email)
}, 60_000)

afterAll(async () => {
  await server?.stop()
})

describe('file d\'envoi des emails', () => {
  it('erreurs temporaires : nouvel essai avec délai croissant, envoyé une seule fois après accusé de réception', async () => {
    const row = await queued()
    await injectFailures([{ status: 503, name: 'service_unavailable' }])
    expect((await processNow()).status).toBe(200)
    let state = await outboxRow(row.id)
    expect(state).toMatchObject({ status: 'pending', attempts: 1, providerId: null })
    expect(state.lastError).toContain('service_unavailable')
    const firstDelay = state.nextAttemptAt.getTime() - Date.now()
    expect(firstDelay).toBeGreaterThan(30_000)
    expect(firstDelay).toBeLessThanOrEqual(60_000)
    expect(await sentTo(row.recipient)).toHaveLength(0)

    await makeDue(row.id)
    await injectFailures([{ status: 429, name: 'rate_limit_exceeded' }])
    await processNow()
    state = await outboxRow(row.id)
    expect(state).toMatchObject({ status: 'pending', attempts: 2 })
    expect(state.nextAttemptAt.getTime() - Date.now()).toBeGreaterThan(90_000)

    await makeDue(row.id)
    await processNow()
    state = await outboxRow(row.id)
    expect(state).toMatchObject({ status: 'sent', attempts: 3, lastError: null })
    const delivered = await sentTo(row.recipient)
    expect(delivered).toHaveLength(1)
    expect(delivered[0]).toMatchObject({ id: state.providerId, idempotencyKey: `capali-outbox-${row.id}` })
  })

  it('erreur définitive : échec immédiat, visible (adresse masquée) et renvoyable par un administrateur', async () => {
    const row = await queued()
    await injectFailures([{ status: 422, name: 'validation_error' }])
    await processNow()
    expect(await outboxRow(row.id)).toMatchObject({ status: 'failed', attempts: 1 })

    const overview = await admin.get('/api/admin/emails')
    expect(overview.status).toBe(200)
    const listed = overview.body.problems.find((problem: { id: string }) => problem.id === row.id)
    expect(listed).toMatchObject({ status: 'failed', template: 'adminAlert' })
    expect(listed.recipient).not.toBe(row.recipient)
    expect(listed.recipient).toMatch(/\*\*\*@/)
    expect(JSON.stringify(overview.body)).not.toContain(row.recipient)

    expect((await admin.post(`/api/admin/emails/${row.id}/retry`, {})).status).toBe(200)
    for (let i = 0; i < 50 && (await outboxRow(row.id)).status !== 'sent'; i++) await new Promise(resolve => setTimeout(resolve, 100))
    expect(await outboxRow(row.id)).toMatchObject({ status: 'sent' })
    expect(await sentTo(row.recipient)).toHaveLength(1)
    expect((await admin.post(`/api/admin/emails/${row.id}/retry`, {})).status).toBe(409)
  })

  it('nombre d\'essais plafonné', async () => {
    const row = await queued({ attempts: 7 })
    await injectFailures([{ status: 500, name: 'application_error' }])
    await processNow()
    expect(await outboxRow(row.id)).toMatchObject({ status: 'failed', attempts: 8 })
    expect(await sentTo(row.recipient)).toHaveLength(0)
  })

  it('envoi interrompu par un arrêt du serveur : repris sans double envoi', async () => {
    // Le serveur s'est arrêté après l'acceptation par Resend, avant d'enregistrer le résultat.
    const interrupted = await queued({ status: 'sending', attempts: 1, lockedUntil: new Date(Date.now() - 60_000) })
    await fetch(`${mockUrl()}/__mock/resend/accepted`, { method: 'POST', body: JSON.stringify({ idempotencyKey: `capali-outbox-${interrupted.id}` }) })
    // Envoi encore en cours sur une autre instance : pas touché.
    const inProgress = await queued({ status: 'sending', attempts: 1, lockedUntil: new Date(Date.now() + 5 * 60_000) })

    await processNow()
    const resumed = await outboxRow(interrupted.id)
    expect(resumed).toMatchObject({ status: 'sent', attempts: 2 })
    expect(resumed.providerId).toMatch(/^re_mock_/)
    expect(await sentTo(interrupted.recipient)).toHaveLength(0)
    expect(await outboxRow(inProgress.id)).toMatchObject({ status: 'sending', attempts: 1 })
  })

  it('rappels 48 h avant : inscrits confirmés seulement, une fois par adresse, jamais en double', async () => {
    const [evt] = await db.insert(schema.events).values({
      title: `Atelier rappel ${crypto.randomBytes(3).toString('hex')}`,
      type: 'online',
      eventDate: new Date(Date.now() + 48 * 3600_000),
    }).returning()
    const paid = uniqueEmail('rappel-paye')
    const free = uniqueEmail('rappel-gratuit')
    const pending = uniqueEmail('rappel-attente')
    const member = await createUser()
    const pendingMember = await createUser()
    await db.insert(schema.eventAttendees).values([
      { eventId: evt!.id, name: 'Payé', email: paid, paymentStatus: 'paid' },
      { eventId: evt!.id, name: 'Gratuit', email: free, paymentStatus: 'free' },
      { eventId: evt!.id, name: 'En attente', email: pending, paymentStatus: 'pending' },
      { eventId: evt!.id, userId: member.id, name: member.name, email: member.email, paymentStatus: 'free' },
      { eventId: evt!.id, userId: pendingMember.id, name: pendingMember.name, email: pendingMember.email, paymentStatus: 'pending' },
    ])
    const reminders = (userId: string) => db.select().from(schema.notifications)
      .where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.type, 'event_reminder')))

    const first = await processNow()
    expect(first.body.remindersQueued).toBeGreaterThanOrEqual(3)
    const rows = await db.select().from(schema.emailOutbox).where(like(schema.emailOutbox.dedupeKey, `event-reminder:${evt!.id}:%`))
    expect(rows.map(row => row.recipient).sort()).toEqual([paid, free, member.email].sort())
    expect(rows.every(row => row.status === 'sent')).toBe(true)
    expect(await sentTo(paid)).toHaveLength(1)
    expect(await sentTo(pending)).toHaveLength(0)
    // Cloche : le membre inscrit est prévenu, avec un lien vers l'événement ; pas celui dont le paiement est en attente.
    const [notification] = await reminders(member.id)
    expect(notification?.payload).toEqual({ link: `/events/${evt!.id}`, params: { title: evt!.title } })
    expect(await reminders(pendingMember.id)).toHaveLength(0)

    await processNow()
    expect(await db.select().from(schema.emailOutbox).where(like(schema.emailOutbox.dedupeKey, `event-reminder:${evt!.id}:%`))).toHaveLength(3)
    expect(await sentTo(paid)).toHaveLength(1)
    expect(await reminders(member.id)).toHaveLength(1)
  })

  it('confirmation de paiement mise en file une seule fois (reçu et alerte de l\'équipe)', async () => {
    const donor = { firstName: 'Awa', lastName: 'Koffi', email: uniqueEmail('recu'), amount: 25 }
    const client = new ApiClient(server.url)
    const started = await client.post('/api/donate/stripe', donor)
    expect(started.status).toBe(200)
    const session = await findSession(candidate => candidate.url === started.body.url)
    await payMockSession(session.id)
    expect((await client.post('/api/donate/verify', { sessionId: session.id })).status).toBe(200)
    expect((await client.post('/api/donate/verify', { sessionId: session.id })).status).toBe(200)

    const rows = await db.select().from(schema.emailOutbox).where(like(schema.emailOutbox.dedupeKey, `payment-confirmation:donation:${session.client_reference_id}:%`))
    expect(rows.map(row => row.template).sort()).toEqual(['adminAlert', 'donationConfirmation'])
    for (let i = 0; i < 50 && (await sentTo(donor.email)).length === 0; i++) await new Promise(resolve => setTimeout(resolve, 100))
    expect(await sentTo(donor.email)).toHaveLength(1)
  })

  it('diagnostic réservé aux administrateurs', async () => {
    const { client } = await signedIn()
    expect((await client.get('/api/admin/emails')).status).toBe(403)
    expect((await client.post('/api/admin/emails/process', {})).status).toBe(403)
    expect((await new ApiClient().get('/api/admin/emails')).status).toBe(401)
  })
})
