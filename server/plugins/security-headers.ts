import crypto from 'node:crypto'
import { removeResponseHeader, setResponseHeader } from 'h3'
import { getConfig } from '../utils/config'
import { contentSecurityPolicy, stripImageErrorHandlers } from '../utils/security'

const NONCE_KEY = 'cspNonce'

/** Ajoute le nonce aux balises <script> et <link rel="modulepreload"> générées par Nuxt, puis envoie la CSP correspondante. */
export default defineNitroPlugin((nitroApp) => {
  // « x-powered-by: Nuxt » (posé par le rendu des pages) : information technique inutile aux visiteurs.
  nitroApp.hooks.hook('beforeResponse', (event) => {
    removeResponseHeader(event, 'x-powered-by')
  })

  const { isProduction, appUrl } = getConfig()
  // En développement, Vite injecte des scripts et utilise eval : pas de CSP stricte.
  if (!isProduction) return

  nitroApp.hooks.hook('render:html', (html, { event }) => {
    const nonce = crypto.randomBytes(16).toString('base64')
    event.context[NONCE_KEY] = nonce
    // Scripts et préchargements de modules (sinon bloqués par 'strict-dynamic') ; gestionnaire d'erreur de <NuxtImg>
    // retiré (refusé par la CSP, voir stripImageErrorHandlers).
    const addNonce = (chunk: string) => stripImageErrorHandlers(chunk)
      .replace(/<script(?![^>]*\snonce=)/g, `<script nonce="${nonce}"`)
      .replace(/<link(?=[^>]*\srel="modulepreload")(?![^>]*\snonce=)/g, `<link nonce="${nonce}"`)
    html.head = html.head.map(addNonce)
    html.bodyPrepend = html.bodyPrepend.map(addNonce)
    html.body = html.body.map(addNonce)
    html.bodyAppend = html.bodyAppend.map(addNonce)
  })

  nitroApp.hooks.hook('render:response', (_response, { event }) => {
    const nonce = event.context[NONCE_KEY] as string | undefined
    if (nonce) setResponseHeader(event, 'Content-Security-Policy', contentSecurityPolicy(nonce, appUrl))
  })
})
