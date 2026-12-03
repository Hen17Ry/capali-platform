import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { addBusinessDays, parisWeekday } from '~~/server/utils/dates'
import { db, MENTORSHIP_MESSAGE, schema, signedIn, signedInMentor } from './db'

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

  it('limite un mentoré à 2 mentors simultanés', async () => {
    const mentors = await Promise.all([signedInMentor(), signedInMentor(), signedInMentor()])
    const { client } = await signedIn()
    const statuses = []
    for (const { user } of mentors) {
      statuses.push((await client.post('/api/mentorships/request', { mentorId: user.id, message: MENTORSHIP_MESSAGE })).status)
    }
    expect(statuses).toEqual([200, 200, 409])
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
