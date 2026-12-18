import { z } from 'zod'
import { httpError, validateBody } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { assertFetchableUrl, safeFetchText } from '~~/server/utils/safeFetch'
import { defineAdminHandler } from '~~/server/utils/auth'
import { detectPlatform, extractPageMetadata } from '~~/server/utils/pageMetadata'

const bodySchema = z.object({ url: z.string().trim().min(1, 'URL manquante.').max(2000) })

export default defineAdminHandler(async (event) => {
  const { url } = await validateBody(event, bodySchema)
  const platform = detectPlatform(assertFetchableUrl(url).toString())

  let page
  try {
    // Récupération protégée contre les requêtes vers le réseau interne (SSRF).
    page = await safeFetchText(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; CapALIBot/1.0)',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
      },
    })
  }
  catch (error) {
    if ((error as { statusCode?: number }).statusCode) throw error
    logger.warn('scrape.fetch_failed', { error, host: new URL(url).hostname })
    throw httpError(422, 'Impossible de récupérer le contenu de ce lien. Vérifiez l\'URL et réessayez.')
  }

  if (page.status < 200 || page.status >= 300) {
    throw httpError(422, `Impossible de récupérer la page (HTTP ${page.status}).`)
  }
  if (page.contentType && !/html|xml/i.test(page.contentType)) {
    throw httpError(422, 'Ce lien ne pointe pas vers une page web.')
  }

  return { data: extractPageMetadata(page.body, url, page.url, platform) }
})
