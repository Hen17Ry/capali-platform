import crypto from 'node:crypto'
import Redis from 'ioredis'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, TEST_PASSWORD, uniqueEmail } from './db'
import { BASE_URL, TEST_ENV } from './env'
import { startSecondaryServer, type SecondaryServer } from './secondary-server'

/**
 * P2-7 (mission 3 §4) : attaques réparties sur de nombreuses adresses IP, plusieurs instances du serveur,
 * IPv6, verrouillage abusif et énumération des comptes. Chaque « client » simulé a sa propre IP.
 */
const redis = new Redis(TEST_ENV.redisUrl, { lazyConnect: true })
let second: SecondaryServer

beforeAll(async () => {
  await redis.connect()
  second = await startSecondaryServer()
}, 60_000)

afterAll(async () => {
  await second?.stop()
  redis.disconnect()
})

const randomIp = () => `10.${crypto.randomInt(256)}.${crypto.randomInt(256)}.${crypto.randomInt(256)}`

/** Une tentative depuis une nouvelle IP, en alternant entre les deux instances du serveur. */
function attempt(email: string, password: string, index: number, client?: ApiClient) {
  const target = client ?? new ApiClient(index % 2 ? second.url : BASE_URL, { ip: randomIp() })
  return target.post('/api/auth/login', { email, password })
}

describe('connexion : protection par compte (P2-7)', () => {
  it('attaque répartie sur 11 IP et 2 instances : le compte se verrouille, même avec le bon mot de passe', async () => {
    const user = await createUser()
    for (let i = 0; i < 11; i++) {
      expect((await attempt(user.email, `mauvais-${i}`, i)).status).toBe(401)
    }
    // Douzième origine, bon mot de passe : refusé pendant le verrou (l'attaquant ne peut plus deviner).
    const locked = await attempt(user.email, TEST_PASSWORD, 12)
    expect(locked.status).toBe(429)
    expect(Number(locked.headers.get('retry-after'))).toBeGreaterThan(0)
    expect(Number(locked.headers.get('retry-after'))).toBeLessThanOrEqual(15 * 60)
  })

  it('verrouillage abusif : le titulaire se connecte encore depuis son appareil habituel', async () => {
    const user = await createUser()
    const owner = new ApiClient(BASE_URL, { ip: randomIp() })
    await owner.login(user.email)
    expect(owner.cookie('capali_device')).toBeTruthy()
    await owner.post('/api/auth/logout', {})

    for (let i = 0; i < 12; i++) await attempt(user.email, `mauvais-${i}`, i)
    expect((await attempt(user.email, TEST_PASSWORD, 99)).status).toBe(429)

    // Appareil connu (cookie signé lié à ce compte) : pas concerné par le verrou du compte.
    expect((await owner.post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(200)
    // La connexion réussie lève le verrou pour tout le monde.
    expect((await attempt(user.email, TEST_PASSWORD, 100)).status).toBe(200)
  })

  it('le cookie d\'appareil d\'un autre compte ne contourne pas le verrou', async () => {
    const victim = await createUser()
    const attacker = await createUser()
    const client = new ApiClient(BASE_URL, { ip: randomIp() })
    await client.login(attacker.email)
    for (let i = 0; i < 12; i++) await attempt(victim.email, `mauvais-${i}`, i)
    expect((await client.post('/api/auth/login', { email: victim.email, password: TEST_PASSWORD })).status).toBe(429)
  })

  it('compte + origine : 5 échecs depuis une même IP bloquent cette IP pour ce compte seulement', async () => {
    const user = await createUser()
    const other = await createUser()
    const ip = randomIp()
    for (let i = 0; i < 5; i++) {
      expect((await new ApiClient(BASE_URL, { ip }).post('/api/auth/login', { email: user.email, password: `mauvais-${i}` })).status).toBe(401)
    }
    // Fenêtre par IP (1 minute) écoulée : simulée en effaçant ce seul compteur.
    await redis.del(`ratelimit:login:ip:${ip}`)
    expect((await new ApiClient(BASE_URL, { ip }).post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(429)
    expect((await new ApiClient(BASE_URL, { ip }).post('/api/auth/login', { email: other.email, password: TEST_PASSWORD })).status).toBe(200)
    // Autre IP : le titulaire n'est pas bloqué.
    expect((await new ApiClient(BASE_URL, { ip: randomIp() }).post('/api/auth/login', { email: user.email, password: TEST_PASSWORD })).status).toBe(200)
  })

  it('compte inexistant : mêmes réponses et même verrou (pas d\'énumération)', async () => {
    const existing = await createUser()
    const ghost = uniqueEmail('inexistant')
    const responses: Array<{ status: number, body: unknown }> = []
    for (const email of [existing.email, ghost]) {
      for (let i = 0; i < 11; i++) await attempt(email, `mauvais-${i}`, i)
      const response = await attempt(email, 'mauvais-final', 50)
      responses.push({ status: response.status, body: response.body })
    }
    expect(responses[0]).toEqual(responses[1])
    expect(responses[0]!.status).toBe(429)
  })

  it('adresse normalisée : majuscules et espaces comptent pour le même compte', async () => {
    const user = await createUser()
    const variants = [user.email.toUpperCase(), ` ${user.email} `, user.email.replace(/^./, c => c.toUpperCase())]
    for (let i = 0; i < 11; i++) await attempt(variants[i % variants.length]!, `mauvais-${i}`, i)
    expect((await attempt(user.email, TEST_PASSWORD, 77)).status).toBe(429)
  })

  it('les compteurs Redis expirent d\'eux-mêmes et ne contiennent pas l\'adresse', async () => {
    const user = await createUser()
    await attempt(user.email, 'mauvais', 0)
    const keys = await redis.keys('login:fail:acct*')
    expect(keys.length).toBeGreaterThan(0)
    expect(keys.some(key => key.includes(user.email))).toBe(false)
    for (const key of keys) {
      const ttl = await redis.ttl(key)
      expect(ttl).toBeGreaterThan(0)
      expect(ttl).toBeLessThanOrEqual(3600)
    }
  })
})

describe('limites par IP en IPv6 : préfixe /64', () => {
  it('les adresses d\'un même /64 partagent la limite, un autre /64 non', async () => {
    const prefix = `2001:db8:${crypto.randomInt(0xffff).toString(16)}:${crypto.randomInt(0xffff).toString(16)}`
    const statuses: number[] = []
    for (let i = 1; i <= 6; i++) {
      const client = new ApiClient(BASE_URL, { ip: `${prefix}::${i.toString(16)}` })
      statuses.push((await client.post('/api/auth/login', { email: uniqueEmail(), password: 'mauvais' })).status)
    }
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401])
    expect(statuses[5]).toBe(429)
    const neighbour = new ApiClient(BASE_URL, { ip: `2001:db8:${crypto.randomInt(0xffff).toString(16)}:1::1` })
    expect((await neighbour.post('/api/auth/login', { email: uniqueEmail(), password: 'mauvais' })).status).toBe(401)
  })
})
