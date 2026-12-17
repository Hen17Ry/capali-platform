import { setResponseHeaders } from 'h3'
import { getConfig } from '../utils/config'
import { httpError } from '../utils/http'
import { logger } from '../utils/logger'
import {
  checkBodySize,
  checkCsrf,
  ensureCsrfCookie,
  isCsrfExempt,
  routedPathname,
  UNSAFE_METHODS,
} from '../utils/security'

/**
 * En-têtes de sécurité communs et protection CSRF (double cookie + contrôle de l'origine).
 * La CSP des pages HTML est ajoutée par server/plugins/security-headers.ts (nonce par réponse).
 */
export default defineEventHandler((event) => {
  const { appUrl } = getConfig()
  // Chemin décodé, celui du routeur : « /%61pi/… » est une route d'API comme « /api/… ».
  const path = routedPathname(event)

  setResponseHeaders(event, {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'DENY',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    ...(appUrl.startsWith('https://')
      ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' }
      : {}),
  })

  if (!path.startsWith('/api/')) {
    // Pages : le jeton CSRF est déposé dès la première visite.
    if (!path.startsWith('/_nuxt/') && !path.startsWith('/s3/')) ensureCsrfCookie(event)
    return
  }

  const sizeProblem = checkBodySize(event, path)
  if (sizeProblem === 'too_large')
    throw httpError(413, 'Requête trop volumineuse.', 'PAYLOAD_TOO_LARGE')
  if (sizeProblem === 'length_required') throw httpError(411, 'Taille de la requête manquante.')

  if (!UNSAFE_METHODS.has(event.method) || isCsrfExempt(path)) return

  const failure = checkCsrf(event)
  if (failure) {
    // Jeton absent (premier appel, cookie expiré) : on en dépose un ; le client réessaie une fois.
    ensureCsrfCookie(event)
    logger.warn('security.csrf_rejected', { path, reason: failure })
    throw httpError(
      403,
      'Requête refusée par la protection de sécurité. Rechargez la page et réessayez.',
      'CSRF_INVALID'
    )
  }
})
