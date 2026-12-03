import { getRequestHeader, sendProxy, setResponseHeader } from 'h3'
import { getConfig } from '~~/server/utils/config'
import { httpError } from '~~/server/utils/http'

const INLINE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'])
const FORWARDED_HEADERS = ['range', 'if-none-match', 'if-modified-since']

/**
 * Sert les fichiers du stockage S3/MinIO sous /s3/** (même domaine que l'application).
 * Pour qu'un fichier déposé ne puisse jamais exécuter de script sur notre domaine :
 * - CSP `sandbox` et `nosniff` sur toutes les réponses (y compris les anciens SVG/HTML déjà stockés) ;
 * - tout ce qui n'est pas une image est forcé en téléchargement.
 * Les cookies du visiteur ne sont pas transmis au stockage.
 */
export default defineEventHandler(async (event) => {
  const key = event.context.params?.key ?? ''
  if (!key || key.length > 300 || key.includes('..') || !/^[\w-]+\/[^/\\]+$/.test(key)) {
    throw httpError(404, 'Fichier introuvable.')
  }

  const { publicUrl } = getConfig().s3
  if (!publicUrl) throw httpError(503, 'Le stockage de fichiers n\'est pas configuré.', 'SERVICE_UNAVAILABLE')

  const [folder, filename] = key.split('/') as [string, string]
  const target = `${publicUrl}/${encodeURIComponent(folder)}/${encodeURIComponent(filename)}`
  const extension = filename.split('.').pop()?.toLowerCase() ?? ''

  const headers: Record<string, string> = {}
  for (const name of FORWARDED_HEADERS) {
    const value = getRequestHeader(event, name)
    if (value) headers[name] = value
  }

  return sendProxy(event, target, {
    headers,
    onResponse(proxyEvent, response) {
      // Appliqué après la copie des en-têtes du stockage, pour qu'il ne puisse pas les écraser.
      setResponseHeader(proxyEvent, 'X-Content-Type-Options', 'nosniff')
      setResponseHeader(proxyEvent, 'Content-Security-Policy', 'default-src \'none\'; img-src \'self\'; style-src \'unsafe-inline\'; sandbox')
      if (!INLINE_EXTENSIONS.has(extension) && response.ok) {
        const current = response.headers.get('content-disposition')
        if (!current?.startsWith('attachment')) setResponseHeader(proxyEvent, 'Content-Disposition', 'attachment')
      }
    },
  })
})
