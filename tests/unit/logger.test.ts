import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logger, sanitize, scrubText } from '../../server/utils/logger'

/** P3-4 / P3-5 : aucun secret ni donnée personnelle évitable dans les journaux, quoi que l'appelant passe. */
describe('journalisation sans secret', () => {
  const lines: string[] = []
  const previousLevel = process.env.NUXT_LOG_LEVEL

  beforeEach(() => {
    process.env.NUXT_LOG_LEVEL = 'debug'
    lines.length = 0
    for (const method of ['log', 'warn', 'error'] as const) {
      vi.spyOn(console, method).mockImplementation((line: string) => {
        lines.push(line)
      })
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
    process.env.NUXT_LOG_LEVEL = previousLevel
  })

  it('masque les champs secrets, même imbriqués', () => {
    logger.info('test.event', {
      userId: 'u-1',
      password: 'phrase de passe tres longue',
      resetToken: 'abc123',
      headers: { cookie: 'capali_session=xyz', authorization: 'Bearer abc.def', accept: 'json' },
      session: 'sess-1',
      passwordHash: '$2a$12$hash',
      apiKey: 'sk_live_1',
      verified: true,
    })
    const entry = JSON.parse(lines[0]!)
    expect(entry.userId).toBe('u-1')
    expect(entry.password).toBe('[REDACTED]')
    expect(entry.resetToken).toBe('[REDACTED]')
    expect(entry.headers).toEqual({ cookie: '[REDACTED]', authorization: '[REDACTED]', accept: 'json' })
    expect(entry.session).toBe('[REDACTED]')
    expect(entry.passwordHash).toBe('[REDACTED]')
    expect(entry.apiKey).toBe('[REDACTED]')
    expect(entry.verified).toBe(true)
    expect(lines[0]).not.toMatch(/abc123|xyz|sk_live|phrase de passe/)
  })

  it('retire les jetons des URL, les en-têtes Bearer et masque les emails', () => {
    expect(scrubText('GET /auth/reset-password?token=s3cr3t&x=1')).toBe('GET /auth/reset-password?token=[REDACTED]&x=1')
    expect(scrubText('https://site/api/unsubscribe?kind=newsletter&token=abc.def')).toBe('https://site/api/unsubscribe?kind=newsletter&token=[REDACTED]')
    expect(scrubText('/auth/verify-email#token=abc')).toBe('/auth/verify-email#token=[REDACTED]')
    expect(scrubText('Authorization: Bearer eyJhbGciOi.x.y')).toBe('Authorization: Bearer [REDACTED]')
    expect(scrubText('envoi à awa.koffi@example.com échoué')).toBe('envoi à a***@example.com échoué')
  })

  it('erreur Drizzle : la requête reste, les paramètres (emails, empreintes) disparaissent', () => {
    const error = new Error('Failed query: insert into "users" ("email", "password_hash") values ($1, $2)\nparams: awa@example.com,$2a$12$abcdef')
    const cause = Object.assign(new Error('duplicate key value violates unique constraint "users_email_unique"'), { code: '23505' })
    ;(error as Error & { cause: unknown }).cause = cause
    logger.error('db.failed', { error })
    const entry = JSON.parse(lines[0]!)
    expect(entry.error.message).toContain('insert into "users"')
    expect(entry.error.message).toContain('params: [REDACTED]')
    expect(entry.error.cause).toMatchObject({ code: '23505' })
    expect(lines[0]).not.toMatch(/awa@example\.com|\$2a\$12/)
  })

  it('ne masque pas les champs ordinaires dont le nom ressemble à un secret par accident', () => {
    expect(sanitize({ passthrough: 'ok', footprint: 'ok', sessionCount: 3, checkoutSession: 'cs_test_1' }))
      .toEqual({ passthrough: 'ok', footprint: 'ok', sessionCount: 3, checkoutSession: 'cs_test_1' })
  })

  it('respecte le niveau minimal', () => {
    process.env.NUXT_LOG_LEVEL = 'warn'
    logger.info('ignored', {})
    logger.warn('kept', {})
    expect(lines).toHaveLength(1)
  })
})
