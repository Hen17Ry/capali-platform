import { eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, db, getUser, schema, signedIn, signedInAdmin, TEST_PASSWORD, uniqueEmail } from './db'

const resource = {
  title: 'Ouvrir un compte bancaire',
  excerpt: 'Les étapes pour ouvrir un compte en France.',
  content: '<p>Étapes</p><script>alert(1)</script><a href="javascript:alert(1)">piège</a>',
  coverImage: '/s3/resources/123-abc.png',
  theme: 'banque',
  targetLevel: 'first_month',
  isDraft: false,
}

describe('accès administrateur', () => {
  it('refuse les membres et les visiteurs', async () => {
    const { client } = await signedIn()
    expect((await client.get('/api/admin/stats')).status).toBe(403)
    expect((await new ApiClient().get('/api/admin/stats')).status).toBe(401)
  })

  it('le détail d\'un membre n\'expose ni hash ni jeton de réinitialisation', async () => {
    const { client: admin } = await signedInAdmin()
    const { user } = await signedIn()
    const detail = await admin.get(`/api/admin/users/${user.id}`)
    expect(detail.status).toBe(200)
    expect(JSON.stringify(detail.body)).not.toMatch(/passwordHash|resetPasswordToken|\$2[aby]\$/)
  })

  it('la suspension coupe les sessions du membre et se lève', async () => {
    const { client: admin } = await signedInAdmin()
    const { user, client: member } = await signedIn()
    expect((await admin.patch(`/api/admin/users/${user.id}`, { action: 'suspend' })).status).toBe(200)
    expect((await member.get('/api/auth/me')).status).toBe(401)
    expect((await getUser(user.id))?.suspendedAt).toBeInstanceOf(Date)
    expect((await getUser(user.id))?.deletedAt).toBeNull()

    expect((await admin.patch(`/api/admin/users/${user.id}`, { action: 'unsuspend' })).status).toBe(200)
    expect((await getUser(user.id))?.suspendedAt).toBeNull()
  })

  it('un administrateur ne peut ni se suspendre ni retirer ses propres droits', async () => {
    const { user, client } = await signedInAdmin()
    expect((await client.patch(`/api/admin/users/${user.id}`, { isAdmin: false })).status).toBe(400)
    expect((await client.patch(`/api/admin/users/${user.id}`, { action: 'suspend' })).status).toBe(400)
  })
})

describe('contenus', () => {
  it('assainit le HTML des ressources à l\'enregistrement', async () => {
    const { client: admin } = await signedInAdmin()
    const created = await admin.post('/api/admin/resources', resource)
    expect(created.status).toBe(200)
    expect(created.body.data.content).toBe('<p>Étapes</p><a>piège</a>')
  })

  it('garde le texte brut tel quel (caractères spéciaux compris)', async () => {
    const { client: admin } = await signedInAdmin()
    const content = 'Budget < 500 € & caution > 1 mois\nDeuxième ligne'
    const created = await admin.post('/api/admin/resources', { ...resource, title: 'Budget logement', content })
    expect(created.status).toBe(200)
    expect(created.body.data.content).toBe(content)
    expect((await new ApiClient().get(`/api/resources/${created.body.data.id}`)).body.data.content).toBe(content)
  })

  it('une modification partielle ne touche pas aux autres champs', async () => {
    const { client: admin } = await signedInAdmin()
    const { body } = await admin.post('/api/admin/resources', resource)
    const id = body.data.id as string

    const patched = await admin.patch(`/api/admin/resources/${id}`, { title: 'Ouvrir un compte en ligne' })
    expect(patched.status).toBe(200)
    const [stored] = await db.select().from(schema.resources).where(eq(schema.resources.id, id))
    expect(stored).toMatchObject({
      title: 'Ouvrir un compte en ligne',
      isDraft: false,
      excerpt: resource.excerpt,
      coverImage: resource.coverImage,
      targetCountry: 'both',
    })
  })

  it('modifier le titre d\'un événement payant ne change pas son prix', async () => {
    const { client: admin } = await signedInAdmin()
    const created = await admin.post('/api/admin/events', {
      title: 'Gala annuel',
      type: 'france',
      city: 'Paris',
      eventDate: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      isPaid: true,
      priceEur: 20,
      isLimited: true,
      maxAttendees: 80,
    })
    expect(created.status).toBe(200)
    const id = created.body.data.id as string

    expect((await admin.patch(`/api/admin/events/${id}`, { title: 'Gala annuel 2027' })).status).toBe(200)
    const [stored] = await db.select().from(schema.events).where(eq(schema.events.id, id))
    expect(stored).toMatchObject({ title: 'Gala annuel 2027', isPaid: true, priceEur: 20, isLimited: true, maxAttendees: 80, city: 'Paris' })
  })

  it('les brouillons ne sont pas publics', async () => {
    const { client: admin } = await signedInAdmin()
    const { body } = await admin.post('/api/admin/resources', { ...resource, title: 'Brouillon secret', isDraft: true })
    expect((await new ApiClient().get(`/api/resources/${body.data.id}`)).status).toBe(404)
  })
})

async function createEvent(admin: ApiClient, overrides: Record<string, unknown> = {}) {
  const created = await admin.post('/api/admin/events', {
    title: 'Soirée d\'accueil',
    type: 'france',
    city: 'Lyon',
    eventDate: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    ...overrides,
  })
  expect(created.status).toBe(200)
  return created.body.data.id as string
}

describe('galeries et événements', () => {
  it('valide les galeries (événement existant, images de la plateforme ou https)', async () => {
    const { client: admin } = await signedInAdmin()
    const eventId = await createEvent(admin)

    const invalid = await admin.post('/api/admin/galleries', { eventId, images: ['javascript:alert(1)'] })
    expect(invalid.status).toBe(400)
    expect((await admin.post('/api/admin/galleries', { eventId, images: [] })).status).toBe(400)
    expect((await admin.post('/api/admin/galleries', { eventId: crypto.randomUUID(), images: ['/s3/galleries/1-a.png'] })).status).toBe(400)

    const created = await admin.post('/api/admin/galleries', { eventId, description: 'Photos', images: ['/s3/galleries/1-a.png', 'https://cdn.example.org/b.jpg'] })
    expect(created.status).toBe(200)
    const id = created.body.data.id as string

    expect((await admin.put(`/api/admin/galleries/${id}`, { eventId, images: ['/s3/galleries/2-b.webp'] })).status).toBe(200)
    expect((await admin.get(`/api/admin/galleries/${id}`)).body.data.images).toEqual(['/s3/galleries/2-b.webp'])
    expect((await admin.get('/api/admin/galleries/pas-un-uuid')).status).toBe(400)
    expect((await admin.delete(`/api/admin/galleries/${id}`)).status).toBe(200)
    expect((await admin.delete(`/api/admin/galleries/${id}`)).status).toBe(404)
  })

  it('refuse de supprimer un événement qui a des billets payés', async () => {
    const { client: admin } = await signedInAdmin()
    const eventId = await createEvent(admin, { isPaid: true, priceEur: 10 })
    await db.insert(schema.eventAttendees).values({
      eventId,
      name: 'Participante',
      email: uniqueEmail('billet'),
      paymentStatus: 'paid',
      paymentProvider: 'stripe',
      transactionId: `cs_test_${crypto.randomUUID()}`,
    })
    const response = await admin.delete(`/api/admin/events/${eventId}`)
    expect(response.status).toBe(409)
    expect(response.body.data.code).toBe('CONFLICT')

    const freeEvent = await createEvent(admin)
    expect((await admin.delete(`/api/admin/events/${freeEvent}`)).status).toBe(200)
    expect((await admin.get(`/api/admin/events/${freeEvent}`)).status).toBe(404)
  })
})

describe('candidatures mentors (cahier des charges §4.2, scénario 3.4)', () => {
  async function application() {
    const { user, client } = await signedIn({ status: 'mentor', name: 'Candidate Mentor' })
    await db.insert(schema.mentorProfiles).values({ userId: user.id, maxMentees: 2, currentProfession: 'Juriste' })
    return { user, client }
  }

  it('demande de compléments, retour en attente après mise à jour, puis validation ; tout est journalisé', async () => {
    const { client: admin, user: adminUser } = await signedInAdmin()
    const { user, client } = await application()

    const pending = await admin.get('/api/admin/mentors?filter=pending')
    expect(pending.body.data.some((mentor: { userId: string }) => mentor.userId === user.id)).toBe(true)

    expect((await admin.patch(`/api/admin/mentors/${user.id}`, { action: 'request_info' })).status).toBe(400)
    expect((await admin.patch(`/api/admin/mentors/${user.id}`, { action: 'request_info', note: 'Merci de préciser votre parcours en France.' })).status).toBe(200)
    const [asked] = await db.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, user.id))
    expect(asked).toMatchObject({ reviewStatus: 'info_requested', reviewNote: 'Merci de préciser votre parcours en France.', reviewedBy: adminUser.id })

    // Le candidat complète son profil : la candidature revient dans la file d'attente.
    expect((await client.patch('/api/user/profile', { presentation: 'Arrivée en France en 2015, juriste à Lyon depuis 2019, je connais bien les démarches.' })).status).toBe(200)
    const [back] = await db.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, user.id))
    expect(back?.reviewStatus).toBe('pending')

    expect((await admin.patch(`/api/admin/mentors/${user.id}`, { action: 'validate' })).status).toBe(200)
    const [validated] = await db.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, user.id))
    expect(validated).toMatchObject({ isValidated: true, reviewStatus: 'validated' })

    const audit = await db.select({ action: schema.auditLogs.action }).from(schema.auditLogs).where(eq(schema.auditLogs.targetId, user.id))
    expect(audit.map(entry => entry.action)).toEqual(expect.arrayContaining(['admin.mentor_request_info', 'admin.mentor_validate']))
    expect((await client.get('/api/notifications')).body.data.some((item: { type: string }) => item.type === 'mentor_application')).toBe(true)
  })

  it('refus motivé : le profil n\'apparaît pas dans l\'annuaire', async () => {
    const { client: admin } = await signedInAdmin()
    const { user } = await application()
    expect((await admin.patch(`/api/admin/mentors/${user.id}`, { action: 'refuse', note: 'Profil incomplet.' })).status).toBe(200)
    const [refused] = await db.select().from(schema.mentorProfiles).where(eq(schema.mentorProfiles.userId, user.id))
    expect(refused).toMatchObject({ isValidated: false, reviewStatus: 'refused', reviewNote: 'Profil incomplet.' })
    const directory = await new ApiClient().get('/api/mentors')
    expect(directory.body.data.some((mentor: { id: string }) => mentor.id === user.id)).toBe(false)
  })
})

describe('liste des membres : recherche, filtres et tri', () => {
  it('filtre par situation, rôle et état du compte, trie par nom, rejette une valeur inconnue', async () => {
    const { client: admin } = await signedInAdmin()
    const tag = `filtre${Date.now()}`
    const zoe = await createUser({ name: `Zoé ${tag}`, status: 'mentor' })
    const ali = await createUser({ name: `Ali ${tag}`, status: 'newcomer', suspendedAt: new Date() })
    const ben = await createUser({ name: `Ben ${tag}`, status: 'newcomer', emailVerifiedAt: null })
    const list = async (query: string) => {
      const response = await admin.get(`/api/admin/users?search=${tag}&${query}`)
      expect(response.status).toBe(200)
      return response.body.data.map((row: { id: string }) => row.id)
    }
    expect(await list('sort=name')).toEqual([ali.id, ben.id, zoe.id])
    expect(await list('status=mentor')).toEqual([zoe.id])
    expect(await list('state=suspended')).toEqual([ali.id])
    expect(await list('state=unverified')).toEqual([ben.id])
    expect(await list('state=active')).toEqual([zoe.id])
    expect(await list('role=admin')).toEqual([])
    expect((await admin.get('/api/admin/users?sort=password')).status).toBe(400)
    expect((await admin.get('/api/admin/users?status=admin')).status).toBe(400)
  })
})

describe('membres : avertissement et suppression par l\'équipe', () => {
  it('avertit un membre (email, notification, journal) sans copier le message dans le journal', async () => {
    const { client: admin } = await signedInAdmin()
    const { user, client } = await signedIn()
    expect((await admin.post(`/api/admin/users/${user.id}/warn`, { message: 'court' })).status).toBe(400)
    expect((await client.post(`/api/admin/users/${user.id}/warn`, { message: 'Message d\'avertissement de test.' })).status).toBe(403)
    expect((await admin.post(`/api/admin/users/${user.id}/warn`, { message: 'Merci de respecter les règles du forum.' })).status).toBe(200)
    const [entry] = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.targetId, user.id))
    expect(entry?.action).toBe('admin.user_warned')
    expect(JSON.stringify(entry)).not.toContain('règles du forum')
    expect((await client.get('/api/notifications')).body.data[0].type).toBe('admin_message')
  })

  const REASON = 'Compte créé en double, à la demande du membre.'

  it('supprime un compte après confirmation saisie, mot de passe et motif (anonymisation), jamais le sien', async () => {
    const { client: admin, user: adminUser } = await signedInAdmin()
    const { user, client } = await signedIn()
    const remove = (id: string, body: Record<string, unknown>) => admin.request('DELETE', `/api/admin/users/${id}`, { body })
    expect((await remove(user.id, { confirmation: 'oui', password: TEST_PASSWORD, reason: REASON })).status).toBe(400)
    expect((await remove(user.id, { confirmation: 'SUPPRIMER', password: TEST_PASSWORD })).status).toBe(400)
    expect((await remove(user.id, { confirmation: 'SUPPRIMER', password: TEST_PASSWORD, reason: 'court' })).status).toBe(400)
    expect((await remove(adminUser.id, { confirmation: 'SUPPRIMER', password: TEST_PASSWORD, reason: REASON })).status).toBe(400)
    expect(await getUser(user.id)).toMatchObject({ deletedAt: null })

    const done = await remove(user.id, { confirmation: 'SUPPRIMER', password: TEST_PASSWORD, reason: REASON })
    expect(done.status).toBe(200)
    const deleted = await getUser(user.id)
    expect(deleted?.deletedAt).toBeInstanceOf(Date)
    expect(deleted?.email).not.toBe(user.email)
    expect((await client.get('/api/auth/me')).status).toBe(401)
    const [entry] = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.targetId, user.id))
    expect(entry).toMatchObject({ actorId: adminUser.id, action: 'admin.user_deleted', metadata: { reason: REASON, verifiedBy: 'password' } })
    expect(JSON.stringify(entry)).not.toContain(TEST_PASSWORD)
  })

  it('PD-13 : refuse sans le mot de passe de l\'administrateur et consigne la tentative', async () => {
    const { client: admin, user: adminUser } = await signedInAdmin()
    const { user } = await signedIn()
    const missing = await admin.request('DELETE', `/api/admin/users/${user.id}`, { body: { confirmation: 'SUPPRIMER', reason: REASON } })
    expect(missing.status).toBe(400)
    expect(missing.body.data.field).toBe('password')
    const wrong = await admin.request('DELETE', `/api/admin/users/${user.id}`, { body: { confirmation: 'SUPPRIMER', password: 'mauvais-mot-de-passe', reason: REASON } })
    expect(wrong.status).toBe(400)
    expect(await getUser(user.id)).toMatchObject({ deletedAt: null })
    const attempts = await db.select().from(schema.auditLogs).where(eq(schema.auditLogs.targetId, user.id))
    expect(attempts.map(entry => entry.action)).toEqual(['admin.user_delete_refused', 'admin.user_delete_refused'])
    expect(attempts.every(entry => entry.actorId === adminUser.id)).toBe(true)
    expect(JSON.stringify(attempts)).not.toContain('mauvais-mot-de-passe')
  })

  it('PD-13 : un compte administrateur ne peut pas être supprimé directement (dernier administrateur protégé)', async () => {
    const { client: admin } = await signedInAdmin()
    const { user: otherAdmin, client: otherClient } = await signedInAdmin()
    const refused = await admin.request('DELETE', `/api/admin/users/${otherAdmin.id}`, { body: { confirmation: 'SUPPRIMER', password: TEST_PASSWORD, reason: REASON } })
    expect(refused.status).toBe(409)
    expect(await getUser(otherAdmin.id)).toMatchObject({ deletedAt: null, isAdmin: true })
    expect((await otherClient.get('/api/auth/me')).status).toBe(200)
    // Membre non administrateur : aucun accès à la route.
    const { client: member } = await signedIn()
    expect((await member.request('DELETE', `/api/admin/users/${otherAdmin.id}`, { body: { confirmation: 'SUPPRIMER', password: TEST_PASSWORD, reason: REASON } })).status).toBe(403)
  })

  it('PD-13 : au plus 10 suppressions par heure et par administrateur', async () => {
    const { client: admin } = await signedInAdmin()
    const members = await Promise.all(Array.from({ length: 11 }, () => signedIn()))
    const statuses: number[] = []
    for (const { user } of members) {
      statuses.push((await admin.request('DELETE', `/api/admin/users/${user.id}`, { body: { confirmation: 'SUPPRIMER', password: TEST_PASSWORD, reason: REASON } })).status)
    }
    expect(statuses.slice(0, 10).every(status => status === 200)).toBe(true)
    expect(statuses[10]).toBe(429)
    expect(await getUser(members[10]!.user.id)).toMatchObject({ deletedAt: null })
  }, 60_000) // onze comptes créés puis dix anonymisations complètes
})

describe('journal d\'audit et tableau de bord', () => {
  it('journal : réservé aux administrateurs, filtrable par action et par cible', async () => {
    const { client: admin } = await signedInAdmin()
    const { user } = await signedIn()
    const { client: member } = await signedIn()
    await admin.patch(`/api/admin/users/${user.id}`, { action: 'suspend' })
    await admin.patch(`/api/admin/users/${user.id}`, { action: 'unsuspend' })

    expect((await member.get('/api/admin/audit')).status).toBe(403)
    expect((await new ApiClient().get('/api/admin/audit')).status).toBe(401)
    const log = await admin.get(`/api/admin/audit?targetType=user&targetId=${user.id}`)
    expect(log.status).toBe(200)
    expect(log.body.data.map((entry: { action: string }) => entry.action)).toEqual(['admin.user_unsuspended', 'admin.user_suspended'])
    expect(log.body.data[0].actorName).toBe('Admin Test')
    expect((await admin.get('/api/admin/audit?action=admin.user_')).body.data.length).toBeGreaterThanOrEqual(2)
    expect((await admin.get('/api/admin/audit?action=DROP TABLE')).status).toBe(400)
  })

  it('statistiques : inscriptions sur 12 mois, mises en relation du mois, ressources les plus consultées, événements à venir', async () => {
    const { client: admin } = await signedInAdmin()
    const [created] = await db.insert(schema.resources).values({ title: 'Ressource consultée', excerpt: 'Résumé', content: '<p>Texte</p>', theme: 'banque', targetLevel: 'first_month', isDraft: false }).returning()
    await new ApiClient().get(`/api/resources/${created!.id}`)

    const stats = await admin.get('/api/admin/stats')
    expect(stats.status).toBe(200)
    const data = stats.body.data
    expect(data.users.byMonth).toHaveLength(12)
    expect(data.users.byMonth.at(-1).count).toBeGreaterThanOrEqual(1)
    expect(data.mentorships).toEqual(expect.objectContaining({ pending: expect.any(Number), accepted: expect.any(Number), newThisMonth: expect.any(Number) }))
    expect(data.topResources.some((item: { id: string, viewCount: number }) => item.id === created!.id && item.viewCount >= 1)).toBe(true)
    expect(Array.isArray(data.upcomingEventList)).toBe(true)
  })
})

describe('chiffres publics de la page d\'accueil', () => {
  it('uniquement des totaux réels, masqués sous le seuil de publication', async () => {
    const response = await new ApiClient().get('/api/public/stats')
    expect(response.status).toBe(200)
    const data = response.body.data as Record<string, number | null>
    expect(Object.keys(data).sort()).toEqual(['countries', 'events', 'members', 'mentors', 'mentorships', 'minimum', 'resources', 'upcomingEvents'])
    for (const key of ['members', 'mentors', 'resources', 'events', 'mentorships'] as const) {
      expect(data[key] === null || (data[key] as number) >= data.minimum!).toBe(true)
    }
    const [{ value: members } = { value: 0 }] = await db.select({ value: sql<number>`count(*)::int` }).from(schema.users)
      .where(sql`${schema.users.deletedAt} is null and ${schema.users.suspendedAt} is null and ${schema.users.isAdmin} = false and ${schema.users.emailVerifiedAt} is not null`)
    // Valeur mise en cache 10 minutes : elle ne dépasse jamais le total réel.
    if (data.members !== null) expect(data.members).toBeLessThanOrEqual(members)
  })
})
