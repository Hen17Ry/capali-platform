import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { db, getUser, schema, signedIn, signedInAdmin, uniqueEmail } from './db'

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
