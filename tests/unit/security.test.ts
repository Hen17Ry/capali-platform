import { createApp, eventHandler, toWebHandler } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetConfigCache } from '~~/server/utils/config'
import { checkBodySize, checkCsrf, contentSecurityPolicy, isAdminApiPath, isCsrfExempt, MAX_JSON_BODY_BYTES, routedPathname, stripImageErrorHandlers } from '~~/server/utils/security'
import { fakeEvent } from '../helpers/h3'

const TOKEN = 'a'.repeat(43)

describe('checkBodySize', () => {
  it('laisse passer les lectures et les petits corps', () => {
    expect(checkBodySize(fakeEvent({ method: 'GET' }), '/api/events')).toBeNull()
    expect(checkBodySize(fakeEvent({ method: 'POST', body: { a: 1 } }), '/api/auth/login')).toBeNull()
  })

  it('refuse un corps annoncé trop gros', () => {
    const event = fakeEvent({ method: 'POST', headers: { 'content-length': String(MAX_JSON_BODY_BYTES + 1) } })
    expect(checkBodySize(event, '/api/forum/threads')).toBe('too_large')
  })

  it('refuse un corps envoyé par morceaux sans taille annoncée', () => {
    const event = fakeEvent({ method: 'POST', headers: { 'transfer-encoding': 'chunked' } })
    expect(checkBodySize(event, '/api/forum/threads')).toBe('length_required')
  })

  it('laisse les envois de fichiers à leurs propres limites', () => {
    const event = fakeEvent({ method: 'POST', headers: { 'content-length': String(8 * 1024 * 1024) } })
    expect(checkBodySize(event, '/api/upload/file')).toBeNull()
  })
})

describe('CSRF', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('NUXT_PUBLIC_APP_URL', 'https://capali.org')
    resetConfigCache()
  })
  afterEach(() => resetConfigCache())

  const withCsrf = (headers: Record<string, string>) => fakeEvent({ method: 'POST', body: {}, headers })

  it('accepte un jeton identique au cookie depuis la bonne origine', () => {
    expect(checkCsrf(withCsrf({ 'origin': 'https://capali.org', 'cookie': `capali_csrf=${TOKEN}`, 'x-csrf-token': TOKEN }))).toBeNull()
  })

  it('refuse une origine étrangère même avec un jeton valide', () => {
    expect(checkCsrf(withCsrf({ 'origin': 'https://evil.example', 'cookie': `capali_csrf=${TOKEN}`, 'x-csrf-token': TOKEN }))).toBe('origin')
  })

  it('refuse un jeton absent ou différent', () => {
    expect(checkCsrf(withCsrf({ origin: 'https://capali.org', cookie: `capali_csrf=${TOKEN}` }))).toBe('token')
    expect(checkCsrf(withCsrf({ 'origin': 'https://capali.org', 'cookie': `capali_csrf=${TOKEN}`, 'x-csrf-token': 'b'.repeat(43) }))).toBe('token')
    expect(checkCsrf(withCsrf({ 'origin': 'https://capali.org', 'x-csrf-token': TOKEN }))).toBe('token')
  })

  it('n\'exempte que le webhook Stripe et la désinscription en un clic', () => {
    expect(isCsrfExempt('/api/webhooks/stripe')).toBe(true)
    expect(isCsrfExempt('/api/unsubscribe')).toBe(true)
    expect(isCsrfExempt('/api/unsubscribe-all')).toBe(false)
    expect(isCsrfExempt('/api/auth/login')).toBe(false)
  })
})

describe('contentSecurityPolicy', () => {
  const csp = contentSecurityPolicy('NONCE123', 'https://capali.org')

  it('n\'autorise que les scripts portant le nonce', () => {
    expect(csp).toContain(`script-src 'self' 'nonce-NONCE123' 'strict-dynamic'`)
    expect(csp).not.toContain('unsafe-eval')
    expect(csp).toMatch(/script-src [^;]*$|script-src [^;]*;/)
    expect(csp.split(';').find(directive => directive.includes('script-src'))).not.toContain('unsafe-inline')
  })

  it('autorise les services tiers nécessaires (Kkiapay, Stripe, YouTube) et rien de plus pour les polices', () => {
    expect(csp).toContain('https://cdn.kkiapay.me')
    expect(csp).toContain(`form-action 'self' https://checkout.stripe.com`)
    expect(csp).toContain('https://www.youtube-nocookie.com')
    expect(csp).not.toContain('fonts.googleapis.com')
    expect(csp).toContain(`font-src 'self' data:;`)
    expect(csp).toContain('connect-src \'self\' wss://capali.org')
  })

  it('interdit l\'intégration de la page dans un cadre', () => {
    expect(csp).toContain(`frame-ancestors 'none'`)
    expect(csp).toContain(`object-src 'none'`)
  })
})

describe('stripImageErrorHandlers', () => {
  it('retire le gestionnaire d\'erreur ajouté par <NuxtImg>, sous ses deux formes d\'échappement', () => {
    const rendered = '<img width="48" data-nuxt-img srcset="/a.webp 1x" onerror="this.setAttribute(&#39;data-error&#39;, 1)" alt="CAP ALI">'
    expect(stripImageErrorHandlers(rendered)).toBe('<img width="48" data-nuxt-img srcset="/a.webp 1x" alt="CAP ALI">')
    expect(stripImageErrorHandlers(`<img onerror="this.setAttribute('data-error', 1)" src="/b.png">`)).toBe('<img src="/b.png">')
  })

  it('laisse tout autre gestionnaire en ligne en place (toujours bloqué par la CSP)', () => {
    const other = '<img src="x" onerror="fetch(&#39;/steal&#39;)"><p>this.setAttribute(&#39;data-error&#39;, 1)</p>'
    expect(stripImageErrorHandlers(other)).toBe(other)
  })
})

describe('routedPathname et isAdminApiPath (contre-audit CA-01)', () => {
  it('voit dans un middleware h3 le chemin décodé (celui du routeur), et non l\'URL brute', async () => {
    let seen = ''
    const app = createApp()
    app.use(eventHandler((event) => {
      seen = routedPathname(event)
      return 'ok'
    }))
    await toWebHandler(app)(new Request('http://localhost/api/%61dmin/stats?x=1'))
    expect(seen).toBe('/api/admin/stats')
    expect(isAdminApiPath(seen)).toBe(true)
  })

  it('fusionne les barres obliques répétées ou inversées', () => {
    expect(routedPathname({ path: '//api///admin\\stats' })).toBe('/api/admin/stats')
    expect(routedPathname({ path: '' })).toBe('/')
  })

  it('reconnaît les routes d\'administration quelle que soit la casse', () => {
    for (const path of ['/api/admin', '/api/admin/stats', '/API/Admin/users', '/api/ADMIN/']) expect(isAdminApiPath(path)).toBe(true)
    for (const path of ['/api/administration', '/api/auth/login', '/admin', '/api/adminx/stats']) expect(isAdminApiPath(path)).toBe(false)
  })
})
