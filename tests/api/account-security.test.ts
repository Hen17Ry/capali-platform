import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, db, getUser, MENTORSHIP_MESSAGE, schema, signedIn, signedInMentor, TEST_PASSWORD } from './db'

/** Mission 4 §4 : changement de mot de passe, préférences, avatar, notifications dans l'application. */
const NEW_PASSWORD = 'une phrase de passe toute neuve'

const change = (client: ApiClient, body: Partial<Record<'currentPassword' | 'newPassword' | 'confirmPassword', string>>) =>
  client.post('/api/user/password', { currentPassword: TEST_PASSWORD, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD, ...body })

describe('changement du mot de passe depuis le profil (PD-07)', () => {
  it('exige une session', async () => {
    expect((await change(new ApiClient(), {})).status).toBe(401)
  })

  it('refuse un mot de passe actuel incorrect, une confirmation différente, un mot de passe identique ou trop court', async () => {
    const { user, client } = await signedIn()
    // Lu après la connexion (qui peut renforcer le hachage d'un ancien mot de passe).
    const before = (await getUser(user.id))?.passwordHash
    const wrong = await change(client, { currentPassword: 'pas-le-bon-mot-de-passe' })
    expect(wrong.status).toBe(400)
    expect(wrong.body.data.issues[0].path).toBe('currentPassword')
    expect((await change(client, { confirmPassword: 'une autre phrase de passe' })).status).toBe(400)
    expect((await change(client, { newPassword: TEST_PASSWORD, confirmPassword: TEST_PASSWORD })).status).toBe(400)
    expect((await change(client, { newPassword: 'court', confirmPassword: 'court' })).status).toBe(400)
    expect((await getUser(user.id))?.passwordHash).toBe(before)
  })

  it('change le mot de passe, garde la session courante, ferme les autres, journalise sans donnée sensible', async () => {
    const { user, client } = await signedIn()
    const otherDevice = new ApiClient()
    await otherDevice.login(user.email)

    const response = await change(client, {})
    expect(response.status).toBe(200)
    expect((await client.get('/api/auth/me')).status).toBe(200)
    expect((await otherDevice.get('/api/auth/me')).status).toBe(401)

    expect((await new ApiClient().post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(401)
    expect((await new ApiClient().post('/api/auth/login', { email: user.email, password: NEW_PASSWORD })).status).toBe(200)

    const [entry] = await db.select().from(schema.auditLogs)
      .where(and(eq(schema.auditLogs.targetId, user.id), eq(schema.auditLogs.action, 'account.password_changed')))
    expect(entry?.actorId).toBe(user.id)
    expect(entry?.metadata).toEqual({ otherSessionsClosed: 1 })
    expect(JSON.stringify(entry)).not.toContain(NEW_PASSWORD)

    const notifications = await client.get('/api/notifications')
    expect(notifications.body.data.map((item: { type: string }) => item.type)).toContain('account_security')
  })

  it('compte sans mot de passe (Google) : orienté vers « Définir un mot de passe »', async () => {
    const { user, client } = await signedIn()
    await db.update(schema.users).set({ passwordHash: null }).where(eq(schema.users.id, user.id))
    const response = await change(client, {})
    expect(response.status).toBe(409)
    const profile = await client.get('/api/user/profile')
    expect(profile.body.data.hasPassword).toBe(false)
  })

  it('limite les essais par compte', async () => {
    const { client } = await signedIn()
    const statuses: number[] = []
    for (let i = 0; i < 7; i++) statuses.push((await change(client, { currentPassword: `mauvais-${i}` })).status)
    expect(statuses.slice(0, 5)).toEqual([400, 400, 400, 400, 400])
    expect(statuses.at(-1)).toBe(429)
  })
})

describe('profil : préférences et avatar', () => {
  it('enregistre les préférences de notification et la langue', async () => {
    const { user, client } = await signedIn()
    const response = await client.patch('/api/user/profile', { notifEmail: false, notifInApp: false, locale: 'en' })
    expect(response.status).toBe(200)
    expect(await getUser(user.id)).toMatchObject({ notifEmail: false, notifInApp: false, locale: 'en' })
    expect((await client.patch('/api/user/profile', { locale: 'de' })).status).toBe(400)
  })

  it('numéro WhatsApp : format international uniquement', async () => {
    const { user, client } = await signedIn()
    expect((await client.patch('/api/user/profile', { whatsapp: '06 12 34 56 78' })).status).toBe(400)
    expect((await client.patch('/api/user/profile', { whatsapp: '+33 6 12 34 56 78' })).status).toBe(200)
    expect((await getUser(user.id))?.whatsapp).toBe('+33 6 12 34 56 78')
  })

  it('avatar : adresse email confirmée obligatoire (PD-09)', async () => {
    const { client } = await signedIn({ emailVerifiedAt: null })
    const form = new FormData()
    form.append('file', new Blob([Buffer.from('89504e470d0a1a0a', 'hex')], { type: 'image/png' }), 'avatar.png')
    const upload = await client.request('POST', '/api/upload/image?folder=avatars', { form })
    expect(upload.status).toBe(403)
    expect((await client.patch('/api/user/profile', { avatarUrl: '/s3/avatars/x.webp' })).status).toBe(403)
  })
})

describe('notifications dans l\'application', () => {
  it('demande de mentorat : notification au mentor, badge, lecture, tout marquer comme lu', async () => {
    const { user: mentor, client: mentorClient } = await signedInMentor()
    const { client } = await signedIn({ name: 'Awa Koffi' })
    expect((await client.post('/api/mentorships/request', { mentorId: mentor.id, message: MENTORSHIP_MESSAGE })).status).toBe(200)

    const list = await mentorClient.get('/api/notifications')
    expect(list.status).toBe(200)
    expect(list.body.meta.unread).toBe(1)
    const [item] = list.body.data
    expect(item).toMatchObject({ type: 'mentorship_request', isRead: false, payload: { link: '/dashboard/mentorship', params: { name: 'Awa Koffi' } } })

    // Un autre membre ne peut pas la marquer comme lue.
    expect((await client.patch(`/api/notifications/${item.id}/read`, {})).status).toBe(404)
    expect((await mentorClient.patch(`/api/notifications/${item.id}/read`, {})).status).toBe(200)
    expect((await mentorClient.get('/api/notifications?unread=true')).body.data).toHaveLength(0)

    await db.insert(schema.notifications).values([
      { userId: mentor.id, type: 'admin_message', payload: { link: '/dashboard' } },
      { userId: mentor.id, type: 'admin_message', payload: { link: '/dashboard' } },
    ])
    expect((await mentorClient.get('/api/notifications')).body.meta.unread).toBe(2)
    expect((await mentorClient.post('/api/notifications/read-all', {})).status).toBe(200)
    expect((await mentorClient.get('/api/notifications')).body.meta.unread).toBe(0)
    expect((await new ApiClient().get('/api/notifications')).status).toBe(401)
  })

  it('préférence « notifications dans l\'application » désactivée : aucune notification créée', async () => {
    const mentor = await signedInMentor()
    await db.update(schema.users).set({ notifInApp: false }).where(eq(schema.users.id, mentor.user.id))
    const { client } = await signedIn()
    await client.post('/api/mentorships/request', { mentorId: mentor.user.id, message: MENTORSHIP_MESSAGE })
    await new Promise(resolve => setTimeout(resolve, 200))
    expect((await mentor.client.get('/api/notifications')).body.data).toHaveLength(0)
  })

  it('pagination', async () => {
    const user = await createUser()
    await db.insert(schema.notifications).values(Array.from({ length: 25 }, () => ({ userId: user.id, type: 'admin_message' as const, payload: {} })))
    const client = new ApiClient()
    await client.login(user.email)
    const second = await client.get('/api/notifications?page=2&limit=20')
    expect(second.body.data).toHaveLength(5)
    expect(second.body.meta).toMatchObject({ total: 25, totalPages: 2 })
  })
})
