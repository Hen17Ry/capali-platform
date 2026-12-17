/**
 * Tests de non-régression du contre-audit (docs/qa/COUNTER_AUDIT.md) : un bloc par constat CA-xx.
 * Chaque test a d'abord été écrit pour reproduire le défaut (échec), puis la correction l'a fait passer.
 */
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { db, schema, signedIn, signedInAdmin, uniqueEmail } from './db'

async function createEvent(title = 'Atelier logement') {
  const [evt] = await db.insert(schema.events)
    .values({ title, type: 'france', city: 'Lyon', eventDate: new Date(Date.now() + 30 * 86_400_000) })
    .returning()
  return evt!
}

describe('CA-01 · garde administrateur et CSRF appliquées au chemin décodé', () => {
  it.each([
    '/api/%61dmin/stats',
    '/api/%61dmin/users',
    '/%61pi/admin/stats',
    '/%61pi/%61dmin/donations',
  ])('refuse %s à un visiteur', async (path) => {
    expect((await new ApiClient().get(path)).status).toBe(401)
  })

  it('refuse aussi un membre connecté', async () => {
    const { client } = await signedIn()
    expect((await client.get('/api/%61dmin/users')).status).toBe(403)
  })

  it('aucune modification anonyme par un chemin encodé', async () => {
    const evt = await createEvent('Titre d\'origine')
    const response = await new ApiClient().patch(`/api/%61dmin/events/${evt.id}`, { title: 'Modifié sans compte' })
    expect(response.status).toBe(401)
    const [after] = await db.select().from(schema.events).where(eq(schema.events.id, evt.id))
    expect(after?.title).toBe('Titre d\'origine')
  })

  it('la protection CSRF s\'applique aux chemins encodés', async () => {
    const response = await new ApiClient().post('/%61pi/auth/login', { email: uniqueEmail(), password: 'x' }, { csrf: false })
    expect(response.status).toBe(403)
    expect(response.body.data.code).toBe('CSRF_INVALID')
  })

  it('les routes d\'administration restent accessibles aux administrateurs', async () => {
    const { client } = await signedInAdmin()
    expect((await client.get('/api/admin/stats')).status).toBe(200)
    expect((await client.get('/api/%61dmin/stats')).status).toBe(200)
  })
})
