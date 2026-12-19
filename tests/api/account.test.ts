import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { db, getUser, MENTORSHIP_MESSAGE, schema, signedIn, signedInMentor, TEST_PASSWORD } from './db'

describe('export des données (RGPD)', () => {
  it('télécharge un JSON complet, sans secret', async () => {
    const { user: mentor } = await signedInMentor()
    const { user, client } = await signedIn({ bio: 'Étudiante en master' })
    await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })
    await client.post('/api/forum/threads', { title: 'Ma question sur la CAF', content: 'Comment faire une demande d\'APL ?', category: 'Logement' })

    const response = await client.get<Record<string, any>>('/api/user/export')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toMatch(/^attachment; filename="capali-mes-donnees-\d{4}-\d{2}-\d{2}\.json"$/)
    expect(response.headers.get('cache-control')).toBe('no-store')

    const data = response.body
    expect(data.account).toMatchObject({ id: user.id, email: user.email, bio: 'Étudiante en master' })
    expect(data.mentorships).toEqual([expect.objectContaining({ role: 'mentee', status: 'pending', message: MENTORSHIP_MESSAGE })])
    expect(data.forum.threads).toEqual([expect.objectContaining({ title: 'Ma question sur la CAF' })])
    expect(JSON.stringify(data)).not.toMatch(/passwordHash|resetPassword|\$2[aby]\$/)
  })

  it('exige d\'être connecté', async () => {
    expect((await new ApiClient().get('/api/user/export')).status).toBe(401)
  })
})

describe('suppression du compte (RGPD)', () => {
  it('exige le mot SUPPRIMER et le bon mot de passe', async () => {
    const { client } = await signedIn()
    expect((await client.post('/api/user/delete-account', { password: TEST_PASSWORD, confirmation: 'oui' })).status).toBe(400)
    const wrong = await client.post('/api/user/delete-account', { password: 'mauvais-mot-de-passe', confirmation: 'SUPPRIMER' })
    expect(wrong.status).toBe(400)
    expect(wrong.body.message).toBe('Mot de passe incorrect.')
    expect((await client.get('/api/auth/me')).status).toBe(200)
  })

  it('anonymise le compte, coupe les sessions et libère l\'adresse email', async () => {
    const { user: mentor, client: mentorClient } = await signedInMentor()
    const { user, client } = await signedIn({ bio: 'bio personnelle', cityCurrentFr: 'Lyon' })
    await client.post('/api/newsletter/subscribe', { email: user.email })
    await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })
    const thread = await client.post('/api/forum/threads', { title: 'Sujet de test RGPD', content: 'Contenu qui doit rester lisible.', category: 'Logement' })
    const threadId = thread.body.data._id as string

    // Une deuxième session (autre appareil) doit aussi être coupée.
    const otherDevice = new ApiClient()
    await otherDevice.login(user.email)

    const deleted = await client.post('/api/user/delete-account', { password: TEST_PASSWORD, confirmation: 'supprimer' })
    expect(deleted.status).toBe(200)
    expect(deleted.headers.getSetCookie().join(';')).toMatch(/capali_session=;/)

    expect((await client.get('/api/auth/me')).status).toBe(401)
    expect((await otherDevice.get('/api/auth/me')).status).toBe(401)
    expect((await new ApiClient().post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(401)

    const stored = await getUser(user.id)
    expect(stored).toMatchObject({ name: 'Compte supprimé', bio: null, cityCurrentFr: null, passwordHash: null, notifEmail: false })
    expect(stored?.email).toMatch(/@anonyme\.invalid$/)
    expect(stored?.deletedAt).toBeInstanceOf(Date)

    const [request] = await db.select().from(schema.mentorshipRequests).where(eq(schema.mentorshipRequests.menteeId, user.id))
    expect(request).toMatchObject({ status: 'cancelled' })
    expect(request?.message).not.toContain('Lyon')
    expect(await db.select().from(schema.newsletterSubscribers).where(eq(schema.newsletterSubscribers.email, user.email))).toHaveLength(0)
    expect(await db.select().from(schema.studentProfiles).where(eq(schema.studentProfiles.userId, user.id))).toHaveLength(0)

    const publicThread = await new ApiClient().get(`/api/forum/threads/${threadId}`)
    expect(publicThread.status).toBe(200)
    expect(JSON.stringify(publicThread.body)).toContain('Compte supprimé')
    expect(JSON.stringify(publicThread.body)).toContain('Contenu qui doit rester lisible.')

    const pending = await mentorClient.get('/api/mentorships/mentor-requests')
    expect(JSON.stringify(pending.body)).not.toContain(MENTORSHIP_MESSAGE)

    // L'adresse est libre : la personne peut se réinscrire.
    const again = await new ApiClient().post('/api/auth/register', {
      name: 'De retour', email: user.email, password: 'nouveau-mot-de-passe', status: 'newcomer', acceptTerms: true,
    })
    expect(again.status).toBe(200)
  })
})
