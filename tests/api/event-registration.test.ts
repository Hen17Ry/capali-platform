import crypto from 'node:crypto'
import Redis from 'ioredis'
import { and, eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, db, schema, signedIn, uniqueEmail } from './db'
import { TEST_ENV } from './env'
import { findSession } from './payments-helpers'
import { hashToken } from './tokens'

/**
 * P3-8 (mission 3 §7) : une inscription existante ne peut pas être écrasée ou modifiée par quelqu'un qui connaît
 * seulement l'adresse email ; reprise par un lien à usage unique envoyé à l'adresse.
 */
const redis = new Redis(TEST_ENV.redisUrl, { lazyConnect: true })

beforeAll(async () => {
  await redis.connect()
})

afterAll(() => {
  redis.disconnect()
})

async function event(overrides: Partial<typeof schema.events.$inferInsert> = {}) {
  const [row] = await db.insert(schema.events).values({
    title: `Atelier ${crypto.randomBytes(3).toString('hex')}`,
    type: 'online',
    eventDate: new Date(Date.now() + 7 * 24 * 3600_000),
    isPaid: true,
    priceEur: 20,
    ...overrides,
  }).returning()
  return row!
}

async function attendees(eventId: string, email: string) {
  return db.select().from(schema.eventAttendees)
    .where(and(eq(schema.eventAttendees.eventId, eventId), eq(schema.eventAttendees.email, email)))
}

const guest = (email: string, extra: Record<string, unknown> = {}) => ({ name: 'Awa Koffi', email, phone: '+229 01 02 03 04', paymentProvider: 'stripe', ...extra })

/** Simule l'email de reprise : jeton connu du test, empreinte stockée comme le fait le serveur. */
async function resumeToken(attendeeId: string, eventId: string, ttl = 1800) {
  const token = crypto.randomBytes(32).toString('base64url')
  await redis.set(`event-resume:${hashToken(token)}`, JSON.stringify({ attendeeId, eventId }), 'EX', ttl)
  return token
}

describe('inscription invitée : pas de modification par un tiers', () => {
  it('une inscription en attente n\'est pas écrasée ; l\'adresse reçoit un lien de reprise', async () => {
    const evt = await event()
    const email = uniqueEmail('invitee')
    expect((await new ApiClient().post(`/api/events/${evt.id}/register`, guest(email))).status).toBe(200)
    const [before] = await attendees(evt.id, email)

    const keysBefore = await redis.keys('event-resume:*')
    const intruder = await new ApiClient().post(`/api/events/${evt.id}/register`, guest(email, { name: 'Usurpateur', phone: '+33 6 00 00 00 00', paymentProvider: 'kkiapay' }))
    expect(intruder.status).toBe(202)
    expect(intruder.body.status).toBe('check_email')
    expect(JSON.stringify(intruder.body)).not.toMatch(/Awa|229|pending|attendeeId/)

    const rows = await attendees(evt.id, email)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ name: 'Awa Koffi', phone: '+229 01 02 03 04', paymentProvider: 'stripe', transactionId: before!.transactionId })
    expect(rows[0]!.registeredAt.getTime()).toBe(before!.registeredAt.getTime())

    // Un lien de reprise (empreinte seulement, 30 minutes) a été créé pour cette inscription.
    const created = (await redis.keys('event-resume:*')).filter(key => !keysBefore.includes(key))
    expect(created).toHaveLength(1)
    expect(JSON.parse((await redis.get(created[0]!))!)).toEqual({ attendeeId: before!.id, eventId: evt.id })
    const ttl = await redis.ttl(created[0]!)
    expect(ttl).toBeGreaterThan(0)
    expect(ttl).toBeLessThanOrEqual(1800)
  })

  it('inscription payée ou gratuite : même réponse, rien n\'est modifié ni révélé, pas de lien de reprise', async () => {
    const paidEvent = await event()
    const paidEmail = uniqueEmail('payee')
    const [paid] = await db.insert(schema.eventAttendees).values({ eventId: paidEvent.id, name: 'Titulaire', email: paidEmail, paymentStatus: 'paid', paymentProvider: 'stripe', amountDueEur: 20 }).returning()
    const freeEvent = await event({ isPaid: false, priceEur: 0 })
    const freeEmail = uniqueEmail('gratuit')
    await db.insert(schema.eventAttendees).values({ eventId: freeEvent.id, name: 'Titulaire', email: freeEmail, paymentStatus: 'free' })

    const keysBefore = await redis.keys('event-resume:*')
    const onPaid = await new ApiClient().post(`/api/events/${paidEvent.id}/register`, guest(paidEmail, { name: 'Tiers' }))
    const onFree = await new ApiClient().post(`/api/events/${freeEvent.id}/register`, guest(freeEmail, { name: 'Tiers' }))
    expect(onPaid.status).toBe(202)
    expect(onFree.status).toBe(202)
    expect(onPaid.body).toEqual(onFree.body)
    expect((await redis.keys('event-resume:*')).filter(key => !keysBefore.includes(key))).toHaveLength(0)
    expect((await attendees(paidEvent.id, paidEmail))[0]).toMatchObject({ id: paid!.id, name: 'Titulaire', paymentStatus: 'paid' })
    expect((await attendees(freeEvent.id, freeEmail))[0]).toMatchObject({ name: 'Titulaire', paymentStatus: 'free' })
  })

  it('le titulaire connecté (compte lié ou adresse vérifiée identique) reprend directement', async () => {
    const evt = await event()
    const { user, client } = await signedIn()
    expect((await client.post(`/api/events/${evt.id}/register`, guest(user.email))).status).toBe(200)
    const again = await client.post(`/api/events/${evt.id}/register`, guest(user.email, { name: 'Nom corrigé', paymentProvider: 'kkiapay' }))
    expect(again.status).toBe(200)
    expect(again.body).toMatchObject({ status: 'pending', provider: 'kkiapay' })
    expect((await attendees(evt.id, user.email))[0]).toMatchObject({ name: 'Nom corrigé', paymentProvider: 'kkiapay', userId: user.id })

    // Inscription faite en invité, reprise depuis le compte dont l'adresse vérifiée est la même.
    const guestEvent = await event()
    const owner = await signedIn()
    await new ApiClient().post(`/api/events/${guestEvent.id}/register`, guest(owner.user.email))
    const resumed = await owner.client.post(`/api/events/${guestEvent.id}/register`, guest(owner.user.email, { paymentProvider: 'kkiapay' }))
    expect(resumed.status).toBe(200)
    expect((await attendees(guestEvent.id, owner.user.email))[0]).toMatchObject({ paymentProvider: 'kkiapay', userId: owner.user.id })
  })

  it('un compte à l\'adresse non vérifiée n\'est pas considéré comme titulaire', async () => {
    const evt = await event()
    const user = await createUser({ emailVerifiedAt: null })
    const client = new ApiClient()
    await client.login(user.email)
    await new ApiClient().post(`/api/events/${evt.id}/register`, guest(user.email))
    const attempt = await client.post(`/api/events/${evt.id}/register`, guest(user.email, { name: 'Autre nom' }))
    expect(attempt.status).toBe(202)
    expect((await attendees(evt.id, user.email))[0]!.name).toBe('Awa Koffi')
  })

  it('double inscription simultanée : une seule inscription, aucune écrasée', async () => {
    const evt = await event()
    const email = uniqueEmail('double')
    const responses = await Promise.all([1, 2, 3].map(index => new ApiClient().post(`/api/events/${evt.id}/register`, guest(email, { name: `Demande ${index}` }))))
    expect(responses.map(response => response.status).sort()).toEqual([200, 202, 202])
    expect(await attendees(evt.id, email)).toHaveLength(1)
  })

  it('limite le nombre de demandes pour une même adresse et un même événement', async () => {
    const evt = await event()
    const email = uniqueEmail('insistant')
    const statuses: number[] = []
    for (let i = 0; i < 6; i++) statuses.push((await new ApiClient().post(`/api/events/${evt.id}/register`, guest(email))).status)
    expect(statuses.at(-1)).toBe(429)
  })
})

describe('lien de reprise', () => {
  it('reprend le paiement sans modifier les coordonnées, une seule fois', async () => {
    const evt = await event()
    const email = uniqueEmail('reprise')
    await new ApiClient().post(`/api/events/${evt.id}/register`, guest(email, { paymentProvider: 'kkiapay' }))
    const [attendee] = await attendees(evt.id, email)
    const token = await resumeToken(attendee!.id, evt.id)

    const resumed = await new ApiClient().post(`/api/events/${evt.id}/resume`, { token, paymentProvider: 'stripe', name: 'Ignoré' })
    expect(resumed.status).toBe(200)
    expect(resumed.body).toMatchObject({ status: 'pending', provider: 'stripe' })
    expect((await attendees(evt.id, email))[0]).toMatchObject({ name: 'Awa Koffi', paymentProvider: 'stripe' })

    expect((await new ApiClient().post(`/api/events/${evt.id}/resume`, { token, paymentProvider: 'stripe' })).status).toBe(400)
  })

  it('usage unique même en cas de requêtes simultanées', async () => {
    const evt = await event()
    const email = uniqueEmail('simultane')
    await new ApiClient().post(`/api/events/${evt.id}/register`, guest(email))
    const [attendee] = await attendees(evt.id, email)
    const token = await resumeToken(attendee!.id, evt.id)
    const statuses = (await Promise.all([1, 2, 3].map(() => new ApiClient().post(`/api/events/${evt.id}/resume`, { token, paymentProvider: 'kkiapay' })))).map(response => response.status)
    expect(statuses.sort()).toEqual([200, 400, 400])
  })

  it('refuse un jeton expiré, inventé ou prévu pour un autre événement', async () => {
    const evt = await event()
    const other = await event()
    const email = uniqueEmail('jeton')
    await new ApiClient().post(`/api/events/${evt.id}/register`, guest(email))
    const [attendee] = await attendees(evt.id, email)

    const forOther = await resumeToken(attendee!.id, evt.id)
    expect((await new ApiClient().post(`/api/events/${other.id}/resume`, { token: forOther, paymentProvider: 'stripe' })).status).toBe(400)
    const expiring = await resumeToken(attendee!.id, evt.id, 1)
    await new Promise(resolve => setTimeout(resolve, 1500))
    expect((await new ApiClient().post(`/api/events/${evt.id}/resume`, { token: expiring, paymentProvider: 'stripe' })).status).toBe(400)
    expect((await new ApiClient().post(`/api/events/${evt.id}/resume`, { token: crypto.randomBytes(32).toString('base64url'), paymentProvider: 'stripe' })).status).toBe(400)
  })

  it('inscription déjà réglée : rien à reprendre', async () => {
    const evt = await event()
    const [paid] = await db.insert(schema.eventAttendees).values({ eventId: evt.id, name: 'Titulaire', email: uniqueEmail('regle'), paymentStatus: 'paid', paymentProvider: 'stripe', amountDueEur: 20 }).returning()
    const token = await resumeToken(paid!.id, evt.id)
    const response = await new ApiClient().post(`/api/events/${evt.id}/resume`, { token, paymentProvider: 'stripe' })
    expect(response.body).toEqual({ success: true, status: 'already_registered' })
    expect((await attendees(evt.id, paid!.email))[0]!.paymentStatus).toBe('paid')
  })
})

describe('état des inscriptions affiché aux visiteurs (§4.5)', () => {
  it('liste et fiche indiquent ouvert, complet, clos ou terminé, avec les places restantes', async () => {
    const open = await event({ isPaid: false, priceEur: 0, isLimited: true, maxAttendees: 3 })
    const full = await event({ isPaid: false, priceEur: 0, isLimited: true, maxAttendees: 1 })
    const closed = await event({ registrationDeadline: new Date(Date.now() - 3600_000) })
    const past = await event({ eventDate: new Date(Date.now() - 24 * 3600_000) })
    await db.insert(schema.eventAttendees).values([
      { eventId: open.id, name: 'Inscrite', email: uniqueEmail('seat'), paymentStatus: 'free' },
      { eventId: full.id, name: 'Inscrit', email: uniqueEmail('seat'), paymentStatus: 'free' },
      // Paiement abandonné depuis longtemps : ne réserve plus de place.
      { eventId: open.id, name: 'Ancien', email: uniqueEmail('seat'), paymentStatus: 'pending', registeredAt: new Date(Date.now() - 24 * 3600_000) },
    ])

    const list = await new ApiClient().get('/api/events')
    expect(list.status).toBe(200)
    const byId = new Map((list.body.data as Array<{ id: string, registration: unknown }>).map(row => [row.id, row.registration]))
    expect(byId.get(open.id)).toEqual({ status: 'open', seatsLeft: 2 })
    expect(byId.get(full.id)).toEqual({ status: 'full', seatsLeft: 0 })
    expect(byId.get(closed.id)).toEqual({ status: 'closed', seatsLeft: null })
    expect(byId.get(past.id)).toMatchObject({ status: 'past' })
    // La jauge n'est pas exposée en tant que telle, seulement les places restantes.
    expect(JSON.stringify(list.body)).not.toMatch(/maxAttendees|createdBy/)

    const detail = await new ApiClient().get(`/api/events/${full.id}`)
    expect(detail.body.data.registration).toEqual({ status: 'full', seatsLeft: 0 })

    // Le serveur applique la même règle que celle affichée.
    const refused = await new ApiClient().post(`/api/events/${full.id}/register`, { name: 'Tard', email: uniqueEmail('late') })
    expect(refused.status).toBe(409)
  })

  it('le retour de paiement Stripe ramène à la page dans la langue du visiteur', async () => {
    const evt = await event()
    const english = new ApiClient()
    english.setCookie('i18n_redirected', 'en')
    const email = uniqueEmail('english')
    expect((await english.post(`/api/events/${evt.id}/register`, guest(email))).status).toBe(200)
    const [attendee] = await attendees(evt.id, email)
    const session = await findSession(candidate => candidate.client_reference_id === attendee!.id)
    expect(new URL(session.success_url.replace('{CHECKOUT_SESSION_ID}', 'x')).pathname).toBe(`/en/events/${evt.id}`)
    expect(new URL(session.cancel_url).pathname).toBe(`/en/events/${evt.id}`)

    const french = uniqueEmail('french')
    expect((await new ApiClient().post(`/api/events/${evt.id}/register`, guest(french))).status).toBe(200)
    const [frAttendee] = await attendees(evt.id, french)
    const frSession = await findSession(candidate => candidate.client_reference_id === frAttendee!.id)
    expect(new URL(frSession.cancel_url).pathname).toBe(`/events/${evt.id}`)
  })
})

describe('moyens de paiement publics', () => {
  it('indique seulement la présence des moyens configurés, sans aucune clé', async () => {
    const res = await new ApiClient().get('/api/public/payment-methods')
    expect(res.status).toBe(200)
    expect(Object.keys(res.body.data).sort()).toEqual(['kkiapay', 'kkiapaySandbox', 'stripe'])
    expect(res.body.data.stripe).toBe(true)
    expect(JSON.stringify(res.body)).not.toMatch(/sk_|pk_|secret|key/i)
  })
})
