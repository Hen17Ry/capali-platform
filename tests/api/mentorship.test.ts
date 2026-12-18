import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { addBusinessDays, parisWeekday } from '~~/server/utils/dates'
import { ApiClient } from './client'
import { createMentor, db, MENTORSHIP_MESSAGE, schema, signedIn, signedInAdmin, signedInMentor } from './db'

async function requestId(menteeId: string, mentorId: string) {
  const [row] = await db.select().from(schema.mentorshipRequests)
    .where(and(eq(schema.mentorshipRequests.menteeId, menteeId), eq(schema.mentorshipRequests.mentorId, mentorId)))
  return row!
}

describe('demande de mentorat', () => {
  it('exige un message de motivation d\'au moins 100 caractères', async () => {
    const { user: mentor } = await signedInMentor()
    const { client } = await signedIn()
    const response = await client.post('/api/mentorships/request', { mentorId: mentor.id, message: 'Bonjour, pouvez-vous m\'aider ?' })
    expect(response.status).toBe(400)
  })

  it('exige un email confirmé', async () => {
    const { user: mentor } = await signedInMentor()
    const { client } = await signedIn({ emailVerifiedAt: null })
    expect((await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })).status).toBe(403)
  })

  it('refuse un mentor non validé ou en pause', async () => {
    const { user: pending } = await signedInMentor({ isValidated: false })
    const { user: paused } = await signedInMentor({ isPaused: true })
    const { client } = await signedIn()
    expect((await client.post('/api/mentorships/request', { mentorId: pending.id, message: MENTORSHIP_MESSAGE })).status).toBe(404)
    expect((await client.post('/api/mentorships/request', { mentorId: paused.id, message: MENTORSHIP_MESSAGE })).status).toBe(404)
  })

  it('crée une demande qui expire dans 5 jours ouvrés, sans doublon', async () => {
    const { user: mentor } = await signedInMentor()
    const { user: mentee, client } = await signedIn()
    expect((await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })).status).toBe(200)
    expect((await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })).status).toBe(409)

    const request = await requestId(mentee.id, mentor.id)
    // createdAt vient de PostgreSQL, expiresAt du serveur : quelques millisecondes d'écart.
    expect(Math.abs(request.expiresAt.getTime() - addBusinessDays(request.createdAt, 5).getTime())).toBeLessThan(5000)
    expect(['Sat', 'Sun']).not.toContain(parisWeekday(request.expiresAt))
  })

  it('le mentoré voit ses demandes et peut retirer une demande en attente', async () => {
    const { user: mentor } = await signedInMentor()
    const { client } = await signedIn()
    await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })

    const list = await client.get('/api/mentorships/my-requests')
    expect(list.status).toBe(200)
    expect(list.body.data).toEqual([expect.objectContaining({ status: 'pending', message: MENTORSHIP_MESSAGE, mentor: expect.objectContaining({ id: mentor.id }) })])

    const id = list.body.data[0].id as string
    const { client: stranger } = await signedIn()
    expect((await stranger.post(`/api/mentorships/${id}/cancel`, {})).status).toBe(404)
    expect((await client.post(`/api/mentorships/${id}/cancel`, {})).status).toBe(200)
    expect((await client.post(`/api/mentorships/${id}/cancel`, {})).status).toBe(404)
    expect((await client.get('/api/mentorships/my-requests')).body.data[0].status).toBe('cancelled')

    // La place est libérée : une nouvelle demande au même mentor est possible.
    expect((await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })).status).toBe(200)
  })

  it('une seule demande active à la fois : en attente ou mentorat en cours (PD-04)', async () => {
    const [first, second] = await Promise.all([signedInMentor(), signedInMentor()])
    const { user: mentee, client } = await signedIn()
    const ask = (mentorId: string) => client.post('/api/mentorships/request', { mentorId, message: MENTORSHIP_MESSAGE })

    expect((await ask(first.user.id)).status).toBe(200)
    // Demande en attente : pas de deuxième demande.
    const blocked = await ask(second.user.id)
    expect(blocked.status).toBe(409)
    expect(blocked.body.message).toMatch(/refus, une annulation ou la clôture/)

    // Mentorat accepté : toujours une demande active.
    const request = (await requestId(mentee.id, first.user.id)).id
    expect((await first.client.patch(`/api/mentorships/${request}/status`, { status: 'accepted' })).status).toBe(200)
    expect((await ask(second.user.id)).status).toBe(409)

    // Clôture : la relation est conservée (historique) et une nouvelle demande devient possible.
    expect((await client.post(`/api/messages/${request}/close`, { reason: 'Objectifs atteints, merci beaucoup !' })).status).toBe(200)
    const [closed] = await db.select().from(schema.mentorshipRequests).where(eq(schema.mentorshipRequests.id, request))
    expect(closed?.status).toBe('closed')
    expect((await ask(second.user.id)).status).toBe(200)
  })

  it('un refus libère la place', async () => {
    const [first, second] = await Promise.all([signedInMentor(), signedInMentor()])
    const { user: mentee, client } = await signedIn()
    await client.post('/api/mentorships/request', { mentorId: first.user.id, message: MENTORSHIP_MESSAGE })
    const request = (await requestId(mentee.id, first.user.id)).id
    expect((await first.client.patch(`/api/mentorships/${request}/status`, { status: 'refused', mentorNote: 'Je ne suis pas disponible ce mois-ci.' })).status).toBe(200)
    expect((await client.post('/api/mentorships/request', { mentorId: second.user.id, message: MENTORSHIP_MESSAGE })).status).toBe(200)
    // Le motif du refus est communiqué au mentoré.
    const mine = await client.get('/api/mentorships/my-requests')
    expect(mine.body.data.find((item: { id: string }) => item.id === request)?.mentorNote).toBe('Je ne suis pas disponible ce mois-ci.')
  })

  it('respecte la capacité du mentor, même avec des demandes simultanées', async () => {
    const { user: mentor, client: mentorClient } = await signedInMentor({ maxMentees: 1 })
    const mentees = await Promise.all([signedIn(), signedIn(), signedIn()])
    await Promise.all(mentees.map(({ client }) => client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })))

    const requests = await db.select().from(schema.mentorshipRequests).where(eq(schema.mentorshipRequests.mentorId, mentor.id))
    const results = await Promise.all(requests.map(request => mentorClient.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted' })))
    expect(results.filter(result => result.status === 200)).toHaveLength(1)
    expect(results.filter(result => result.status === 409).length).toBeGreaterThanOrEqual(1)
  })
})

describe('réponse du mentor et messagerie', () => {
  async function acceptedMentorship() {
    const mentor = await signedInMentor()
    const mentee = await signedIn()
    await mentee.client.post('/api/mentorships/request', { mentorId: mentor.user.id, message: MENTORSHIP_MESSAGE })
    const request = await requestId(mentee.user.id, mentor.user.id)
    return { mentor, mentee, request }
  }

  it('seul le mentor concerné peut répondre', async () => {
    const { mentee, request } = await acceptedMentorship()
    const { client: otherMentor } = await signedInMentor()
    expect((await mentee.client.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted' })).status).toBe(403)
    expect([403, 404]).toContain((await otherMentor.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted' })).status)
  })

  it('la conversation n\'est ouverte qu\'une fois la demande acceptée', async () => {
    const { mentor, mentee, request } = await acceptedMentorship()
    expect((await mentee.client.post(`/api/messages/${request.id}`, { type: 'text', content: 'Bonjour !' })).status).toBe(403)

    expect((await mentor.client.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted', mentorNote: 'Avec plaisir' })).status).toBe(200)
    expect((await mentee.client.post(`/api/messages/${request.id}`, { type: 'text', content: 'Bonjour !' })).status).toBe(200)
    const conversation = await mentor.client.get(`/api/messages/${request.id}`)
    expect(conversation.status).toBe(200)
    expect(JSON.stringify(conversation.body)).toContain('Bonjour !')
  })

  it('un tiers ne peut ni lire ni écrire', async () => {
    const { mentor, request } = await acceptedMentorship()
    await mentor.client.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted' })
    const { client: stranger } = await signedIn()
    expect([403, 404]).toContain((await stranger.get(`/api/messages/${request.id}`)).status)
    expect([403, 404]).toContain((await stranger.post(`/api/messages/${request.id}`, { type: 'text', content: 'intrus' })).status)
  })

  it('PD-23 : la lecture d\'une conversation par l\'équipe est tracée, celle des participants ne l\'est pas', async () => {
    const { mentor, mentee, request } = await acceptedMentorship()
    await mentor.client.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted' })
    await mentee.client.post(`/api/messages/${request.id}`, { type: 'text', content: 'Message privé' })
    await mentor.client.get(`/api/messages/${request.id}`)
    const audit = () => db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.targetId, request.id), eq(schema.auditLogs.action, 'admin.conversation_viewed')))
    expect(await audit()).toHaveLength(0)

    const { client: admin, user: adminUser } = await signedInAdmin()
    const read = await admin.get(`/api/messages/${request.id}`)
    expect(read.status).toBe(200)
    // Historique plus ancien : même consultation, pas de nouvelle entrée.
    await admin.get(`/api/messages/${request.id}?before=${encodeURIComponent(new Date().toISOString())}`)
    const entries = await audit()
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ actorId: adminUser.id, targetType: 'mentorship' })
    expect(JSON.stringify(entries)).not.toContain('Message privé')
  })

  it('refuse une image qui ne vient pas de nos envois', async () => {
    const { mentor, mentee, request } = await acceptedMentorship()
    await mentor.client.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted' })
    const response = await mentee.client.post(`/api/messages/${request.id}`, { type: 'image', mediaUrl: 'https://evil.example/tracker.png' })
    expect(response.status).toBe(400)
  })

  it('chacun des deux membres peut clore la relation, avec un motif ; l\'historique reste lisible', async () => {
    const { mentor, mentee, request } = await acceptedMentorship()
    await mentor.client.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted' })
    await mentor.client.post(`/api/messages/${request.id}`, { type: 'text', content: 'Bienvenue !' })

    const { client: stranger } = await signedIn()
    expect([403, 404]).toContain((await stranger.post(`/api/messages/${request.id}/close`, {})).status)

    expect((await mentee.client.post(`/api/messages/${request.id}/close`, { reason: 'Je suis bien installée, merci !' })).status).toBe(200)
    expect((await mentor.client.post(`/api/messages/${request.id}/close`, {})).status).toBe(409)
    expect((await mentor.client.post(`/api/messages/${request.id}`, { type: 'text', content: 'Encore là ?' })).status).toBe(403)
    expect((await mentee.client.post(`/api/messages/${request.id}`, { type: 'text', content: 'Encore là ?' })).status).toBe(403)

    const history = await mentor.client.get(`/api/messages/${request.id}`)
    expect(history.status).toBe(200)
    expect(history.body.mentorship).toMatchObject({ status: 'closed', closeReason: 'Je suis bien installée, merci !' })
    expect(JSON.stringify(history.body.data)).toContain('Bienvenue !')

    const [stored] = await db.select().from(schema.mentorshipRequests).where(eq(schema.mentorshipRequests.id, request.id))
    expect(stored).toMatchObject({ status: 'closed', closedBy: mentee.user.id })
    expect(stored?.closedAt).toBeInstanceOf(Date)

    const mine = await mentee.client.get('/api/mentorships/my-requests')
    expect(mine.body.data[0]).toMatchObject({ status: 'closed', closedByMe: true, closeReason: 'Je suis bien installée, merci !' })
  })

  it('pas de conversation pour une demande en attente ou refusée', async () => {
    const { mentor, mentee, request } = await acceptedMentorship()
    expect((await mentee.client.get(`/api/messages/${request.id}`)).status).toBe(403)
    await mentor.client.patch(`/api/mentorships/${request.id}/status`, { status: 'refused', mentorNote: 'Plus de disponibilité' })
    expect((await mentee.client.get(`/api/messages/${request.id}`)).status).toBe(403)
  })
})

describe('annuaire des mentors', () => {
  it('visiteur : aperçu (prénom, sans photo) ; membre : profil complet', async () => {
    const mentor = await createMentor({ cityInFrance: 'Lyon', helpTopics: ['logement'] }, { name: 'Aïcha Diallo', avatarUrl: '/s3/avatars/aicha.webp' })
    const anonymous = await new ApiClient().get(`/api/mentors/${mentor.id}`)
    expect(anonymous.status).toBe(200)
    expect(anonymous.body.meta.preview).toBe(true)
    expect(anonymous.body.data.name).toBe('Aïcha')
    expect(anonymous.body.data.avatarUrl).toBeNull()
    const list = await new ApiClient().get('/api/mentors')
    const entry = list.body.data.find((item: { id: string }) => item.id === mentor.id)
    expect(entry).toMatchObject({ name: 'Aïcha', avatarUrl: null })
    expect(JSON.stringify(list.body)).not.toContain(mentor.email)

    const { client } = await signedIn()
    const full = await client.get(`/api/mentors/${mentor.id}`)
    expect(full.body.meta.preview).toBe(false)
    expect(full.body.data.name).toBe('Aïcha Diallo')
    expect(JSON.stringify(full.body)).not.toContain(mentor.email)
  })

  it('mentor complet ou en pause : retiré de l\'annuaire (scénario 3.3)', async () => {
    const full = await signedInMentor({ maxMentees: 1 })
    const paused = await createMentor({ isPaused: true })
    const { user: mentee, client } = await signedIn()
    await client.post('/api/mentorships/request', { mentorId: full.user.id, message: MENTORSHIP_MESSAGE })
    const request = (await requestId(mentee.id, full.user.id)).id
    await full.client.patch(`/api/mentorships/${request}/status`, { status: 'accepted' })

    const ids = (await new ApiClient().get('/api/mentors')).body.data.map((item: { id: string }) => item.id)
    expect(ids).not.toContain(full.user.id)
    expect(ids).not.toContain(paused.id)
  })
})

describe('mise en relation : partage des coordonnées', () => {
  it('coordonnées (email, WhatsApp) visibles uniquement après acceptation, des deux côtés', async () => {
    const mentor = await signedInMentor()
    await db.update(schema.users).set({ whatsapp: '+33 6 11 22 33 44' }).where(eq(schema.users.id, mentor.user.id))
    const { user: mentee, client } = await signedIn({ whatsapp: '+229 97 00 00 00' })
    await client.post('/api/mentorships/request', { mentorId: mentor.user.id, message: MENTORSHIP_MESSAGE })

    const before = await client.get('/api/mentorships/my-requests')
    expect(before.body.data[0].contact ?? null).toBeNull()
    expect(JSON.stringify(before.body)).not.toContain(mentor.user.email)
    const mentorView = await mentor.client.get('/api/mentorships/mentor-requests')
    expect(JSON.stringify(mentorView.body)).not.toContain(mentee.email)

    const request = (await requestId(mentee.id, mentor.user.id)).id
    expect((await mentor.client.patch(`/api/mentorships/${request}/status`, { status: 'accepted' })).status).toBe(200)

    const after = await client.get('/api/mentorships/my-requests')
    expect(after.body.data[0].contact).toEqual({ email: mentor.user.email, whatsapp: '+33 6 11 22 33 44' })
    expect(after.body.data[0].acceptedAt).toBeTruthy()
    const mentorAfter = await mentor.client.get('/api/mentorships/mentor-requests')
    const accepted = mentorAfter.body.data.find((item: { id: string }) => item.id === request)
    expect(accepted.contact).toEqual({ email: mentee.email, whatsapp: '+229 97 00 00 00' })
  })
})

describe('messagerie : pagination et conversations (P3-12)', () => {
  it('pagine l\'historique par curseur et liste les conversations clôturées en lecture seule', async () => {
    const mentor = await signedInMentor()
    const { user: mentee, client } = await signedIn()
    await client.post('/api/mentorships/request', { mentorId: mentor.user.id, message: MENTORSHIP_MESSAGE })
    const request = (await requestId(mentee.id, mentor.user.id)).id
    await mentor.client.patch(`/api/mentorships/${request}/status`, { status: 'accepted' })
    for (let i = 1; i <= 5; i++) {
      expect((await mentor.client.post(`/api/messages/${request}`, { type: 'text', content: `Message ${i}` })).status).toBe(200)
    }

    const latest = await client.get(`/api/messages/${request}?limit=2`)
    expect(latest.body.data.map((message: { content: string }) => message.content)).toEqual(['Message 4', 'Message 5'])
    expect(latest.body.meta.hasMore).toBe(true)
    // En-tête de la conversation : nom des deux participants, sans email ni autre donnée.
    expect(latest.body.mentorship.mentor).toEqual({ id: mentor.user.id, name: mentor.user.name, avatarUrl: null })
    expect(latest.body.mentorship.mentee).toMatchObject({ id: mentee.id, name: mentee.name })
    expect(latest.body.mentorship.mentee).not.toHaveProperty('email')
    const older = await client.get(`/api/messages/${request}?limit=10&before=${encodeURIComponent(latest.body.meta.oldest)}`)
    expect(older.body.data.map((message: { content: string }) => message.content)).toEqual(['Message 1', 'Message 2', 'Message 3'])
    expect(older.body.meta.hasMore).toBe(false)

    const conversations = await client.get('/api/messages/conversations')
    expect(conversations.body.data[0]).toMatchObject({ id: request, lastMessage: 'Message 5', unreadCount: 0, isClosed: false })

    await client.post(`/api/messages/${request}/close`, {})
    const closed = await client.get('/api/messages/conversations')
    expect(closed.body.data.find((item: { id: string }) => item.id === request)).toMatchObject({ isClosed: true })
  })
})
