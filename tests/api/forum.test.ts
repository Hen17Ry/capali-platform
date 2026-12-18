import crypto from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { db, schema, signedIn, signedInAdmin } from './db'

const thread = (title = 'Trouver un logement à Lyon') => ({
  title,
  content: 'Bonjour, des conseils pour trouver un logement étudiant à Lyon ?',
  category: 'logement',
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

describe('forum : catégories, recherche et vues', () => {
  it('catégories = thèmes des ressources ; anciens libellés acceptés et convertis', async () => {
    const { client } = await signedIn()
    const legacy = await client.post('/api/forum/threads', { ...thread(), category: 'Démarches Administratives' })
    expect(legacy.status).toBe(200)
    const id = legacy.body.data._id as string
    expect((await new ApiClient().get(`/api/forum/threads/${id}`)).body.data.thread.category).toBe('droits')
    const listed = await new ApiClient().get('/api/forum/threads?category=droits&limit=50')
    expect(listed.body.data.some((item: { _id: string }) => item._id === id)).toBe(true)
    expect((await client.post('/api/forum/threads', { ...thread(), category: 'sante' })).status).toBe(200)
  })

  it('recherche par mot-clé dans le titre et le message', async () => {
    const { client } = await signedIn()
    const word = `mot${crypto.randomBytes(4).toString('hex')}`
    const id = await createThread(client, 'Titre sans le mot recherché')
    expect((await client.put(`/api/forum/threads/${id}`, { title: 'Titre sans le mot recherché', content: `Le contenu contient ${word} quelque part.` })).status).toBe(200)
    const found = await new ApiClient().get(`/api/forum/threads?search=${word}`)
    expect(found.body.data.map((item: { _id: string }) => item._id)).toEqual([id])
  })

  it('une vue par visiteur : recharger la page ne gonfle pas le compteur (P3-12)', async () => {
    const { client } = await signedIn()
    const id = await createThread(client)
    const visitor = new ApiClient()
    const first = await visitor.get(`/api/forum/threads/${id}`)
    const again = await visitor.get(`/api/forum/threads/${id}`)
    expect(again.body.data.thread.viewCount).toBe(first.body.data.thread.viewCount)
    const other = await new ApiClient().get(`/api/forum/threads/${id}`)
    expect(other.body.data.thread.viewCount).toBe(first.body.data.thread.viewCount + 1)
  })

  it('réponses paginées et réponse à une réponse (un seul niveau)', async () => {
    const { client } = await signedIn()
    const id = await createThread(client)
    const first = await client.post(`/api/forum/threads/${id}/posts`, { content: 'Première réponse' })
    const nested = await client.post(`/api/forum/threads/${id}/posts`, { content: 'Réponse à la première', parentId: first.body.data._id })
    expect(nested.status).toBe(200)
    expect(nested.body.data.parentId).toBe(first.body.data._id)
    expect((await client.post(`/api/forum/threads/${id}/posts`, { content: 'Trop profond', parentId: nested.body.data._id })).status).toBe(400)
    const detail = await new ApiClient().get(`/api/forum/threads/${id}?page=1`)
    expect(detail.body.meta).toMatchObject({ page: 1, perPage: 50, total: 2, totalPages: 1 })
  })
})

describe('forum : notifications', () => {
  const forumNotifications = (userId: string) => db.select().from(schema.notifications)
    .where(and(eq(schema.notifications.userId, userId), inArray(schema.notifications.type, ['forum_reply', 'forum_mention'])))

  it('réponse : l\'auteur est prévenu dans la cloche ; mention : seuls les participants mentionnés', async () => {
    const tag = crypto.randomBytes(3).toString('hex')
    const { user: author, client: authorClient } = await signedIn({ name: `Auteur${tag} Test` })
    const { user: helper, client: helperClient } = await signedIn({ name: `Aide${tag} Test` })
    const { user: outsider } = await signedIn({ name: `Externe${tag} Test` })
    const { user: muted, client: mutedClient } = await signedIn({ name: `Discret${tag} Test`, notifInApp: false })
    const id = await createThread(authorClient, 'Ouvrir un compte bancaire')

    expect((await helperClient.post(`/api/forum/threads/${id}/posts`, { content: 'Essaie une banque en ligne.' })).status).toBe(200)
    expect((await mutedClient.post(`/api/forum/threads/${id}/posts`, { content: 'Je suis la discussion.' })).status).toBe(200)
    await expect.poll(async () => (await forumNotifications(author.id)).length).toBe(2)
    const [reply] = await forumNotifications(author.id)
    expect(reply).toMatchObject({ type: 'forum_reply', payload: { link: `/forum/${id}`, params: { title: 'Ouvrir un compte bancaire' } } })

    const mention = await authorClient.post(`/api/forum/threads/${id}/posts`, { content: `Merci @Aide${tag}, et @Externe${tag} ? @Discret${tag}` })
    expect(mention.status).toBe(200)
    await expect.poll(async () => (await forumNotifications(helper.id)).map(row => row.type)).toEqual(['forum_mention'])
    expect(await forumNotifications(outsider.id)).toHaveLength(0)
    expect(await forumNotifications(muted.id)).toHaveLength(0)
    expect(await forumNotifications(author.id)).toHaveLength(2)
  })
})

describe('forum : modération par l\'équipe', () => {
  it('épingler, fermer, rouvrir, désépingler : réservé aux administrateurs et journalisé', async () => {
    const { client: author, user } = await signedIn()
    const id = await createThread(author, 'Discussion à modérer')
    expect((await author.patch(`/api/admin/forum/threads/${id}`, { action: 'pin' })).status).toBe(403)
    expect((await new ApiClient().patch(`/api/admin/forum/threads/${id}`, { action: 'pin' })).status).toBe(401)

    const { client: admin, user: adminUser } = await signedInAdmin()
    expect((await admin.patch(`/api/admin/forum/threads/${id}`, { action: 'explode' })).status).toBe(400)
    expect((await admin.patch('/api/admin/forum/threads/0123456789abcdef01234567', { action: 'pin' })).status).toBe(404)

    const pinned = await admin.patch(`/api/admin/forum/threads/${id}`, { action: 'pin' })
    expect(pinned.body.data.isPinned).toBe(true)
    // Épinglée : en tête de liste, quel que soit le tri.
    await createThread(author, 'Discussion plus récente')
    for (const sort of ['newest', 'popular']) {
      const list = await new ApiClient().get(`/api/forum/threads?sort=${sort}&limit=50`)
      const firstUnpinned = list.body.data.findIndex((item: { isPinned: boolean }) => !item.isPinned)
      const index = list.body.data.findIndex((item: { _id: string }) => item._id === id)
      expect(index).toBeGreaterThanOrEqual(0)
      expect(firstUnpinned === -1 || index < firstUnpinned).toBe(true)
    }

    // Fermée : plus de réponse ni de modification, sauf pour l'équipe ; lecture toujours possible.
    const reply = await author.post(`/api/forum/threads/${id}/posts`, { content: 'Réponse avant fermeture' })
    expect((await admin.patch(`/api/admin/forum/threads/${id}`, { action: 'close' })).body.data.isClosed).toBe(true)
    expect((await author.post(`/api/forum/threads/${id}/posts`, { content: 'Encore une réponse' })).status).toBe(403)
    expect((await author.put(`/api/forum/threads/${id}`, { title: 'Titre modifié après fermeture', content: thread().content })).status).toBe(403)
    expect((await author.put(`/api/forum/posts/${reply.body.data._id}`, { content: 'Réponse modifiée après fermeture' })).status).toBe(403)
    expect((await admin.put(`/api/forum/threads/${id}`, { title: 'Titre corrigé par l\'équipe', content: thread().content })).status).toBe(200)
    expect((await new ApiClient().get(`/api/forum/threads/${id}`)).status).toBe(200)

    expect((await admin.patch(`/api/admin/forum/threads/${id}`, { action: 'reopen' })).body.data.isClosed).toBe(false)
    expect((await author.post(`/api/forum/threads/${id}/posts`, { content: 'Réponse après réouverture' })).status).toBe(200)
    expect((await admin.patch(`/api/admin/forum/threads/${id}`, { action: 'unpin' })).body.data.isPinned).toBe(false)

    const audit = await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.targetType, 'forum_thread'), eq(schema.auditLogs.targetId, id)))
    expect(audit.map(entry => entry.action).sort()).toEqual(['forum.thread_close', 'forum.thread_pin', 'forum.thread_reopen', 'forum.thread_unpin'])
    expect(audit.every(entry => entry.actorId === adminUser.id)).toBe(true)
    // L'auteur est prévenu de la fermeture et de la réouverture.
    const notifications = await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, user.id), eq(schema.notifications.type, 'forum_moderation')))
    expect(notifications).toHaveLength(2)
  })

  it('signalement : masquer, avertir l\'auteur, supprimer — chaque décision est journalisée', async () => {
    const { client: author, user } = await signedIn()
    const { client: reporter } = await signedIn()
    const { client: admin } = await signedInAdmin()

    const hidden = await createThread(author, 'Contenu à masquer')
    await reporter.post('/api/forum/report', { targetType: 'thread', targetId: hidden, reason: 'Hors sujet' })
    expect((await admin.patch(`/api/admin/reports/${hidden}`, { action: 'hide', type: 'thread' })).status).toBe(200)
    expect((await new ApiClient().get(`/api/forum/threads/${hidden}`)).status).toBe(404)
    // Traité : il quitte la file de modération.
    const queue = await admin.get('/api/admin/reports')
    expect(queue.body.data.some((item: { id: string }) => item.id === hidden)).toBe(false)

    const warned = await createThread(author, 'Contenu qui mérite un avertissement')
    await reporter.post('/api/forum/report', { targetType: 'thread', targetId: warned, reason: 'Propos déplacés' })
    expect((await admin.patch(`/api/admin/reports/${warned}`, { action: 'warn_user', type: 'thread', message: 'Merci de rester courtois.' })).status).toBe(200)

    const actions = await db.select({ action: schema.auditLogs.action }).from(schema.auditLogs)
      .where(eq(schema.auditLogs.targetType, 'thread'))
    expect(actions.map(entry => entry.action)).toEqual(expect.arrayContaining(['moderation.content_hidden', 'moderation.user_warned']))
    const notified = await db.select().from(schema.notifications).where(and(eq(schema.notifications.userId, user.id), eq(schema.notifications.type, 'forum_moderation')))
    expect(notified).toHaveLength(2)
  })
})
