import { describe, expect, it } from 'vitest'
import { assertFetchableUrl, isPublicAddress, safeFetchText } from '~~/server/utils/safeFetch'

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', '::', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', 'pas-une-ip',
  ])('refuse l\'adresse interne %s', (address) => {
    expect(isPublicAddress(address)).toBe(false)
  })

  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('accepte l\'adresse publique %s', (address) => {
    expect(isPublicAddress(address)).toBe(true)
  })
})

describe('assertFetchableUrl', () => {
  it('accepte une URL publique http(s)', () => {
    expect(assertFetchableUrl('https://www.campusfrance.org/fr').hostname).toBe('www.campusfrance.org')
  })

  it.each([
    'file:///etc/passwd',
    'ftp://example.com',
    'gopher://example.com',
    'http://127.0.0.1/admin',
    'http://[::1]/',
    'http://169.254.169.254/latest/meta-data/',
    'http://localhost:3000/',
    'http://service.internal/',
    'https://example.com:8443/',
    'https://user:pass@example.com/',
    'pas une url',
  ])('refuse %s', (url) => {
    expect(() => assertFetchableUrl(url)).toThrow()
  })
})

describe('safeFetchText', () => {
  it('refuse un nom de domaine qui résout vers une adresse interne', async () => {
    // localtest.me résout publiquement vers 127.0.0.1.
    await expect(safeFetchText('http://localtest.me/')).rejects.toBeTruthy()
  })
})
