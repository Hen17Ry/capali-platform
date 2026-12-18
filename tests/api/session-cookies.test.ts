import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, getUser, signedIn, TEST_PASSWORD } from './db'

/**
 * Mission 3 §11 et ADR-0006 : SameSite=Lax est conservé, à condition que les protections complémentaires tiennent
 * (Lax envoie le cookie de session lors d'une navigation GET venue d'un autre site).
 */
describe('cookie de session SameSite=Lax : protections complémentaires', () => {
  it('nouvelle session à chaque connexion : l\'ancien identifiant ne vaut plus rien (fixation de session)', async () => {
    const user = await createUser()
    const client = new ApiClient()
    await client.login(user.email)
    const first = client.cookie('capali_session')!
    expect((await client.post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(200)
    const second = client.cookie('capali_session')!
    expect(second).not.toBe(first)

    const replay = new ApiClient()
    replay.setCookie('capali_session', first)
    expect((await replay.get('/api/auth/me')).status).toBe(401)
    expect((await client.get('/api/auth/me')).status).toBe(200)
  })

  it('un identifiant de session inventé n\'est jamais adopté à la connexion', async () => {
    const user = await createUser()
    const client = new ApiClient()
    client.setCookie('capali_session', 'identifiant-impose-par-un-tiers-0123456789abcdef')
    expect((await client.post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(200)
    expect(client.cookie('capali_session')).not.toBe('identifiant-impose-par-un-tiers-0123456789abcdef')
  })

  it('requête intersite avec le cookie de session : refusée sans jeton CSRF ou depuis une autre origine', async () => {
    const { user, client } = await signedIn({ bio: 'bio initiale' })
    // Formulaire posté depuis un autre site : le navigateur joint le cookie (si SameSite le permet), pas l'en-tête.
    const formPost = await client.request('PATCH', '/api/user/profile', { body: { bio: 'modifiée' }, csrf: false })
    expect(formPost.status).toBe(403)
    const otherOrigin = await client.request('PATCH', '/api/user/profile', { body: { bio: 'modifiée' }, headers: { origin: 'https://site-tiers.example' } })
    expect(otherOrigin.status).toBe(403)
    const forgedToken = await client.request('PATCH', '/api/user/profile', { body: { bio: 'modifiée' }, headers: { 'x-csrf-token': 'x'.repeat(43) } })
    expect(forgedToken.status).toBe(403)
    expect((await getUser(user.id))?.bio).toBe('bio initiale')
  })

  it('la déconnexion révoque la session côté serveur', async () => {
    const { client } = await signedIn()
    const session = client.cookie('capali_session')!
    expect((await client.post('/api/auth/logout', {})).status).toBe(200)
    const replay = new ApiClient()
    replay.setCookie('capali_session', session)
    expect((await replay.get('/api/auth/me')).status).toBe(401)
  })
})
