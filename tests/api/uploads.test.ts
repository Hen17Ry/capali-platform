import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { db, schema, signedIn, signedInAdmin, uniqueEmail } from './db'
import { BASE_URL } from './env'
import { signAsServer } from './tokens'

const PNG = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ...new Array(32).fill(0x30)])

function fileForm(data: Uint8Array<ArrayBuffer>, name: string, type: string) {
  const form = new FormData()
  form.append('file', new Blob([data], { type }), name)
  return form
}

describe('envoi de fichiers', () => {
  it('accepte un avatar PNG et le sert avec des en-têtes sûrs', async () => {
    const { client } = await signedIn()
    const upload = await client.request('POST', '/api/upload/image?folder=avatars', { form: fileForm(PNG, 'photo.png', 'image/png') })
    expect(upload.status).toBe(200)
    expect(upload.body.data.url).toMatch(/^\/s3\/avatars\/\d+-[a-f0-9]{16}\.png$/)

    const served = await fetch(`${BASE_URL}${upload.body.data.url}`)
    expect(served.status).toBe(200)
    expect(served.headers.get('content-type')).toBe('image/png')
    expect(served.headers.get('x-content-type-options')).toBe('nosniff')
    expect(served.headers.get('content-security-policy')).toContain('sandbox')
  })

  it('refuse un fichier HTML déguisé en image', async () => {
    const { client } = await signedIn()
    const html = new TextEncoder().encode('<html><script>alert(1)</script></html>')
    const upload = await client.request('POST', '/api/upload/image?folder=avatars', { form: fileForm(html, 'photo.png', 'image/png') })
    expect(upload.status).toBe(415)
  })

  it('réserve les dossiers de contenu aux administrateurs', async () => {
    const { client } = await signedIn()
    expect((await client.request('POST', '/api/upload/image?folder=resources', { form: fileForm(PNG, 'a.png', 'image/png') })).status).toBe(403)
    const { client: admin } = await signedInAdmin()
    expect((await admin.request('POST', '/api/upload/image?folder=resources', { form: fileForm(PNG, 'a.png', 'image/png') })).status).toBe(200)
  })

  it('exige d\'être connecté', async () => {
    expect((await new ApiClient().request('POST', '/api/upload/image?folder=avatars', { form: fileForm(PNG, 'a.png', 'image/png') })).status).toBe(401)
  })

  it('refuse un fichier trop volumineux avant de le lire', async () => {
    const { client } = await signedIn()
    const big = new Uint8Array(6 * 1024 * 1024)
    big.set(PNG)
    expect((await client.request('POST', '/api/upload/image?folder=avatars', { form: fileForm(big, 'a.png', 'image/png') })).status).toBe(413)
  })

  it('ne sert pas de fichier hors du stockage', async () => {
    expect((await fetch(`${BASE_URL}/s3/..%2F..%2Fetc%2Fpasswd`)).status).toBe(404)
  })
})

describe('taille des requêtes', () => {
  it('refuse un corps JSON de plus de 2 Mo', async () => {
    const { client } = await signedIn()
    const response = await client.post('/api/forum/threads', { title: 'x'.repeat(3 * 1024 * 1024), content: 'y', category: 'Général' })
    expect(response.status).toBe(413)
  })
})

describe('newsletter', () => {
  it('l\'inscription est idempotente et la réponse ne révèle rien', async () => {
    const email = uniqueEmail('lecteur')
    const first = await new ApiClient().post('/api/newsletter/subscribe', { email })
    const second = await new ApiClient().post('/api/newsletter/subscribe', { email })
    expect(first.status).toBe(200)
    expect(second.body).toEqual(first.body)
  })

  it('se désinscrit avec un lien signé, et refuse un lien falsifié', async () => {
    const email = uniqueEmail('lecteur')
    await new ApiClient().post('/api/newsletter/subscribe', { email })
    const forged = await new ApiClient().post('/api/unsubscribe', { kind: 'newsletter', token: `${Buffer.from(email).toString('base64url')}.0.signature-fausse` })
    expect(forged.status).toBe(400)

    const token = signAsServer('unsubscribe:newsletter', email)
    const response = await new ApiClient().post('/api/unsubscribe', { kind: 'newsletter', token })
    expect(response.status).toBe(200)
    const rows = await db.select().from(schema.newsletterSubscribers).where(eq(schema.newsletterSubscribers.email, email))
    expect(rows).toHaveLength(0)
  })

  it('la désinscription en un clic depuis le client mail fonctionne sans cookie ni jeton CSRF', async () => {
    const { user } = await signedIn()
    const token = signAsServer('unsubscribe:alerts', user.id)
    const response = await fetch(`${BASE_URL}/api/unsubscribe?kind=alerts&token=${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: 'List-Unsubscribe=One-Click',
    })
    expect(response.status).toBe(200)
    const [stored] = await db.select({ notifEmail: schema.users.notifEmail }).from(schema.users).where(eq(schema.users.id, user.id))
    expect(stored?.notifEmail).toBe(false)
  })
})
