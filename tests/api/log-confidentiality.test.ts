import crypto from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, db, getUser, schema, uniqueEmail } from './db'
import { mockPwned } from './payments-helpers'
import { startSecondaryServer, type SecondaryServer } from './secondary-server'
import { hashToken, signAsServer } from './tokens'

/**
 * P3-4 / P3-5 (mission 3 §6) : un serveur réel est lancé avec le niveau de journalisation le plus bavard, on
 * parcourt les parcours sensibles, puis on cherche les secrets dans tout ce qu'il a écrit.
 */
let server: SecondaryServer

beforeAll(async () => {
  server = await startSecondaryServer({ NUXT_LOG_LEVEL: 'debug' })
}, 60_000)

afterAll(async () => {
  await server?.stop()
})

describe('confidentialité des journaux', () => {
  it('ni jeton, ni mot de passe, ni cookie de session, ni adresse email complète dans les journaux', async () => {
    await mockPwned({ down: false })
    const email = uniqueEmail('journal')
    const firstPassword = `premiere phrase ${crypto.randomBytes(4).toString('hex')}`
    const secondPassword = `seconde phrase ${crypto.randomBytes(4).toString('hex')}`
    const client = new ApiClient(server.url)

    const registered = await client.post('/api/auth/register', { name: 'Awa Koffi', email, password: firstPassword, status: 'newcomer', acceptTerms: true })
    expect(registered.status).toBe(200)
    // Inscription sans session (PD-02) : connexion explicite, dont le cookie ne doit pas apparaître dans les journaux.
    await client.login(email, firstPassword)
    const sessionCookie = client.cookie('capali_session')
    expect(sessionCookie).toBeTruthy()
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email))

    // Confirmation d'adresse : ancien lien (jeton dans l'URL) puis nouvelle page (jeton dans le corps).
    const verifyToken = signAsServer('verify-email', `${user!.id}:${email}`, 3600)
    expect((await new ApiClient(server.url).get(`/api/auth/verify-email?token=${encodeURIComponent(verifyToken)}`)).status).toBe(302)
    expect((await new ApiClient(server.url).post('/api/auth/verify-email', { token: verifyToken })).body).toEqual({ success: true, status: 'already' })

    // Mot de passe oublié puis réinitialisation (le jeton est posé directement, comme le ferait l'email).
    expect((await new ApiClient(server.url).post('/api/auth/forgot-password', { email })).status).toBe(200)
    const resetToken = crypto.randomBytes(32).toString('hex')
    await db.update(schema.users).set({ resetPasswordToken: hashToken(resetToken), resetPasswordExpires: new Date(Date.now() + 3600_000) }).where(eq(schema.users.id, user!.id))
    expect((await new ApiClient(server.url).post('/api/auth/reset-password', { token: resetToken, newPassword: secondPassword })).status).toBe(200)
    // Jeton déjà utilisé : refus, sans le citer dans les journaux.
    expect((await new ApiClient(server.url).post('/api/auth/reset-password', { token: resetToken, newPassword: secondPassword })).status).toBe(400)

    // Connexions (échec puis succès) et requêtes portant des en-têtes d'authentification.
    expect((await new ApiClient(server.url).post('/api/auth/login', { email, password: firstPassword })).status).toBe(401)
    const again = new ApiClient(server.url)
    await again.login(email, secondPassword)
    const bearer = `bearer-${crypto.randomBytes(8).toString('hex')}`
    await again.get('/api/auth/me', { headers: { authorization: `Bearer ${bearer}` } })
    // Requête refusée par la protection CSRF : journalisée (événement de sécurité) sans le cookie.
    expect((await again.post('/api/auth/logout', {}, { csrf: false })).status).toBe(403)

    await new Promise(resolve => setTimeout(resolve, 300))
    const logs = server.logs.join('')
    expect(logs.length).toBeGreaterThan(0)
    for (const secret of [resetToken, verifyToken, firstPassword, secondPassword, sessionCookie!, bearer, email]) {
      expect(logs.includes(secret), `secret présent dans les journaux : ${secret.slice(0, 12)}…`).toBe(false)
    }
    // Les événements de sécurité restent traçables (par identifiant, sans donnée sensible).
    expect(logs).toContain('auth.password_reset_requested')
    expect(logs).toContain('auth.password_reset_completed')
    expect(logs).toContain('security.csrf_rejected')
    expect(logs).toContain(user!.id)
    expect((await getUser(user!.id))?.emailVerifiedAt).toBeInstanceOf(Date)
  })

  it('la page de confirmation reçoit le jeton dans le fragment ; un jeton invalide est refusé', async () => {
    const user = await createUser({ emailVerifiedAt: null })
    const token = signAsServer('verify-email', `${user.id}:${user.email}`, 3600)
    const response = await new ApiClient().post('/api/auth/verify-email', { token })
    expect(response.body).toEqual({ success: true, status: 'verified' })
    expect((await getUser(user.id))?.emailVerifiedAt).toBeInstanceOf(Date)

    const forged = await new ApiClient().post('/api/auth/verify-email', { token: `${user.id}:${user.email}` })
    expect(forged.status).toBe(400)
    const page = await new ApiClient().get('/auth/verify-email', { headers: { accept: 'text/html' } })
    expect(page.status).toBe(200)
  })

  it('aucun en-tête x-powered-by sur les pages, les données de page et l\'API', async () => {
    for (const path of ['/', '/auth/login', '/api/health']) {
      const response = await new ApiClient().get(path, { headers: { accept: path.startsWith('/api') ? 'application/json' : 'text/html' } })
      expect(response.headers.get('x-powered-by'), path).toBeNull()
    }
  })
})
