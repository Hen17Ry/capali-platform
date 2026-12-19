import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, db, getUser, schema, signedIn, TEST_PASSWORD, uniqueEmail } from './db'
import Redis from 'ioredis'
import { TEST_ENV } from './env'
import { hashToken, keyedHashAsServer, signAsServer } from './tokens'

const redis = new Redis(TEST_ENV.redisUrl, { lazyConnect: true })
afterAll(() => redis.disconnect())

const registration = (email: string) => ({
  name: 'Awa Koffi',
  email,
  password: 'motdepasse-solide',
  status: 'newcomer',
  acceptTerms: true,
})

describe('santé', () => {
  it('/api/health indique l\'état des services', async () => {
    const response = await new ApiClient().get('/api/health')
    expect(response.status).toBe(200)
    expect(response.body).toEqual({ status: 'ok', checks: { database: 'ok', redis: 'ok', mongo: 'ok' } })
  })
})

describe('protection CSRF', () => {
  it('refuse une écriture sans jeton', async () => {
    const response = await new ApiClient().post('/api/auth/login', { email: 'a@b.fr', password: 'x' }, { csrf: false })
    expect(response.status).toBe(403)
    expect(response.body.data.code).toBe('CSRF_INVALID')
  })

  it('refuse une écriture venant d\'un autre site', async () => {
    const response = await new ApiClient().post('/api/auth/login', { email: 'a@b.fr', password: 'x' }, { headers: { origin: 'https://evil.example' } })
    expect(response.status).toBe(403)
  })

  it('dépose le cookie CSRF sur les pages', async () => {
    const client = new ApiClient()
    client.setCookie('capali_csrf', null)
    await client.get('/auth/login')
    expect(client.cookie('capali_csrf')).toMatch(/^[\w-]{43}$/)
  })
})

describe('inscription', () => {
  it('exige l\'acceptation des CGU', async () => {
    const response = await new ApiClient().post('/api/auth/register', { ...registration(uniqueEmail()), acceptTerms: false })
    expect(response.status).toBe(400)
    expect(response.body.data.code).toBe('VALIDATION_ERROR')
  })

  it('crée le compte sans ouvrir de session et attend la confirmation de l\'email (PD-02)', async () => {
    const client = new ApiClient()
    const email = uniqueEmail('inscription')
    const response = await client.post('/api/auth/register', registration(email.toUpperCase()))
    expect(response.status).toBe(200)
    expect(response.body.data).toEqual({ email, verificationRequired: true })
    expect(client.cookie('capali_session')).toBeFalsy()

    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email))
    expect(user?.termsAcceptedAt).toBeInstanceOf(Date)
    expect(user?.emailVerifiedAt).toBeNull()
    expect(user?.passwordHash).toMatch(/^\$2[aby]\$12\$/)
    // Le membre se connecte ensuite avec son mot de passe (accès limité tant que l'adresse n'est pas confirmée).
    expect((await client.post('/api/auth/login', { email, password: 'motdepasse-solide' })).status).toBe(200)
  })

  it('exige le statut (cahier des charges §4.1)', async () => {
    const { status: _status, ...withoutStatus } = registration(uniqueEmail())
    expect((await new ApiClient().post('/api/auth/register', withoutStatus)).status).toBe(400)
  })

  it('ignore les champs interdits (isAdmin)', async () => {
    const email = uniqueEmail()
    const response = await new ApiClient().post('/api/auth/register', { ...registration(email), isAdmin: true })
    expect(response.status).toBe(200)
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email))
    expect(user?.isAdmin).toBe(false)
  })

  it('email déjà utilisé : même réponse qu\'un nouveau compte, mot de passe existant inchangé (PD-02)', async () => {
    const user = await createUser()
    const before = await getUser(user.id)
    const fresh = await new ApiClient().post('/api/auth/register', registration(uniqueEmail('nouveau')))
    const client = new ApiClient()
    const duplicate = await client.post('/api/auth/register', { ...registration(user.email), password: 'une-tout-autre-phrase' })

    expect(duplicate.status).toBe(fresh.status)
    expect(Object.keys(duplicate.body).sort()).toEqual(Object.keys(fresh.body).sort())
    expect(duplicate.body.message).toBe(fresh.body.message)
    expect(duplicate.body.data).toEqual({ email: user.email, verificationRequired: true })
    expect(client.cookie('capali_session')).toBeFalsy()
    const after = await getUser(user.id)
    expect(after?.passwordHash).toBe(before?.passwordHash)
    expect(after?.name).toBe(before?.name)
    // L'ancien mot de passe fonctionne toujours, le nouveau non.
    expect((await new ApiClient().post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(200)
    expect((await new ApiClient().post('/api/auth/login', { email: user.email, password: 'une-tout-autre-phrase' })).status).toBe(401)
  })

  it('email déjà utilisé : un seul email d\'avertissement par adresse et par quart d\'heure', async () => {
    const user = await createUser()
    const key = `register-notice:${keyedHashAsServer('register-notice', user.email)}`
    await new ApiClient().post('/api/auth/register', registration(user.email))
    await new ApiClient().post('/api/auth/register', registration(user.email))
    // Envoi en tâche de fond : la clé apparaît peu après la réponse.
    await redis.connect().catch(() => undefined)
    await expect.poll(() => redis.ttl(key), { timeout: 3000 }).toBeGreaterThan(0)
    expect(await redis.ttl(key)).toBeLessThanOrEqual(900)
  })

  it('confirme l\'email par le lien signé, une seule fois', async () => {
    const user = await createUser({ emailVerifiedAt: null })
    const token = signAsServer('verify-email', `${user.id}:${user.email}`, 3600)
    const response = await new ApiClient().get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
    expect(response.status).toBe(302)
    expect(response.headers.get('location')).toContain('verification=success')
    expect((await getUser(user.id))?.emailVerifiedAt).toBeInstanceOf(Date)
  })

  it('refuse un lien de vérification falsifié', async () => {
    const user = await createUser({ emailVerifiedAt: null })
    const response = await new ApiClient().get(`/api/auth/verify-email?token=${encodeURIComponent(`${user.id}:${user.email}`)}`)
    expect(response.headers.get('location')).toContain('verification=invalid')
    expect((await getUser(user.id))?.emailVerifiedAt).toBeNull()
  })
})

describe('connexion', () => {
  it('répond de la même façon pour un mauvais mot de passe et un compte inconnu', async () => {
    const user = await createUser()
    const wrong = await new ApiClient().post('/api/auth/login', { email: user.email, password: 'mauvais-mot-de-passe' })
    const unknown = await new ApiClient().post('/api/auth/login', { email: uniqueEmail(), password: 'mauvais-mot-de-passe' })
    expect(wrong.status).toBe(401)
    expect(unknown.status).toBe(401)
    expect(wrong.body.message).toBe(unknown.body.message)
  })

  it('ne renvoie jamais le hash du mot de passe', async () => {
    const { client } = await signedIn()
    const me = await client.get('/api/auth/me')
    expect(me.status).toBe(200)
    expect(JSON.stringify(me.body)).not.toMatch(/passwordHash|password_hash|resetPassword/)
  })

  it('« rester connecté » donne un cookie de 30 jours, sinon un cookie de session', async () => {
    const user = await createUser()
    const remembered = await new ApiClient().post('/api/auth/login', { email: user.email, password: TEST_PASSWORD, remember: true })
    const session = await new ApiClient().post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })
    const cookieOf = (headers: Headers) => headers.getSetCookie().find(line => line.startsWith('capali_session='))!
    expect(cookieOf(remembered.headers)).toMatch(/Max-Age=2592000/i)
    expect(cookieOf(session.headers)).not.toMatch(/Max-Age/i)
    expect(cookieOf(session.headers)).toMatch(/HttpOnly/i)
    expect(cookieOf(session.headers)).toMatch(/SameSite=Lax/i)
  })

  it('limite les tentatives par adresse IP', async () => {
    const client = new ApiClient()
    const statuses: number[] = []
    for (let attempt = 0; attempt < 7; attempt++) {
      statuses.push((await client.post('/api/auth/login', { email: 'cible@example.com', password: 'essai' })).status)
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401])
    expect(statuses.at(-1)).toBe(429)
  })

  it('la déconnexion invalide la session', async () => {
    const { client } = await signedIn()
    const session = client.cookie('capali_session')!
    expect((await client.post('/api/auth/logout')).status).toBe(200)
    const replay = new ApiClient()
    replay.setCookie('capali_session', session)
    expect((await replay.get('/api/auth/me')).status).toBe(401)
  })
})

describe('compte suspendu', () => {
  it('perd l\'accès immédiatement et ne peut plus se connecter', async () => {
    const { user, client } = await signedIn()
    await db.update(schema.users).set({ suspendedAt: new Date() }).where(eq(schema.users.id, user.id))
    expect((await client.get('/api/auth/me')).status).toBe(401)
    const login = await new ApiClient().post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })
    expect(login.status).toBe(403)
  })
})

describe('mot de passe oublié', () => {
  it('répond de façon identique que le compte existe ou non, et ne stocke que l\'empreinte du jeton', async () => {
    const user = await createUser()
    const known = await new ApiClient().post('/api/auth/forgot-password', { email: user.email })
    const unknown = await new ApiClient().post('/api/auth/forgot-password', { email: uniqueEmail() })
    expect(known.status).toBe(200)
    expect(known.body).toEqual(unknown.body)

    const stored = await getUser(user.id)
    expect(stored?.resetPasswordToken).toMatch(/^[a-f0-9]{64}$/)
    const ttl = stored!.resetPasswordExpires!.getTime() - Date.now()
    expect(ttl).toBeGreaterThan(55 * 60 * 1000)
    expect(ttl).toBeLessThanOrEqual(60 * 60 * 1000)
  })

  it('réinitialise avec un jeton valide, une seule fois, et ferme les autres sessions', async () => {
    const { user, client: oldSession } = await signedIn()
    const token = 'jeton-de-reinitialisation-de-test-0123456789'
    await db.update(schema.users)
      .set({ resetPasswordToken: hashToken(token), resetPasswordExpires: new Date(Date.now() + 3600_000) })
      .where(eq(schema.users.id, user.id))

    const reset = await new ApiClient().post('/api/auth/reset-password', { token, newPassword: 'nouveau-mot-de-passe' })
    expect(reset.status).toBe(200)
    expect((await oldSession.get('/api/auth/me')).status).toBe(401)
    expect((await new ApiClient().post('/api/auth/login', { email: user.email, password: 'nouveau-mot-de-passe' })).status).toBe(200)

    const replay = await new ApiClient().post('/api/auth/reset-password', { token, newPassword: 'encore-un-autre-mdp' })
    expect(replay.status).toBe(400)
  })

  it('refuse un jeton expiré', async () => {
    const user = await createUser()
    const token = 'jeton-expire-de-test-0123456789abcdef'
    await db.update(schema.users)
      .set({ resetPasswordToken: hashToken(token), resetPasswordExpires: new Date(Date.now() - 1000) })
      .where(eq(schema.users.id, user.id))
    expect((await new ApiClient().post('/api/auth/reset-password', { token, newPassword: 'nouveau-mot-de-passe' })).status).toBe(400)
  })
})
