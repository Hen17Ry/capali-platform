import crypto from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { describe, expect, inject, it } from 'vitest'
import { ApiClient, type ApiResponse } from './client'
import { createUser, db, schema, signedIn, TEST_PASSWORD, uniqueEmail } from './db'
import { BASE_URL } from './env'
import { GOOGLE_TEST_CLIENT } from './payment-mock'

/**
 * Connexion avec Google (cahier des charges §4.1, docs/qa/GOOGLE_OAUTH.md) face à un fournisseur OpenID Connect simulé :
 * state à usage unique lié au navigateur, nonce, PKCE S256, vérification complète du jeton d'identité, identifiant
 * Google stable (`sub`), aucune association automatique sur la seule adresse email.
 */
const mockUrl = () => inject('paymentMockUrl')

interface FlowOptions {
  mode?: 'login' | 'link'
  next?: string
  claims?: Record<string, unknown>
  forge?: boolean
  /** Modifie la requête de retour (state d'un autre parcours, code absent…). */
  callbackQuery?: (params: URLSearchParams) => void
  /** Client qui reçoit le retour de Google (autre navigateur : attaque par connexion forcée). */
  callbackClient?: ApiClient
}

const googleIdentity = (email = uniqueEmail('google')) => ({
  sub: `1${crypto.randomInt(10 ** 9, 10 ** 10 - 1)}${crypto.randomInt(10 ** 9, 10 ** 10 - 1)}`,
  email,
  email_verified: true,
  name: 'Awa Google',
})

async function startFlow(client: ApiClient, options: Pick<FlowOptions, 'mode' | 'next'> = {}) {
  const start = await client.post('/api/auth/google/start', { mode: options.mode ?? 'login', next: options.next })
  expect(start.status).toBe(200)
  return new URL(start.body.data.url as string)
}

/** Parcours complet : lancement, « consentement » chez Google (code enregistré dans le simulateur), retour. */
async function googleFlow(client: ApiClient, options: FlowOptions = {}): Promise<ApiResponse> {
  const authorize = await startFlow(client, options)
  const code = crypto.randomBytes(16).toString('hex')
  await fetch(`${mockUrl()}/__mock/google/codes`, {
    method: 'POST',
    body: JSON.stringify({
      code,
      codeChallenge: authorize.searchParams.get('code_challenge'),
      forge: options.forge,
      claims: { nonce: authorize.searchParams.get('nonce'), ...googleIdentity(), ...options.claims },
    }),
  })
  const query = new URLSearchParams({ code, state: authorize.searchParams.get('state')!, scope: 'openid email profile' })
  options.callbackQuery?.(query)
  return (options.callbackClient ?? client).get(`/api/auth/google/callback?${query}`)
}

const location = (response: ApiResponse) => response.headers.get('location') ?? ''

describe('Google : lancement du parcours', () => {
  it('annonce le fournisseur et construit une URL d\'autorisation complète (state, nonce, PKCE S256)', async () => {
    expect((await new ApiClient().get('/api/auth/providers')).body).toEqual({ data: { google: true } })
    const client = new ApiClient()
    const url = await startFlow(client)
    expect(url.searchParams.get('client_id')).toBe(GOOGLE_TEST_CLIENT.id)
    expect(url.searchParams.get('redirect_uri')).toBe(`${BASE_URL}/api/auth/google/callback`)
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('scope')).toBe('openid email profile')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('state')).toMatch(/^[\w-]{40,}$/)
    expect(url.searchParams.get('nonce')).toMatch(/^[\w-]{40,}$/)
    expect(url.searchParams.get('nonce')).not.toBe(url.searchParams.get('state'))
    expect(client.cookie('capali_oauth')).toBeTruthy()
  })

  it('exige le jeton CSRF (un site tiers ne peut pas lancer le parcours)', async () => {
    expect((await new ApiClient().post('/api/auth/google/start', { mode: 'login' }, { csrf: false })).status).toBe(403)
  })

  it('association : session obligatoire', async () => {
    expect((await new ApiClient().post('/api/auth/google/start', { mode: 'link' })).status).toBe(401)
  })
})

describe('Google : première connexion et inscription', () => {
  it('nouvelle adresse : formulaire d\'inscription (statut, CGU), puis compte vérifié sans mot de passe et session', async () => {
    const client = new ApiClient()
    const identity = googleIdentity()
    const callback = await googleFlow(client, { claims: identity })
    expect(callback.status).toBe(302)
    expect(location(callback)).toBe('/auth/google-signup')
    // Aucun compte n'est créé avant le consentement aux CGU.
    expect(await db.select().from(schema.users).where(eq(schema.users.email, identity.email))).toHaveLength(0)

    const pending = await client.get('/api/auth/google/pending')
    expect(pending.body.data).toEqual({ email: identity.email, name: 'Awa Google' })

    expect((await client.post('/api/auth/google/complete', { name: 'Awa Koffi', status: 'newcomer', acceptTerms: false })).status).toBe(400)
    const complete = await client.post('/api/auth/google/complete', { name: 'Awa Koffi', status: 'newcomer', acceptTerms: true, isAdmin: true })
    expect(complete.status).toBe(200)
    expect(client.cookie('capali_session')).toBeTruthy()

    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, identity.email))
    expect(user).toMatchObject({ isAdmin: false, passwordHash: null, status: 'newcomer' })
    expect(user?.emailVerifiedAt).toBeInstanceOf(Date)
    const [link] = await db.select().from(schema.oauthAccounts).where(eq(schema.oauthAccounts.userId, user!.id))
    expect(link).toMatchObject({ provider: 'google', providerAccountId: identity.sub, email: identity.email })
    // Le formulaire ne sert qu'une fois.
    expect((await client.get('/api/auth/google/pending')).status).toBe(404)

    // Connexion suivante : directe, par l'identifiant Google stable (même si l'adresse Google a changé).
    const again = new ApiClient()
    const login = await googleFlow(again, { claims: { ...identity, email: uniqueEmail('nouvelle-adresse') }, next: '/forum' })
    expect(location(login)).toBe('/forum')
    expect((await again.get('/api/auth/me')).body.data.id).toBe(user!.id)
  })

  it('adresse non vérifiée par Google : refus', async () => {
    const response = await googleFlow(new ApiClient(), { claims: { email_verified: false } })
    expect(location(response)).toBe('/auth/login?oauth=unverified_email')
  })

  it('compte existant avec la même adresse : aucune association automatique', async () => {
    const user = await createUser()
    const client = new ApiClient()
    const response = await googleFlow(client, { claims: { email: user.email.toUpperCase() } })
    expect(location(response)).toBe('/auth/login?oauth=account_exists')
    expect(client.cookie('capali_session')).toBeFalsy()
    expect(await db.select().from(schema.oauthAccounts).where(eq(schema.oauthAccounts.userId, user.id))).toHaveLength(0)
  })

  it('refus du consentement : retour propre sur la page de connexion', async () => {
    const response = await googleFlow(new ApiClient(), { callbackQuery: (query) => { query.delete('code'); query.set('error', 'access_denied') } })
    expect(location(response)).toBe('/auth/login?oauth=cancelled')
  })

  it('erreur du fournisseur : retour propre sur la page de connexion', async () => {
    const response = await googleFlow(new ApiClient(), { callbackQuery: (query) => { query.delete('code'); query.set('error', 'server_error') } })
    expect(location(response)).toBe('/auth/login?oauth=error')
  })

  it('compte suspendu : pas de session', async () => {
    const identity = googleIdentity()
    const user = await createUser({ email: identity.email, suspendedAt: new Date() })
    await db.insert(schema.oauthAccounts).values({ userId: user.id, provider: 'google', providerAccountId: identity.sub, email: identity.email })
    const client = new ApiClient()
    expect(location(await googleFlow(client, { claims: identity }))).toBe('/auth/login?oauth=suspended')
    expect(client.cookie('capali_session')).toBeFalsy()
  })

  it('compte supprimé : pas de session', async () => {
    const identity = googleIdentity()
    const user = await createUser({ deletedAt: new Date() })
    await db.insert(schema.oauthAccounts).values({ userId: user.id, provider: 'google', providerAccountId: identity.sub, email: identity.email })
    const client = new ApiClient()
    expect(location(await googleFlow(client, { claims: identity }))).toBe('/auth/login?oauth=error')
    expect(client.cookie('capali_session')).toBeFalsy()
  })
})

describe('Google : vérifications de sécurité', () => {
  it('jeton signé par une clé inconnue : refus', async () => {
    const client = new ApiClient()
    expect(location(await googleFlow(client, { forge: true }))).toBe('/auth/login?oauth=error')
    expect(client.cookie('capali_session')).toBeFalsy()
  })

  it.each([
    ['audience d\'un autre client', { aud: 'autre-client.apps.googleusercontent.com', azp: 'autre-client.apps.googleusercontent.com' }],
    ['émetteur inconnu', { iss: 'https://accounts.example.com' }],
    ['jeton expiré', { exp: Math.floor(Date.now() / 1000) - 600, iat: Math.floor(Date.now() / 1000) - 4200 }],
    ['nonce rejoué', { nonce: 'nonce-d-un-autre-parcours' }],
  ])('%s : refus', async (_label, claims) => {
    expect(location(await googleFlow(new ApiClient(), { claims }))).toBe('/auth/login?oauth=error')
  })

  it('PKCE : un code obtenu pour un autre parcours est refusé par Google', async () => {
    const client = new ApiClient()
    const authorize = await startFlow(client)
    const code = crypto.randomBytes(16).toString('hex')
    await fetch(`${mockUrl()}/__mock/google/codes`, {
      method: 'POST',
      body: JSON.stringify({ code, codeChallenge: crypto.randomBytes(32).toString('base64url'), claims: { nonce: authorize.searchParams.get('nonce'), ...googleIdentity() } }),
    })
    const response = await client.get(`/api/auth/google/callback?code=${code}&state=${authorize.searchParams.get('state')}`)
    expect(location(response)).toBe('/auth/login?oauth=error')
  })

  it('state : usage unique, inconnu ou utilisé depuis un autre navigateur refusé', async () => {
    expect(location(await googleFlow(new ApiClient(), { callbackQuery: query => query.set('state', 'state-inconnu') }))).toBe('/auth/login?oauth=state')
    expect(location(await googleFlow(new ApiClient(), { callbackQuery: query => query.delete('state') }))).toBe('/auth/login?oauth=state')
    // Connexion forcée : le lien de retour est ouvert dans le navigateur de la victime (sans le cookie du parcours).
    expect(location(await googleFlow(new ApiClient(), { callbackClient: new ApiClient() }))).toBe('/auth/login?oauth=state')

    const client = new ApiClient()
    let replay = ''
    const first = await googleFlow(client, { callbackQuery: (query) => { replay = query.toString() } })
    expect(location(first)).toBe('/auth/google-signup')
    expect(location(await client.get(`/api/auth/google/callback?${replay}`))).toBe('/auth/login?oauth=state')
  })

  it('redirection après connexion : chemin interne uniquement', async () => {
    const identity = googleIdentity()
    const user = await createUser({ email: identity.email })
    await db.insert(schema.oauthAccounts).values({ userId: user.id, provider: 'google', providerAccountId: identity.sub, email: identity.email })
    for (const next of ['https://evil.example/phish', '//evil.example', '/\\evil.example', '/api/admin/users']) {
      const response = await googleFlow(new ApiClient(), { claims: identity, next })
      expect(location(response)).toBe('/dashboard')
    }
  })
})

describe('Google : association depuis le profil', () => {
  it('associe, refuse une deuxième association, puis dissocie (mot de passe défini)', async () => {
    const { user, client } = await signedIn()
    const identity = googleIdentity()
    const response = await googleFlow(client, { mode: 'link', claims: identity })
    expect(location(response)).toBe('/dashboard/profile?google=linked')
    const profile = await client.get('/api/user/profile')
    expect(profile.body.data.externalAccounts.google).toMatchObject({ email: identity.email })
    expect(JSON.stringify(profile.body)).not.toContain('passwordHash')

    expect((await client.post('/api/auth/google/start', { mode: 'link' })).status).toBe(409)
    const audit = await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.targetId, user.id), eq(schema.auditLogs.action, 'account.google_linked')))
    expect(audit).toHaveLength(1)

    expect((await client.post('/api/auth/google/unlink', {})).status).toBe(200)
    expect(await db.select().from(schema.oauthAccounts).where(eq(schema.oauthAccounts.userId, user.id))).toHaveLength(0)
    // Le mot de passe fonctionne toujours.
    expect((await new ApiClient().post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(200)
  })

  it('compte Google déjà associé à un autre membre : refus', async () => {
    const identity = googleIdentity()
    const owner = await createUser()
    await db.insert(schema.oauthAccounts).values({ userId: owner.id, provider: 'google', providerAccountId: identity.sub, email: identity.email })
    const { user, client } = await signedIn()
    expect(location(await googleFlow(client, { mode: 'link', claims: identity }))).toBe('/dashboard/profile?google=already_linked')
    expect(await db.select().from(schema.oauthAccounts).where(eq(schema.oauthAccounts.userId, user.id))).toHaveLength(0)
  })

  it('session fermée entre le départ et le retour : refus', async () => {
    const { client } = await signedIn()
    const authorize = await startFlow(client, { mode: 'link' })
    await client.post('/api/auth/logout', {})
    const code = crypto.randomBytes(16).toString('hex')
    await fetch(`${mockUrl()}/__mock/google/codes`, {
      method: 'POST',
      body: JSON.stringify({ code, codeChallenge: authorize.searchParams.get('code_challenge'), claims: { nonce: authorize.searchParams.get('nonce'), ...googleIdentity() } }),
    })
    const response = await client.get(`/api/auth/google/callback?code=${code}&state=${authorize.searchParams.get('state')}`)
    expect(location(response)).toBe('/dashboard/profile?google=session')
  })

  it('compte sans mot de passe : dissociation refusée (le membre perdrait l\'accès)', async () => {
    const identity = googleIdentity()
    const { user, client } = await signedIn({ email: identity.email })
    await db.update(schema.users).set({ passwordHash: null }).where(eq(schema.users.id, user.id))
    await db.insert(schema.oauthAccounts).values({ userId: user.id, provider: 'google', providerAccountId: identity.sub, email: identity.email })
    expect((await client.post('/api/auth/google/unlink', {})).status).toBe(409)
  })
})
