/**
 * Contre-audit des corrections SEC-01 … SEC-26 (docs/AUDIT.md) : cas positifs et négatifs qui manquaient
 * aux autres fichiers de tests. Un bloc par constat ; voir docs/qa/COUNTER_AUDIT.md.
 */
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import {
  createMentor,
  createUser,
  db,
  MENTORSHIP_MESSAGE,
  schema,
  signedIn,
  signedInAdmin,
  uniqueEmail,
} from './db'
import { BASE_URL } from './env'
import { declareKkiapayTransaction, findSession, payMockSession } from './payments-helpers'

const SVG = new Uint8Array(
  Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>'
  )
)

function imageForm(data: Uint8Array<ArrayBuffer>, name = 'photo.png', type = 'image/png') {
  const form = new FormData()
  form.append('file', new Blob([data], { type }), name)
  return form
}

function connect(headers: Record<string, string>, query = ''): Promise<'open' | 'refused'> {
  return new Promise((resolve) => {
    const socket = new WebSocket(`${BASE_URL.replace(/^http/, 'ws')}/ws${query}`, {
      headers,
    } as unknown as string[])
    socket.onopen = () => {
      socket.close()
      resolve('open')
    }
    socket.onerror = () => resolve('refused')
  })
}

async function paidEvent(priceEur = 15) {
  const [evt] = await db
    .insert(schema.events)
    .values({
      title: 'Atelier payant',
      type: 'online',
      eventDate: new Date(Date.now() + 7 * 86_400_000),
      isPaid: true,
      priceEur,
    })
    .returning()
  return evt!
}

async function attendeeStatus(id: string) {
  const [row] = await db
    .select({ status: schema.eventAttendees.paymentStatus })
    .from(schema.eventAttendees)
    .where(eq(schema.eventAttendees.id, id))
  return row?.status
}

describe('SEC-01 · envois de fichiers', () => {
  it('refuse un SVG (script possible), même annoncé comme PNG', async () => {
    const { client } = await signedIn()
    const response = await client.request('POST', '/api/upload/image?folder=avatars', {
      form: imageForm(SVG),
    })
    expect(response.status).toBe(415)
  })

  it.each(['../avatars', 'avatars/../covers', 'constructor', ''])(
    'refuse le dossier « %s »',
    async (folder) => {
      const { client } = await signedIn()
      const response = await client.request(
        'POST',
        `/api/upload/image?folder=${encodeURIComponent(folder)}`,
        { form: imageForm(SVG) }
      )
      expect(response.status).toBe(400)
    }
  )

  it('réserve les documents aux administrateurs', async () => {
    const { client } = await signedIn()
    const response = await client.request('POST', '/api/upload/file?folder=documents', {
      form: imageForm(SVG, 'note.pdf', 'application/pdf'),
    })
    expect(response.status).toBe(403)
  })
})

describe('SEC-03 · WebSocket', () => {
  it("refuse une connexion sans session, même avec un identifiant de membre dans l'URL", async () => {
    const victim = await createUser()
    expect(await connect({ origin: BASE_URL }, `?userId=${victim.id}`)).toBe('refused')
  })

  it('refuse une connexion ouverte depuis un autre site (cross-site WebSocket hijacking)', async () => {
    const { client } = await signedIn()
    const cookie = `capali_session=${client.cookie('capali_session')}`
    expect(await connect({ cookie, origin: BASE_URL })).toBe('open')
    expect(await connect({ cookie, origin: 'https://site-malveillant.example' })).toBe('refused')
  })
})

describe('SEC-04 · billets payants', () => {
  it('un paiement Stripe fait pour un don ne valide pas un billet', async () => {
    const evt = await paidEvent()
    const visitor = new ApiClient()
    await visitor.post(`/api/events/${evt.id}/register`, {
      name: 'Awa Koffi',
      email: uniqueEmail('billet'),
      paymentProvider: 'stripe',
    })
    const ticket = await findSession((session) => session.metadata.eventId === evt.id)

    const donation = await visitor.post('/api/donate/stripe', {
      firstName: 'Awa',
      lastName: 'Koffi',
      email: uniqueEmail('don'),
      amount: 15,
    })
    const donationSession = await findSession((session) => session.url === donation.body.url)
    await payMockSession(donationSession.id)

    const verify = await visitor.post(`/api/events/${evt.id}/verify`, {
      provider: 'stripe',
      attendeeId: ticket.metadata.attendeeId,
      sessionId: donationSession.id,
    })
    expect(verify.status).toBe(400)
    expect(await attendeeStatus(ticket.metadata.attendeeId!)).toBe('pending')
  })

  it('Kkiapay : refuse un montant inférieur au prix et une transaction déjà utilisée pour un don', async () => {
    const evt = await paidEvent()
    const visitor = new ApiClient()
    const registration = await visitor.post(`/api/events/${evt.id}/register`, {
      name: 'Awa Koffi',
      email: uniqueEmail('billet'),
      paymentProvider: 'kkiapay',
    })
    const { attendeeId, amountXof } = registration.body as { attendeeId: string; amountXof: number }

    await declareKkiapayTransaction('tx-billet-bas', 'SUCCESS', amountXof - 1)
    expect(
      (
        await visitor.post(`/api/events/${evt.id}/verify`, {
          provider: 'kkiapay',
          attendeeId,
          transactionId: 'tx-billet-bas',
        })
      ).status
    ).toBe(400)

    const donation = await visitor.post('/api/donate/kkiapay', {
      firstName: 'Awa',
      lastName: 'Koffi',
      email: uniqueEmail('don'),
      amount: 15,
    })
    await declareKkiapayTransaction('tx-don-reutilise', 'SUCCESS', amountXof)
    expect(
      (
        await visitor.post('/api/donate/verify-kkiapay', {
          donationId: donation.body.id,
          transactionId: 'tx-don-reutilise',
        })
      ).status
    ).toBe(200)
    expect(
      (
        await visitor.post(`/api/events/${evt.id}/verify`, {
          provider: 'kkiapay',
          attendeeId,
          transactionId: 'tx-don-reutilise',
        })
      ).status
    ).toBe(409)
    expect(await attendeeStatus(attendeeId)).toBe('pending')
  })
})

describe('SEC-05 · don Mobile Money', () => {
  it("une transaction inconnue de Kkiapay ne fait pas échouer le don (aucun tiers ne peut l'annuler)", async () => {
    const visitor = new ApiClient()
    const donation = await visitor.post('/api/donate/kkiapay', {
      firstName: 'Awa',
      lastName: 'Koffi',
      email: uniqueEmail('don'),
      amount: 10,
    })
    const response = await new ApiClient().post('/api/donate/verify-kkiapay', {
      donationId: donation.body.id,
      transactionId: 'tx-inconnue-123',
    })
    expect(response.status).toBeGreaterThanOrEqual(400)
    const [row] = await db
      .select()
      .from(schema.donations)
      .where(eq(schema.donations.id, donation.body.id))
    expect(row?.status).toBe('pending')
  })
})

describe('SEC-10 · profil', () => {
  it("le profil de l'utilisateur ne contient ni hash ni jeton de réinitialisation", async () => {
    const { client } = await signedIn()
    const profile = await client.get('/api/user/profile')
    expect(profile.status).toBe(200)
    const text = JSON.stringify(profile.body)
    expect(text).not.toMatch(/passwordHash|resetPasswordToken|\$2[aby]\$/)
  })
})

describe('SEC-11 · images de la messagerie', () => {
  it.each([
    'javascript:alert(1)',
    'https://tracker.example/pixel.png',
    '/s3/messages/../avatars/photo.png',
    '/s3/avatars/photo.png',
    '//tracker.example/s3/messages/x.png',
  ])('refuse « %s »', async (mediaUrl) => {
    const { user: mentee, client } = await signedIn()
    const mentor = await createMentor()
    const [mentorship] = await db
      .insert(schema.mentorshipRequests)
      .values({
        menteeId: mentee.id,
        mentorId: mentor.id,
        message: MENTORSHIP_MESSAGE,
        status: 'accepted',
        expiresAt: new Date(Date.now() + 86_400_000),
      })
      .returning()
    expect(
      (await client.post(`/api/messages/${mentorship!.id}`, { type: 'image', mediaUrl })).status
    ).toBe(400)
  })
})

describe('SEC-13 · demandes de mentorat', () => {
  it("refuse une demande à soi-même et à un membre qui n'est pas mentor", async () => {
    const mentor = await createMentor()
    const self = new ApiClient()
    await self.login(mentor.email)
    expect(
      (
        await self.post('/api/mentorships/request', {
          mentorId: mentor.id,
          message: MENTORSHIP_MESSAGE,
        })
      ).status
    ).toBe(400)

    const { client } = await signedIn()
    const member = await createUser()
    const response = await client.post('/api/mentorships/request', {
      mentorId: member.id,
      message: MENTORSHIP_MESSAGE,
    })
    expect(response.status).toBeGreaterThanOrEqual(400)
    expect(response.status).toBeLessThan(500)
  })
})

// La CSP (nonce par réponse) n'est active qu'avec NODE_ENV=production : vérifiée sur le build de production,
// voir docs/qa/COUNTER_AUDIT.md (SEC-16), et par tests/unit/security.test.ts.
describe('SEC-16 · en-têtes de sécurité', () => {
  it("les pages portent l'anti-cadre, nosniff et une politique de référent", async () => {
    const response = await fetch(`${BASE_URL}/`)
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('referrer-policy')).toBeTruthy()
  })

  it("les réponses de l'API portent aussi nosniff et l'anti-cadre", async () => {
    const response = await fetch(`${BASE_URL}/api/health`)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
  })
})

describe("SEC-17 · récupération d'une page (SSRF)", () => {
  it.each([
    'http://127.0.0.1/',
    'http://localhost/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]/',
    'http://postgres:5432/',
    'file:///etc/passwd',
  ])('refuse %s', async (url) => {
    const { client } = await signedInAdmin()
    const response = await client.post('/api/admin/resources/scrape', { url })
    expect([400, 422]).toContain(response.status)
  })
})

describe('SEC-19 · entrées malformées', () => {
  const garbage: unknown[] = [
    [],
    'texte',
    42,
    null,
    { email: ['a'], password: {}, amount: 'NaN', id: '../', $where: '1' },
    { title: { $gt: '' }, content: -1, tags: 'x'.repeat(5000) },
  ]
  const uuid = '00000000-0000-4000-8000-000000000000'
  const objectId = '0123456789abcdef01234567'
  const routes: Array<[string, string]> = [
    ['POST', '/api/auth/login'],
    ['POST', '/api/auth/register'],
    ['POST', '/api/auth/forgot-password'],
    ['POST', '/api/auth/reset-password'],
    ['POST', '/api/newsletter/subscribe'],
    ['POST', '/api/donate/stripe'],
    ['POST', '/api/donate/kkiapay'],
    ['POST', '/api/donate/verify'],
    ['POST', '/api/donate/verify-kkiapay'],
    ['POST', `/api/events/${uuid}/register`],
    ['POST', `/api/events/${uuid}/verify`],
    ['PATCH', '/api/user/profile'],
    ['POST', '/api/mentorships/request'],
    ['PATCH', `/api/mentorships/${uuid}/status`],
    ['POST', `/api/messages/${uuid}`],
    ['POST', '/api/forum/threads'],
    ['PUT', `/api/forum/threads/${objectId}`],
    ['POST', `/api/forum/threads/${objectId}/posts`],
    ['POST', '/api/forum/report'],
    ['POST', '/api/admin/events'],
    ['PATCH', `/api/admin/events/${uuid}`],
    ['POST', '/api/admin/resources'],
    ['PATCH', `/api/admin/users/${uuid}`],
    ['POST', `/api/admin/users/${uuid}/status`],
    ['PATCH', `/api/admin/mentors/${uuid}`],
    ['POST', '/api/admin/galleries'],
    ['PATCH', `/api/admin/reports/${objectId}`],
    ['POST', '/api/admin/newsletter/send'],
    ['POST', '/api/admin/resources/scrape'],
  ]

  it("aucune route d'écriture ne répond 500 à un corps invalide", async () => {
    const { client } = await signedInAdmin()
    const failures: string[] = []
    for (const [method, path] of routes) {
      for (const body of garbage) {
        const response = await client.request(method, path, { body })
        if (response.status >= 500)
          failures.push(`${method} ${path} ${JSON.stringify(body)} → ${response.status}`)
      }
    }
    expect(failures).toEqual([])
  })
})

describe('SEC-20 · limites de débit', () => {
  it("l'inscription à la newsletter est limitée par adresse IP", async () => {
    const visitor = new ApiClient()
    const statuses: number[] = []
    for (let i = 0; i < 7; i++)
      statuses.push(
        (await visitor.post('/api/newsletter/subscribe', { email: uniqueEmail('lecteur') })).status
      )
    expect(statuses.slice(0, 5).every((status) => status === 200)).toBe(true)
    expect(statuses.at(-1)).toBe(429)
  })
})
