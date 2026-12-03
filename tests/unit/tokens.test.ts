import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetConfigCache } from '~~/server/utils/config'
import { generateToken, hashToken, signToken, unsubscribeToken, unsubscribeUrl, verifySignedToken } from '~~/server/utils/tokens'

beforeEach(() => {
  vi.stubEnv('NUXT_APP_SECRET', 's'.repeat(64))
  vi.stubEnv('NUXT_PUBLIC_APP_URL', 'https://capali.org')
  resetConfigCache()
})
afterEach(() => {
  vi.useRealTimers()
  resetConfigCache()
})

describe('jetons aléatoires', () => {
  it('generateToken produit des jetons URL-safe et uniques', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => generateToken()))
    expect(tokens.size).toBe(50)
    for (const token of tokens) expect(token).toMatch(/^[\w-]{43}$/)
  })

  it('hashToken est déterministe et ne révèle pas le jeton', () => {
    expect(hashToken('abc')).toBe(hashToken('abc'))
    expect(hashToken('abc')).toMatch(/^[a-f0-9]{64}$/)
    expect(hashToken('abc')).not.toContain('abc')
  })
})

describe('jetons signés', () => {
  it('restitue la donnée signée', () => {
    expect(verifySignedToken('verify-email', signToken('verify-email', 'user-1:alice@example.com', 3600))).toBe('user-1:alice@example.com')
  })

  it('refuse un jeton signé pour un autre usage', () => {
    expect(verifySignedToken('verify-email', signToken('unsubscribe:newsletter', 'alice@example.com'))).toBeNull()
  })

  it('refuse un jeton modifié', () => {
    const [, expires, signature] = signToken('verify-email', 'user-1').split('.')
    const forged = `${Buffer.from('admin').toString('base64url')}.${expires}.${signature}`
    expect(verifySignedToken('verify-email', forged)).toBeNull()
    expect(verifySignedToken('verify-email', 'pas.un.jeton')).toBeNull()
    expect(verifySignedToken('verify-email', '')).toBeNull()
  })

  it('refuse un jeton expiré', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T00:00:00Z'))
    const token = signToken('verify-email', 'user-1', 60)
    vi.setSystemTime(new Date('2027-01-01T00:02:00Z'))
    expect(verifySignedToken('verify-email', token)).toBeNull()
  })

  it('refuse un jeton signé avec un autre secret', () => {
    const token = signToken('verify-email', 'user-1')
    vi.stubEnv('NUXT_APP_SECRET', 'autre'.repeat(10))
    resetConfigCache()
    expect(verifySignedToken('verify-email', token)).toBeNull()
  })

  it('exige NUXT_APP_SECRET en production', () => {
    vi.stubEnv('NUXT_APP_SECRET', '')
    vi.stubEnv('NODE_ENV', 'production')
    resetConfigCache()
    expect(() => signToken('verify-email', 'user-1')).toThrow('NUXT_APP_SECRET')
  })
})

describe('désinscription', () => {
  it('construit un lien vers la page de confirmation', () => {
    const url = new URL(unsubscribeUrl('newsletter', 'alice@example.com'))
    expect(url.origin + url.pathname).toBe('https://capali.org/unsubscribe')
    expect(url.searchParams.get('kind')).toBe('newsletter')
    expect(verifySignedToken('unsubscribe:newsletter', url.searchParams.get('token')!)).toBe('alice@example.com')
  })

  it('un jeton « alertes » ne permet pas de désinscrire de la newsletter', () => {
    expect(verifySignedToken('unsubscribe:newsletter', unsubscribeToken('alerts', 'user-1'))).toBeNull()
  })
})
