import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { signedIn, signedInAdmin } from './db'

const thread = (title = 'Trouver un logement à Lyon') => ({
  title,
  content: 'Bonjour, des conseils pour trouver un logement étudiant à Lyon ?',
  category: 'Logement',
  tags: ['lyon'],
})

async function createThread(client: ApiClient, title?: string) {
  const response = await client.post('/api/forum/threads', thread(title))
  expect(response.status).toBe(200)
  return response.body.data._id as string
}

describe('forum', () => {
  it('exige un email confirmé pour publier', async () => {
    const { client } = await signedIn({ emailVerifiedAt: null })
    const response = await client.post('/api/forum/threads', thread())
    expect(response.status).toBe(403)
    expect(response.body.data.code).toBe('EMAIL_NOT_VERIFIED')
  })

  it('refuse une catégorie inconnue', async () => {
    const { client } = await signedIn()
    expect((await client.post('/api/forum/threads', { ...thread(), category: 'Hack' })).status).toBe(400)
  })

  it('publie, liste et répond', async () => {
    const { client: alice } = await signedIn({ name: 'Alice' })
    const { client: bob } = await signedIn({ name: 'Bob' })
    const id = await createThread(alice, 'Ouvrir un compte en banque')
    const reply = await bob.post(`/api/forum/threads/${id}/posts`, { content: 'Regarde du côté des banques en ligne.' })
    expect(reply.status).toBe(200)

    const detail = await new ApiClient().get(`/api/forum/threads/${id}`)
    expect(detail.status).toBe(200)
    expect(JSON.stringify(detail.body)).toContain('Regarde du côté des banques en ligne.')
  })

  it('seul l\'auteur peut modifier sa discussion', async () => {
    const { client: alice } = await signedIn()
    const { client: bob } = await signedIn()
    const id = await createThread(alice)
    expect((await bob.put(`/api/forum/threads/${id}`, { title: 'Piraté !!!', content: 'contenu remplacé par bob' })).status).toBe(403)
    expect((await alice.put(`/api/forum/threads/${id}`, { title: 'Titre corrigé', content: 'Contenu corrigé par son autrice.' })).status).toBe(200)
  })

  it('rejette les identifiants invalides et neutralise les expressions régulières de recherche', async () => {
    const client = new ApiClient()
    expect((await client.get('/api/forum/threads/not-an-id')).status).toBe(400)
    const search = await client.get('/api/forum/threads?search=(.*')
    expect(search.status).toBe(200)
  })

  it('un contenu signalé est masqué au public, et les signalements restent privés', async () => {
    const { client: alice } = await signedIn()
    const { client: bob } = await signedIn()
    const id = await createThread(alice, 'Discussion à signaler')

    const report = await bob.post('/api/forum/report', { targetType: 'thread', targetId: id, reason: 'Contenu inapproprié' })
    expect(report.status).toBe(200)
    // Second signalement du même membre : sans effet (le compteur reste à 1).
    expect((await bob.post('/api/forum/report', { targetType: 'thread', targetId: id, reason: 'Encore une fois' })).status).toBe(200)

    expect((await new ApiClient().get(`/api/forum/threads/${id}`)).status).toBe(404)
    const own = await alice.get(`/api/forum/threads/${id}`)
    expect(own.status).toBe(200)
    expect(JSON.stringify(own.body)).not.toContain('reports')
    expect(JSON.stringify(own.body)).not.toContain('Contenu inapproprié')

    const { client: admin } = await signedInAdmin()
    const queue = await admin.get('/api/admin/reports')
    const entry = queue.body.data.find((item: { id: string }) => item.id === id)
    expect(entry).toMatchObject({ isHidden: true, reportCount: 1 })

    const dismiss = await admin.patch(`/api/admin/reports/${id}`, { action: 'dismiss', type: 'thread' })
    expect(dismiss.status).toBe(200)
    expect((await new ApiClient().get(`/api/forum/threads/${id}`)).status).toBe(200)
  })

  it('signaler son propre contenu est sans effet (il reste visible)', async () => {
    const { client } = await signedIn()
    const id = await createThread(client)
    expect((await client.post('/api/forum/report', { targetType: 'thread', targetId: id, reason: 'auto-signalement' })).status).toBe(200)
    expect((await new ApiClient().get(`/api/forum/threads/${id}`)).status).toBe(200)
  })
})
