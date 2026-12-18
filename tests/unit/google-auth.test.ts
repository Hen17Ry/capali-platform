import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey } from 'jose'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { resetConfigCache } from '~~/server/utils/config'
import { GoogleAuthError, safeNextPath, verifyGoogleIdToken } from '~~/server/utils/googleAuth'

const CLIENT_ID = 'unit-tests.apps.googleusercontent.com'
let server: Server
let jwksUri: string
let key: CryptoKey
let rogue: CryptoKey

beforeAll(async () => {
  process.env.NUXT_GOOGLE_CLIENT_ID = CLIENT_ID
  process.env.NUXT_GOOGLE_CLIENT_SECRET = 'unit-tests-secret'
  resetConfigCache()
  const pair = await generateKeyPair('RS256', { extractable: true })
  key = pair.privateKey
  rogue = (await generateKeyPair('RS256')).privateKey
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }
  server = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ keys: [jwk] }))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  jwksUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}/certs`
})

afterAll(async () => {
  delete process.env.NUXT_GOOGLE_CLIENT_ID
  delete process.env.NUXT_GOOGLE_CLIENT_SECRET
  resetConfigCache()
  await new Promise(resolve => server.close(resolve))
})

async function token(claims: Record<string, unknown> = {}, signer?: CryptoKey) {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({ iss: 'https://accounts.google.com', aud: CLIENT_ID, sub: '110169484474386276334', email: 'Awa@Example.com', email_verified: true, nonce: 'n-1', iat: now, exp: now + 3600, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .sign(signer ?? key)
}

describe('verifyGoogleIdToken', () => {
  it('accepte un jeton valide et normalise l\'adresse', async () => {
    expect(await verifyGoogleIdToken(await token({ name: 'Awa Koffi' }), 'n-1', jwksUri)).toEqual({
      sub: '110169484474386276334',
      email: 'awa@example.com',
      emailVerified: true,
      name: 'Awa Koffi',
    })
  })

  it('accepte les deux émetteurs documentés et email_verified en chaîne', async () => {
    const identity = await verifyGoogleIdToken(await token({ iss: 'accounts.google.com', email_verified: 'true' }), 'n-1', jwksUri)
    expect(identity.emailVerified).toBe(true)
    expect((await verifyGoogleIdToken(await token({ email_verified: false }), 'n-1', jwksUri)).emailVerified).toBe(false)
  })

  it.each([
    ['signature inconnue', {}, 'rogue'],
    ['autre audience', { aud: 'autre.apps.googleusercontent.com' }],
    ['autre émetteur', { iss: 'https://accounts.example.com' }],
    ['expiré', { exp: Math.floor(Date.now() / 1000) - 3600, iat: Math.floor(Date.now() / 1000) - 7200 }],
    ['nonce différent', { nonce: 'autre' }],
    ['azp d\'une autre application', { azp: 'autre.apps.googleusercontent.com' }],
    ['sans adresse', { email: undefined }],
    ['sans sub', { sub: undefined }],
  ])('refuse : %s', async (_label, claims, signer?: string) => {
    const jwt = await token(claims, signer === 'rogue' ? rogue : undefined)
    await expect(verifyGoogleIdToken(jwt, 'n-1', jwksUri)).rejects.toBeInstanceOf(GoogleAuthError)
  })

  it('refuse un jeton non signé (alg none)', async () => {
    const [, payload] = (await token()).split('.')
    const unsigned = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${payload}.`
    await expect(verifyGoogleIdToken(unsigned, 'n-1', jwksUri)).rejects.toBeInstanceOf(GoogleAuthError)
  })
})

describe('safeNextPath', () => {
  it.each([
    ['/forum', '/forum'],
    ['/events/123?tab=infos#programme', '/events/123?tab=infos#programme'],
    ['https://evil.example', '/dashboard'],
    ['//evil.example/x', '/dashboard'],
    ['/\\evil.example', '/dashboard'],
    ['/forum\n/x', '/dashboard'],
    ['/api/admin/users', '/dashboard'],
    ['/auth/login', '/dashboard'],
    ['javascript:alert(1)', '/dashboard'],
    [undefined, '/dashboard'],
    [`/${'a'.repeat(400)}`, '/dashboard'],
  ])('%s → %s', (value, expected) => {
    expect(safeNextPath(value)).toBe(expected)
  })
})
