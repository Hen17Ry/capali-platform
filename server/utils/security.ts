import crypto from 'node:crypto'
import { getCookie, getRequestHeader, getRequestURL, setCookie, type H3Event } from 'h3'
import { getConfig } from './config'

export const CSRF_COOKIE_NAME = 'capali_csrf'
export const CSRF_HEADER_NAME = 'x-csrf-token'

/** Méthodes qui modifient des données : protégées contre les requêtes intersites (CSRF). */
export const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/**
 * Routes appelées par des services externes, sans cookie ni jeton :
 * - webhook Stripe (authentifié par signature) ;
 * - désinscription en un clic depuis un client mail (authentifiée par un jeton signé, RFC 8058).
 */
const CSRF_EXEMPT_PATHS = [/^\/api\/webhooks\//, /^\/api\/unsubscribe(?:$|\?)/]

export function isCsrfExempt(path: string): boolean {
  return CSRF_EXEMPT_PATHS.some((pattern) => pattern.test(path))
}

/**
 * Chemin de la requête tel que le voit le routeur : `event.path`, déjà décodé par h3, sans la query string,
 * barres obliques répétées fusionnées. Toute décision d'accès doit se fonder sur ce chemin et jamais sur l'URL
 * brute (`getRequestURL`) : « /api/%61dmin/stats » ne commence pas par « /api/admin » dans l'URL brute, mais le
 * routeur le sert bien comme /api/admin/stats.
 */
export function routedPathname(event: Pick<H3Event, 'path'>): string {
  const path = (event.path || '/').split('?', 1)[0] || '/'
  return path.replace(/[/\\]+/g, '/')
}

/** Routes d'administration, quelle que soit la casse (le routeur est sensible à la casse ; la garde, plus stricte). */
export function isAdminApiPath(pathname: string): boolean {
  const path = pathname.toLowerCase()
  return path === '/api/admin' || path.startsWith('/api/admin/')
}

/** Jeton du « double cookie » : lisible par le front (non httpOnly), renvoyé en en-tête à chaque écriture. */
export function ensureCsrfCookie(event: H3Event): string {
  const existing = getCookie(event, CSRF_COOKIE_NAME)
  if (existing && /^[\w-]{32,64}$/.test(existing)) return existing
  const token = crypto.randomBytes(32).toString('base64url')
  setCookie(event, CSRF_COOKIE_NAME, token, {
    httpOnly: false,
    secure: getConfig().appUrl.startsWith('https://'),
    sameSite: 'lax',
    path: '/',
    maxAge: 365 * 24 * 60 * 60,
  })
  return token
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && crypto.timingSafeEqual(left, right)
}

/** Origines acceptées : l'URL publique configurée ; en développement, aussi l'hôte de la requête (accès par IP locale). */
export function isAllowedOrigin(event: H3Event, origin: string): boolean {
  const { appUrl, isProduction } = getConfig()
  if (appUrl && origin === new URL(appUrl).origin) return true
  if (!isProduction) {
    if (origin === getRequestURL(event).origin) return true
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  }
  return false
}

/** Corps JSON maximal accepté par l'API (le plus gros champ, une newsletter, fait 500 000 caractères). */
export const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024

/**
 * Refuse avant lecture les corps trop gros ou de taille inconnue (`Transfer-Encoding: chunked` sans
 * `Content-Length`) : h3 lirait sinon tout le flux en mémoire. Les envois de fichiers ont leurs propres limites.
 */
export function checkBodySize(
  event: H3Event,
  path: string
): 'too_large' | 'length_required' | null {
  if (!UNSAFE_METHODS.has(event.method) || path.startsWith('/api/upload/')) return null
  const declared = getRequestHeader(event, 'content-length')
  if (declared === undefined) {
    const chunked = /\bchunked\b/i.test(getRequestHeader(event, 'transfer-encoding') ?? '')
    return chunked ? 'length_required' : null
  }
  const length = Number(declared)
  if (!Number.isFinite(length) || length < 0) return 'length_required'
  return length > MAX_JSON_BODY_BYTES ? 'too_large' : null
}

export type CsrfFailure = 'origin' | 'token'

export function checkCsrf(event: H3Event): CsrfFailure | null {
  const origin = getRequestHeader(event, 'origin')
  if (origin && !isAllowedOrigin(event, origin)) return 'origin'

  const cookie = getCookie(event, CSRF_COOKIE_NAME)
  const header = getRequestHeader(event, CSRF_HEADER_NAME)
  if (!cookie || !header || !safeEqual(cookie, header)) return 'token'
  return null
}

/**
 * `<NuxtImg>` ajoute au rendu serveur `onerror="this.setAttribute('data-error', 1)"` pour repérer, à l'hydratation,
 * une image en erreur avant le chargement du JS. La CSP refuse ce gestionnaire en ligne et le navigateur le signale
 * à chaque image de chaque page. Aucun composant n'écoute `@error` : on retire cet attribut précis, sans assouplir la
 * CSP. Tout autre gestionnaire en ligne est laissé tel quel (et reste bloqué).
 */
const NUXT_IMG_ONERROR = /\sonerror="this\.setAttribute\((?:'|&#39;)data-error(?:'|&#39;), 1\)"/g

export function stripImageErrorHandlers(html: string): string {
  return html.replace(NUXT_IMG_ONERROR, '')
}

/**
 * Politique de sécurité du contenu des pages. Scripts : uniquement ceux portant le nonce de la réponse
 * (et ceux qu'ils chargent : Kkiapay à la demande). Styles en ligne autorisés (attributs `style` de Vue).
 */
export function contentSecurityPolicy(nonce: string, appUrl: string): string {
  const wsOrigin = appUrl ? appUrl.replace(/^http/, 'ws') : ''
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' https://cdn.kkiapay.me`,
    `style-src 'self' 'unsafe-inline'`,
    `font-src 'self' data:`,
    `img-src 'self' data: blob: https:`,
    `connect-src 'self' ${wsOrigin} https://*.kkiapay.me`.replace(/\s+/g, ' ').trim(),
    `frame-src https://*.kkiapay.me https://www.youtube.com https://www.youtube-nocookie.com`,
    `media-src 'self' https:`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self' https://checkout.stripe.com`,
    `frame-ancestors 'none'`,
    ...(appUrl.startsWith('https://') ? ['upgrade-insecure-requests'] : []),
  ].join('; ')
}
