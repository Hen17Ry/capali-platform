import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { DeleteObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import Redis from 'ioredis'
import mongoose from 'mongoose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, db, schema, signedIn, signedInMentor, TEST_PASSWORD } from './db'
import { TEST_ENV } from './env'

/**
 * P3-10 : envois de fichiers (bucket public) et fichiers orphelins.
 * Aucune donnée réelle : uniquement le bucket, les bases et le Redis de test.
 */
const PNG = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ...new Array(32).fill(0x30)])
const root = fileURLToPath(new URL('../..', import.meta.url))
const s3 = new S3Client({
  endpoint: TEST_ENV.s3Endpoint,
  region: 'us-east-1',
  forcePathStyle: true,
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
})
const redis = new Redis(TEST_ENV.redisUrl, { lazyConnect: true })

beforeAll(async () => {
  await redis.connect()
})

afterAll(() => {
  redis.disconnect()
  s3.destroy()
})

function imageForm() {
  const form = new FormData()
  form.append('file', new Blob([PNG], { type: 'image/png' }), 'photo.png')
  return form
}

const upload = (client: ApiClient, folder: string) => client.request('POST', `/api/upload/image?folder=${folder}`, { form: imageForm() })

async function exists(key: string): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: TEST_ENV.s3Bucket, Key: key }))
    return true
  }
  catch {
    return false
  }
}

const keyOf = (url: string) => url.replace(/^\/s3\//, '')

async function acceptedMentorship(menteeId: string) {
  const mentor = await signedInMentor()
  await db.insert(schema.mentorshipRequests).values({
    menteeId,
    mentorId: mentor.user.id,
    status: 'accepted',
    message: 'Mise en relation de test',
    expiresAt: new Date(Date.now() + 24 * 3600_000),
  })
  return mentor
}

describe('envois d\'images', () => {
  it('messagerie : adresse confirmée et mise en relation acceptée exigées', async () => {
    const unverified = await createUser({ emailVerifiedAt: null })
    const unverifiedClient = new ApiClient()
    await unverifiedClient.login(unverified.email)
    const refused = await upload(unverifiedClient, 'messages')
    expect(refused.status).toBe(403)
    expect(refused.body.data?.code ?? refused.body.code).toBe('EMAIL_NOT_VERIFIED')

    const { user, client } = await signedIn()
    expect((await upload(client, 'messages')).status).toBe(403)
    const mentor = await acceptedMentorship(user.id)
    expect((await upload(client, 'messages')).status).toBe(200)
    expect((await upload(mentor.client, 'messages')).status).toBe(200)
    // L'avatar reste possible sans mise en relation.
    expect((await upload((await signedIn()).client, 'avatars')).status).toBe(200)
  })

  it('quota quotidien des membres (60 images par 24 h)', async () => {
    const { user, client } = await signedIn()
    await redis.set(`ratelimit:upload-daily:key:${user.id}`, '60', 'EX', 3600)
    expect((await upload(client, 'avatars')).status).toBe(429)
  })
})

describe('avatars', () => {
  it('l\'avatar d\'un autre membre ne peut pas être repris', async () => {
    const owner = await signedIn()
    const url = (await upload(owner.client, 'avatars')).body.data.url as string
    expect((await owner.client.patch('/api/user/profile', { avatarUrl: url })).status).toBe(200)
    const other = await signedIn()
    expect((await other.client.patch('/api/user/profile', { avatarUrl: url })).status).toBe(400)
  })

  it('l\'ancien avatar est supprimé quand il est remplacé ou retiré', async () => {
    const { client } = await signedIn()
    const first = (await upload(client, 'avatars')).body.data.url as string
    await client.patch('/api/user/profile', { avatarUrl: first })
    const second = (await upload(client, 'avatars')).body.data.url as string
    expect((await client.patch('/api/user/profile', { avatarUrl: second })).status).toBe(200)
    expect(await exists(keyOf(first))).toBe(false)
    expect(await exists(keyOf(second))).toBe(true)

    // Modifier un autre champ ne touche pas à l'avatar.
    expect((await client.patch('/api/user/profile', { bio: 'Nouvelle bio' })).status).toBe(200)
    expect(await exists(keyOf(second))).toBe(true)
    expect((await client.patch('/api/user/profile', { avatarUrl: '' })).status).toBe(200)
    expect(await exists(keyOf(second))).toBe(false)
  })

  it('un fichier encore utilisé par un autre compte (valeur héritée) est conservé', async () => {
    const holder = await signedIn()
    const shared = (await upload(holder.client, 'avatars')).body.data.url as string
    await holder.client.patch('/api/user/profile', { avatarUrl: shared })
    await createUser({ avatarUrl: shared })

    const replacement = (await upload(holder.client, 'avatars')).body.data.url as string
    await holder.client.patch('/api/user/profile', { avatarUrl: replacement })
    expect(await exists(keyOf(shared))).toBe(true)

    // Suppression de compte : même règle.
    const leaving = await signedIn()
    const leavingAvatar = (await upload(leaving.client, 'avatars')).body.data.url as string
    await leaving.client.patch('/api/user/profile', { avatarUrl: leavingAvatar })
    await createUser({ avatarUrl: leavingAvatar })
    expect((await leaving.client.post('/api/user/delete-account', { password: TEST_PASSWORD, confirmation: 'supprimer' })).status).toBe(200)
    expect(await exists(keyOf(leavingAvatar))).toBe(true)
  })
})

describe('fichiers orphelins (ops/storage-gc)', () => {
  const folder = `gctest-${crypto.randomBytes(4).toString('hex')}`
  const name = (extension: string) => `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${extension}`
  const keys = { postgres: `${folder}/${name('png')}`, mongo: `${folder}/${name('png')}`, richText: `${folder}/${name('pdf')}`, orphan: `${folder}/${name('png')}` }
  const env = {
    NUXT_DATABASE_URL: TEST_ENV.databaseUrl,
    NUXT_MONGODB_URI: TEST_ENV.mongoUri,
    NUXT_S3_ENDPOINT: TEST_ENV.s3Endpoint,
    NUXT_S3_BUCKET: TEST_ENV.s3Bucket,
    NUXT_S3_ACCESS_KEY: 'test',
    NUXT_S3_SECRET_KEY: 'test',
  }

  function gc(args: string[], extraEnv: Record<string, string> = {}) {
    const result = spawnSync(`${root}node_modules/.bin/tsx`, [`${root}server/scripts/storage-gc.ts`, ...args], {
      cwd: tmpdir(),
      encoding: 'utf8',
      timeout: 90_000,
      env: { PATH: process.env.PATH ?? '', ...env, ...extraEnv },
    })
    return { code: result.status, out: `${result.stdout}${result.stderr}` }
  }

  beforeAll(async () => {
    for (const key of Object.values(keys)) {
      await s3.send(new PutObjectCommand({ Bucket: TEST_ENV.s3Bucket, Key: key, Body: Buffer.from(PNG), ContentType: 'image/png' }))
    }
    // Références : colonne simple (PostgreSQL), document MongoDB, page riche avec adresse absolue suivie d'un point.
    await createUser({ avatarUrl: `/s3/${keys.postgres}` })
    await db.insert(schema.events).values({
      title: 'Événement avec document',
      type: 'online',
      eventDate: new Date(Date.now() + 24 * 3600_000),
      description: `<p>Programme : <a href="https://capali.example/s3/${keys.richText}">${keys.richText.split('/')[1]}</a>.</p>`,
    })
    const connection = await mongoose.createConnection(TEST_ENV.mongoUri).asPromise()
    await connection.db!.collection('storage_gc_fixtures').insertOne({ mediaUrl: `/s3/${keys.mongo}`, createdAt: new Date() })
    await connection.close()
  })

  afterAll(async () => {
    for (const key of Object.values(keys)) await s3.send(new DeleteObjectCommand({ Bucket: TEST_ENV.s3Bucket, Key: key })).catch(() => undefined)
  })

  it('simulation : seul le fichier sans référence est candidat, rien n\'est modifié', async () => {
    const scan = gc(['scan', '--prefix', `${folder}/`, '--min-age-days', '0', '--json'])
    expect(scan.code).toBe(0)
    const result = JSON.parse(scan.out.trim().split('\n').at(-1)!)
    expect(result).toMatchObject({ total: 4, referenced: 3, recent: 0 })
    expect(result.candidates.map((candidate: { key: string }) => candidate.key)).toEqual([keys.orphan])
    expect(result.sources.postgresColumns).toBeGreaterThan(10)
    expect(result.sources.mongoCollections).toBeGreaterThan(0)
    for (const key of Object.values(keys)) expect(await exists(key)).toBe(true)

    // Âge minimal par défaut (30 jours) : un fichier récent n'est jamais candidat.
    const recent = JSON.parse(gc(['scan', '--prefix', `${folder}/`, '--json']).out.trim().split('\n').at(-1)!)
    expect(recent).toMatchObject({ recent: 1, candidates: [] })
  })

  it('mise à la corbeille : nombre attendu obligatoire, réversible', async () => {
    const mismatch = gc(['quarantine', '--prefix', `${folder}/`, '--min-age-days', '0', '--expect', '2'])
    expect(mismatch.code).toBe(1)
    expect(mismatch.out).toContain('Rien n\'a été modifié')
    expect(await exists(keys.orphan)).toBe(true)

    expect(gc(['quarantine', '--prefix', `${folder}/`, '--min-age-days', '0']).code).toBe(2)

    const moved = gc(['quarantine', '--prefix', `${folder}/`, '--min-age-days', '0', '--expect', '1'])
    expect(moved.code).toBe(0)
    const day = new Date().toISOString().slice(0, 10)
    expect(await exists(keys.orphan)).toBe(false)
    expect(await exists(`trash/${day}/${keys.orphan}`)).toBe(true)
    for (const key of [keys.postgres, keys.mongo, keys.richText]) expect(await exists(key)).toBe(true)

    const restored = gc(['restore', '--day', day, '--key', keys.orphan])
    expect(restored.code).toBe(0)
    expect(await exists(keys.orphan)).toBe(true)
    expect(await exists(`trash/${day}/${keys.orphan}`)).toBe(false)
  })

  it('s\'arrête sans rien modifier si une base est injoignable', async () => {
    const result = gc(['quarantine', '--prefix', `${folder}/`, '--min-age-days', '0', '--expect', '1'], { NUXT_MONGODB_URI: 'mongodb://127.0.0.1:1/absent?serverSelectionTimeoutMS=2000' })
    expect(result.code).toBe(1)
    expect(await exists(keys.orphan)).toBe(true)
  })

  it('la corbeille ne se vide qu\'après 30 jours au moins', async () => {
    const result = gc(['purge-trash', '--older-than-days', '0', '--expect', '0'])
    expect(result.code).toBe(1)
    expect(result.out).toContain('au moins 30')
  })
})
