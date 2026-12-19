import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resetConfigCache } from '../../server/utils/config'
import { passwordByteLength, passwordProblems } from '../../server/utils/passwordPolicy'
import { checkPwnedPassword } from '../../server/utils/pwnedPasswords'
import { passwordSchema } from '../../server/utils/http'

describe('règles de mot de passe', () => {
  it('accepte une phrase de passe sans règle de complexité', () => {
    expect(passwordProblems('le chat dort sous la table')).toEqual([])
    expect(passwordProblems('motdepasse123')).toEqual([])
  })

  it('exige 12 caractères (comptés en caractères, pas en octets)', () => {
    expect(passwordProblems('onze-caract')).toHaveLength(1)
    expect(passwordProblems('éléphant-été')).toEqual([]) // 12 caractères, 16 octets
  })

  it('refuse plus de 72 octets au lieu de laisser bcrypt tronquer en silence', () => {
    expect(passwordProblems('a-b'.repeat(24))).toEqual([]) // 72 octets
    expect(passwordProblems('a-b'.repeat(24) + 'x')[0]).toMatch(/72 octets/)
    // 40 caractères accentués = 80 octets UTF-8
    const accented = 'é'.repeat(40)
    expect(passwordByteLength(accented)).toBe(80)
    expect(passwordProblems(accented).join(' ')).toMatch(/72 octets/)
  })

  it('refuse le nom du site, quelle que soit son écriture', () => {
    for (const password of [
      'Capali-2027-secret',
      'mon cap ali chéri',
      'C.A.P.A.L.I-paris-2025',
      'xxCAP_ALIxx-1234',
    ]) {
      expect(passwordProblems(password).join(' ')).toMatch(/nom du site/)
    }
  })

  it("refuse la partie locale de l'adresse email", () => {
    expect(
      passwordProblems('jean.dupont-2025!', { email: 'jean.dupont@exemple.org' }).join(' ')
    ).toMatch(/adresse email/)
    expect(
      passwordProblems('une phrase sans rapport', { email: 'jean.dupont@exemple.org' })
    ).toEqual([])
  })

  it('refuse un ou deux caractères répétés', () => {
    expect(passwordProblems('aaaaaaaaaaaa')).toHaveLength(1)
    expect(passwordProblems('abababababab')).toHaveLength(1)
  })

  it('passwordSchema renvoie le message de la règle', () => {
    const result = passwordSchema.safeParse('court')
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toMatch(/12 caractères/)
  })
})

describe('mots de passe compromis (k-anonymat)', () => {
  const sha1 = (value: string) => createHash('sha1').update(value).digest('hex').toUpperCase()

  afterEach(() => {
    vi.unstubAllGlobals()
    delete process.env.NUXT_PWNED_PASSWORDS_API
    resetConfigCache()
  })

  function stubRange(lines: (prefix: string) => string, status = 200) {
    const calls: Array<{ url: string; headers: Record<string, string> }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, headers: init?.headers as Record<string, string> })
        return new Response(lines(url.slice(-5)), { status })
      })
    )
    process.env.NUXT_PWNED_PASSWORDS_API = 'https://pwned.test'
    resetConfigCache()
    return calls
  }

  it("n'envoie que les 5 premiers caractères de l'empreinte, avec remplissage", async () => {
    const digest = sha1('le chat dort sous la table')
    const calls = stubRange(() => 'ABCDEF0123456789ABCDEF0123456789ABC:3\r\n')
    expect(await checkPwnedPassword('le chat dort sous la table')).toBe('clean')
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(`https://pwned.test/range/${digest.slice(0, 5)}`)
    expect(calls[0]!.url).not.toContain(digest.slice(5))
    expect(calls[0]!.headers['Add-Padding']).toBe('true')
  })

  it('détecte un mot de passe publié, ignore les lignes de remplissage', async () => {
    const digest = sha1('motdepasse123')
    stubRange(() => `${digest.slice(5)}:1234\r\nFFFFF0123456789ABCDEF0123456789ABC:0`)
    expect(await checkPwnedPassword('motdepasse123')).toBe('pwned')
    stubRange(() => `${digest.slice(5)}:0`)
    expect(await checkPwnedPassword('motdepasse123')).toBe('clean')
  })

  it("service indisponible : le contrôle est ignoré (indisponible), sans lever d'erreur", async () => {
    stubRange(() => 'erreur', 503)
    expect(await checkPwnedPassword('motdepasse123')).toBe('unavailable')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('ECONNREFUSED')
      })
    )
    expect(await checkPwnedPassword('motdepasse123')).toBe('unavailable')
  })

  it('désactivable par NUXT_PWNED_PASSWORDS_API=off', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    process.env.NUXT_PWNED_PASSWORDS_API = 'off'
    resetConfigCache()
    expect(await checkPwnedPassword('motdepasse123')).toBe('unavailable')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})
