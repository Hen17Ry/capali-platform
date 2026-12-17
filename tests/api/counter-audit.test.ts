/**
 * Tests de non-régression du contre-audit (docs/qa/COUNTER_AUDIT.md) : un bloc par constat CA-xx.
 * Chaque test a d'abord été écrit pour reproduire le défaut (échec), puis la correction l'a fait passer.
 */
import Redis from 'ioredis'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import {
  createMentor,
  createUser,
  db,
  MENTORSHIP_MESSAGE,
  schema,
  signedIn,
  signedInAdmin,
  TEST_PASSWORD,
  uniqueEmail,
} from './db'
import { BASE_URL, TEST_ENV } from './env'
import { declareKkiapayTransaction, findSession, payMockSession } from './payments-helpers'
import { hashToken } from './tokens'

const redis = new Redis(TEST_ENV.redisUrl, { lazyConnect: true })
afterAll(() => redis.disconnect())

const PNG = new Uint8Array([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a,
  ...new Array(32).fill(0x30),
])

async function createEvent(title = 'Atelier logement') {
  const [evt] = await db
    .insert(schema.events)
    .values({
      title,
      type: 'france',
      city: 'Lyon',
      eventDate: new Date(Date.now() + 30 * 86_400_000),
    })
    .returning()
  return evt!
}

async function acceptedMentorship(menteeId: string, mentorId: string) {
  const [row] = await db
    .insert(schema.mentorshipRequests)
    .values({
      menteeId,
      mentorId,
      message: 'Demande de test acceptée pour la messagerie.',
      status: 'accepted',
      expiresAt: new Date(Date.now() + 86_400_000),
    })
    .returning()
  return row!
}

/** WebSocket ouvert avec le cookie de session du client (comme le navigateur). */
async function openSocket(client: ApiClient): Promise<WebSocket> {
  const socket = new WebSocket(`${BASE_URL.replace(/^http/, 'ws')}/ws`, {
    headers: { cookie: `capali_session=${client.cookie('capali_session')}`, origin: BASE_URL },
  } as unknown as string[])
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve()
    socket.onerror = () => reject(new Error('WebSocket refusé'))
  })
  return socket
}

function closeCode(socket: WebSocket, timeoutMs = 5000): Promise<number | 'open'> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve('open'), timeoutMs)
    socket.onclose = (event) => {
      clearTimeout(timer)
      resolve(event.code)
    }
  })
}

async function setResetToken(userId: string, token: string) {
  await db
    .update(schema.users)
    .set({
      resetPasswordToken: hashToken(token),
      resetPasswordExpires: new Date(Date.now() + 3600_000),
    })
    .where(eq(schema.users.id, userId))
}

describe('CA-01 · garde administrateur et CSRF appliquées au chemin décodé', () => {
  it.each([
    '/api/%61dmin/stats',
    '/api/%61dmin/users',
    '/%61pi/admin/stats',
    '/%61pi/%61dmin/donations',
  ])('refuse %s à un visiteur', async (path) => {
    expect((await new ApiClient().get(path)).status).toBe(401)
  })

  it('refuse aussi un membre connecté', async () => {
    const { client } = await signedIn()
    expect((await client.get('/api/%61dmin/users')).status).toBe(403)
  })

  it('aucune modification anonyme par un chemin encodé', async () => {
    const evt = await createEvent("Titre d'origine")
    const response = await new ApiClient().patch(`/api/%61dmin/events/${evt.id}`, {
      title: 'Modifié sans compte',
    })
    expect(response.status).toBe(401)
    const [after] = await db.select().from(schema.events).where(eq(schema.events.id, evt.id))
    expect(after?.title).toBe("Titre d'origine")
  })

  it("la protection CSRF s'applique aux chemins encodés", async () => {
    const response = await new ApiClient().post(
      '/%61pi/auth/login',
      { email: uniqueEmail(), password: 'x' },
      { csrf: false }
    )
    expect(response.status).toBe(403)
    expect(response.body.data.code).toBe('CSRF_INVALID')
  })

  it("les routes d'administration restent accessibles aux administrateurs", async () => {
    const { client } = await signedInAdmin()
    expect((await client.get('/api/admin/stats')).status).toBe(200)
    expect((await client.get('/api/%61dmin/stats')).status).toBe(200)
  })
})

describe('CA-02 · export RGPD : rien de ce qui est rattaché à une adresse non confirmée', () => {
  async function guestData(email: string) {
    const evt = await createEvent()
    await db
      .insert(schema.donations)
      .values({
        firstName: 'Awa',
        lastName: 'Koffi',
        email,
        amount: 25,
        method: 'stripe',
        status: 'completed',
      })
    await db
      .insert(schema.eventAttendees)
      .values({
        eventId: evt.id,
        name: 'Awa Koffi',
        email,
        phone: '+22900000000',
        paymentStatus: 'free',
      })
    await db.insert(schema.newsletterSubscribers).values({ email, source: 'footer' })
  }

  it("n'exporte pas les dons, inscriptions et abonnement d'un invité vers un compte non confirmé", async () => {
    const email = uniqueEmail('donatrice')
    await guestData(email)
    const { client } = await signedIn({ email, emailVerifiedAt: null })

    const exported = await client.get('/api/user/export')
    expect(exported.status).toBe(200)
    expect(exported.body.donations).toEqual([])
    expect(exported.body.eventRegistrations).toEqual([])
    expect(exported.body.newsletter).toBeNull()
    expect(JSON.stringify(exported.body)).not.toContain('+22900000000')
  })

  it("les exporte une fois l'adresse confirmée", async () => {
    const email = uniqueEmail('donatrice')
    await guestData(email)
    const { client } = await signedIn({ email })

    const exported = await client.get('/api/user/export')
    expect(exported.body.donations).toHaveLength(1)
    expect(exported.body.eventRegistrations).toHaveLength(1)
    expect(exported.body.newsletter).not.toBeNull()
  })

  it("la suppression d'un compte non confirmé ne désabonne pas le vrai titulaire de l'adresse", async () => {
    const email = uniqueEmail('lectrice')
    await db.insert(schema.newsletterSubscribers).values({ email, source: 'footer' })
    const { client } = await signedIn({ email, emailVerifiedAt: null })

    expect(
      (
        await client.post('/api/user/delete-account', {
          password: TEST_PASSWORD,
          confirmation: 'SUPPRIMER',
        })
      ).status
    ).toBe(200)
    const subscribers = await db
      .select()
      .from(schema.newsletterSubscribers)
      .where(eq(schema.newsletterSubscribers.email, email))
    expect(subscribers).toHaveLength(1)
  })
})

describe('CA-03 · les WebSocket suivent la révocation des sessions', () => {
  it('le changement de mot de passe ferme les WebSocket déjà ouverts', async () => {
    const { user, client } = await signedIn()
    const socket = await openSocket(client)
    const closing = closeCode(socket)

    const token = 'jeton-contre-audit-websocket-0123456789'
    await setResetToken(user.id, token)
    expect(
      (
        await new ApiClient().post('/api/auth/reset-password', {
          token,
          newPassword: 'nouveau-mot-de-passe-1',
        })
      ).status
    ).toBe(200)
    expect(await closing).toBe(4001)
  })

  it('la déconnexion ferme le WebSocket de cette session, pas ceux des autres appareils', async () => {
    const user = await createUser()
    const laptop = new ApiClient()
    const phone = new ApiClient()
    await laptop.login(user.email)
    await phone.login(user.email)
    const laptopSocket = await openSocket(laptop)
    const phoneSocket = await openSocket(phone)
    const laptopClosing = closeCode(laptopSocket)
    const phoneClosing = closeCode(phoneSocket, 1500)

    expect((await laptop.post('/api/auth/logout')).status).toBe(200)
    expect(await laptopClosing).toBe(4001)
    expect(await phoneClosing).toBe('open')
    phoneSocket.close()
  })

  it("la suspension depuis la modération du forum ferme les WebSocket de l'auteur", async () => {
    const { client: admin } = await signedInAdmin()
    const { client: author } = await signedIn()
    const created = await author.post('/api/forum/threads', {
      title: 'Discussion à modérer',
      content: "Contenu qui sera signalé puis modéré par l'équipe.",
      category: 'Général',
    })
    const socket = await openSocket(author)
    const closing = closeCode(socket)

    const { client: reporter } = await signedIn()
    await reporter.post('/api/forum/report', {
      targetType: 'thread',
      targetId: created.body.data._id,
      reason: 'Contenu inapproprié',
    })
    const moderation = await admin.patch(`/api/admin/reports/${created.body.data._id}`, {
      action: 'suspend_user',
      type: 'thread',
    })
    expect(moderation.status).toBe(200)
    expect(await closing).toBe(4001)
  })
})

describe("CA-04 · index des sessions d'un membre", () => {
  it("reste valable tant qu'une session vit : un changement de mot de passe ferme toujours toutes les sessions", async () => {
    const { user, client } = await signedIn()
    // Index proche de l'expiration, comme après 30 jours d'activité continue sur une session « Rester connecté ».
    await redis.connect().catch(() => undefined)
    await redis.expire(`user_sessions:${user.id}`, 5)
    expect((await client.get('/api/auth/me')).status).toBe(200)
    expect(await redis.ttl(`user_sessions:${user.id}`)).toBeGreaterThan(24 * 3600)

    // Index perdu puis recréé par une autre connexion : la session déjà ouverte doit y figurer de nouveau.
    await redis.del(`user_sessions:${user.id}`)
    await new ApiClient().login(user.email)
    expect((await client.get('/api/auth/me')).status).toBe(200)

    const token = 'jeton-contre-audit-index-0123456789abc'
    await setResetToken(user.id, token)
    expect(
      (
        await new ApiClient().post('/api/auth/reset-password', {
          token,
          newPassword: 'nouveau-mot-de-passe-2',
        })
      ).status
    ).toBe(200)
    expect((await client.get('/api/auth/me')).status).toBe(401)
  })
})

describe('CA-05 · signalement sur le forum', () => {
  it('exige un email confirmé (sinon des comptes jetables masquent tout le forum)', async () => {
    const { client: author } = await signedIn()
    const created = await author.post('/api/forum/threads', {
      title: 'Bons plans logement',
      content: 'Partagez vos bons plans pour trouver un logement.',
      category: 'Logement',
    })
    const threadId = created.body.data._id as string

    const { client: throwaway } = await signedIn({ emailVerifiedAt: null })
    const report = await throwaway.post('/api/forum/report', {
      targetType: 'thread',
      targetId: threadId,
      reason: 'Contenu inapproprié',
    })
    expect(report.status).toBe(403)
    expect(report.body.data.code).toBe('EMAIL_NOT_VERIFIED')
    expect((await new ApiClient().get(`/api/forum/threads/${threadId}`)).status).toBe(200)
  })
})

describe('CA-06 · suppression du compte et images de la messagerie', () => {
  it('supprime du stockage les images envoyées en messagerie', async () => {
    const { user: mentee, client } = await signedIn()
    const mentor = await createUser({ status: 'mentor', name: 'Mentor Messagerie' })
    const mentorship = await acceptedMentorship(mentee.id, mentor.id)

    const form = new FormData()
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'photo.png')
    const upload = await client.request('POST', '/api/upload/image?folder=messages', { form })
    expect(upload.status).toBe(200)
    const url = upload.body.data.url as string
    expect(
      (await client.post(`/api/messages/${mentorship.id}`, { type: 'image', mediaUrl: url })).status
    ).toBe(200)
    expect((await fetch(`${BASE_URL}${url}`)).status).toBe(200)

    expect(
      (
        await client.post('/api/user/delete-account', {
          password: TEST_PASSWORD,
          confirmation: 'SUPPRIMER',
        })
      ).status
    ).toBe(200)
    expect((await fetch(`${BASE_URL}${url}`)).status).toBe(404)
  })

  it("ne supprime pas l'image de son correspondant, même si son URL a été reprise", async () => {
    const { user: mentee, client: menteeClient } = await signedIn()
    const { user: mentor, client: mentorClient } = await signedIn({
      status: 'mentor',
      name: 'Mentor Reprise',
    })
    const mentorship = await acceptedMentorship(mentee.id, mentor.id)

    const form = new FormData()
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'photo.png')
    const url = (await menteeClient.request('POST', '/api/upload/image?folder=messages', { form }))
      .body.data.url as string
    expect(
      (await menteeClient.post(`/api/messages/${mentorship.id}`, { type: 'image', mediaUrl: url }))
        .status
    ).toBe(200)
    // Le mentor renvoie la même URL puis supprime son compte : l'image de la mentorée doit rester.
    expect(
      (await mentorClient.post(`/api/messages/${mentorship.id}`, { type: 'image', mediaUrl: url }))
        .status
    ).toBe(200)
    expect(
      (
        await mentorClient.post('/api/user/delete-account', {
          password: TEST_PASSWORD,
          confirmation: 'SUPPRIMER',
        })
      ).status
    ).toBe(200)
    expect((await fetch(`${BASE_URL}${url}`)).status).toBe(200)
  })
})

describe('CA-07 · newsletter', () => {
  it("n'est pas envoyée aux comptes dont l'adresse n'est pas confirmée", async () => {
    const { client: admin } = await signedInAdmin()
    const unverified = await createUser({
      email: uniqueEmail('non-confirme'),
      emailVerifiedAt: null,
    })
    const verified = await createUser({ email: uniqueEmail('confirme') })

    const audience = await admin.get('/api/admin/newsletter/subscribers')
    const emails = (audience.body as Array<{ email: string }>).map((recipient) => recipient.email)
    expect(emails).toContain(verified.email)
    expect(emails).not.toContain(unverified.email)
  })
})

describe("CA-09 · réponse d'un mentor dont la validation a été retirée", () => {
  it('ne peut plus accepter une demande en attente, mais peut toujours la refuser', async () => {
    const mentor = await createMentor()
    const { client: mentee } = await signedIn()
    const request = await mentee.post('/api/mentorships/request', {
      mentorId: mentor.id,
      message: MENTORSHIP_MESSAGE,
    })
    expect(request.status).toBe(200)
    const [pending] = await db
      .select()
      .from(schema.mentorshipRequests)
      .where(eq(schema.mentorshipRequests.mentorId, mentor.id))

    const { client: admin } = await signedInAdmin()
    expect(
      (await admin.patch(`/api/admin/mentors/${mentor.id}`, { action: 'refuse' })).status
    ).toBe(200)

    const mentorClient = new ApiClient()
    await mentorClient.login(mentor.email)
    const accept = await mentorClient.patch(`/api/mentorships/${pending!.id}/status`, {
      status: 'accepted',
    })
    expect(accept.status).toBe(403)
    const [after] = await db
      .select()
      .from(schema.mentorshipRequests)
      .where(eq(schema.mentorshipRequests.id, pending!.id))
    expect(after?.status).toBe('pending')
    expect(
      (await mentorClient.patch(`/api/mentorships/${pending!.id}/status`, { status: 'refused' }))
        .status
    ).toBe(200)
  })
})

describe('CA-10 · billet payé au prix affiché, même si le prix change pendant le paiement', () => {
  async function paidEvent(priceEur: number) {
    const [evt] = await db
      .insert(schema.events)
      .values({
        title: 'Atelier au prix modifié',
        type: 'online',
        eventDate: new Date(Date.now() + 7 * 86_400_000),
        isPaid: true,
        priceEur,
      })
      .returning()
    return evt!
  }

  async function attendee(id: string) {
    const [row] = await db
      .select()
      .from(schema.eventAttendees)
      .where(eq(schema.eventAttendees.id, id))
    return row!
  }

  it("Stripe : le billet est confirmé au montant payé lors de l'inscription", async () => {
    const evt = await paidEvent(15)
    const visitor = new ApiClient()
    await visitor.post(`/api/events/${evt.id}/register`, {
      name: 'Awa Koffi',
      email: uniqueEmail('billet'),
      paymentProvider: 'stripe',
    })
    const session = await findSession((candidate) => candidate.metadata.eventId === evt.id)
    expect(session.amount_total).toBe(1500)

    const { client: admin } = await signedInAdmin()
    expect((await admin.patch(`/api/admin/events/${evt.id}`, { priceEur: 20 })).status).toBe(200)
    await payMockSession(session.id)
    const verify = await visitor.post(`/api/events/${evt.id}/verify`, {
      provider: 'stripe',
      attendeeId: session.metadata.attendeeId,
      sessionId: session.id,
    })
    expect(verify.body.status).toBe('completed')
    expect((await attendee(session.metadata.attendeeId!)).paymentStatus).toBe('paid')
  })

  it("Kkiapay : le billet est confirmé au montant annoncé lors de l'inscription", async () => {
    const evt = await paidEvent(15)
    const visitor = new ApiClient()
    const registration = await visitor.post(`/api/events/${evt.id}/register`, {
      name: 'Awa Koffi',
      email: uniqueEmail('billet'),
      paymentProvider: 'kkiapay',
    })
    const { attendeeId, amountXof } = registration.body as { attendeeId: string; amountXof: number }

    const { client: admin } = await signedInAdmin()
    expect((await admin.patch(`/api/admin/events/${evt.id}`, { priceEur: 20 })).status).toBe(200)
    await declareKkiapayTransaction('tx-prix-modifie', 'SUCCESS', amountXof)
    const verify = await visitor.post(`/api/events/${evt.id}/verify`, {
      provider: 'kkiapay',
      attendeeId,
      transactionId: 'tx-prix-modifie',
    })
    expect(verify.body.status).toBe('completed')
    expect((await attendee(attendeeId)).paymentStatus).toBe('paid')
  })
})
