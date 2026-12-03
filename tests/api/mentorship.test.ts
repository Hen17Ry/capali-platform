import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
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

  it('crée une demande qui expire dans 5 jours, sans doublon', async () => {
    const { user: mentor } = await signedInMentor()
    const { user: mentee, client } = await signedIn()
    expect((await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })).status).toBe(200)
    expect((await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })).status).toBe(409)

    const request = await requestId(mentee.id, mentor.id)
    const days = (request.expiresAt.getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(4.9)
    expect(days).toBeLessThanOrEqual(5)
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

  it('après clôture par le mentor, plus personne ne peut écrire', async () => {
    const { mentor, mentee, request } = await acceptedMentorship()
    await mentor.client.patch(`/api/mentorships/${request.id}/status`, { status: 'accepted' })
    expect((await mentee.client.post(`/api/messages/${request.id}/close`, {})).status).toBe(403)
    expect((await mentor.client.post(`/api/messages/${request.id}/close`, { reason: 'Objectifs atteints' })).status).toBe(200)
    expect((await mentee.client.post(`/api/messages/${request.id}`, { type: 'text', content: 'Encore là ?' })).status).toBe(403)
  })
})
