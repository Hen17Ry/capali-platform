/**
 * Ajoute le jeton CSRF (cookie `capali_csrf`, déposé par le serveur) à chaque requête d'écriture vers notre API.
 *
 * On intercepte `window.fetch` plutôt que `$fetch` : le `$fetch` importé automatiquement par Nuxt est une copie
 * figée au chargement, alors qu'ofetch (donc `$fetch`, `useFetch`) et les appels `fetch()` directs passent tous
 * par `window.fetch` au moment de la requête.
 *
 * Si le serveur refuse la requête parce que le jeton manquait ou avait expiré, il en dépose un nouveau :
 * on réessaie alors une seule fois avec celui-ci.
 */
const CSRF_COOKIE = 'capali_csrf'
const CSRF_HEADER = 'x-csrf-token'
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function readCsrfCookie(): string {
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${CSRF_COOKIE}=([^;]+)`))
  return match?.[1] ? decodeURIComponent(match[1]) : ''
}

function requestUrl(input: RequestInfo | URL): URL | null {
  try {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    return new URL(raw, window.location.href)
  }
  catch {
    return null
  }
}

function needsToken(input: RequestInfo | URL, init?: RequestInit): boolean {
  const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  if (!UNSAFE.has(method)) return false
  const url = requestUrl(input)
  return url !== null && url.origin === window.location.origin && url.pathname.startsWith('/api/')
}

function withToken(input: RequestInfo | URL, init: RequestInit | undefined, token: string): RequestInit {
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
  if (token) headers.set(CSRF_HEADER, token)
  return { ...init, headers }
}

export default defineNuxtPlugin({
  name: 'capali:csrf',
  enforce: 'pre',
  setup() {
    const nativeFetch = window.fetch.bind(window)

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      if (!needsToken(input, init)) return nativeFetch(input, init)

      // Un objet Request ne peut être envoyé qu'une fois : on garde une copie pour l'éventuel second essai.
      const spare = input instanceof Request ? input.clone() : input
      const sentToken = readCsrfCookie()
      const response = await nativeFetch(input, withToken(input, init, sentToken))

      if (response.status !== 403) return response
      const freshToken = readCsrfCookie()
      if (!freshToken || freshToken === sentToken) return response
      const isCsrfFailure = await response.clone().json()
        .then((body: { data?: { code?: string } }) => body?.data?.code === 'CSRF_INVALID')
        .catch(() => false)
      return isCsrfFailure ? nativeFetch(spare, withToken(spare, init, freshToken)) : response
    }
  },
})
