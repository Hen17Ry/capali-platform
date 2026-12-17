import { z } from 'zod'
import { load } from 'cheerio'
import { httpError, validateBody } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { assertFetchableUrl, safeFetchText } from '~~/server/utils/safeFetch'
import { defineAdminHandler } from '~~/server/utils/auth'

interface ScrapedData {
  title: string
  description: string
  content: string
  image: string
  platform: string
  type: string
  videoId?: string
}

/**
 * Detect platform from URL
 */
function detectPlatform(url: string): string {
  const host = new URL(url).hostname.toLowerCase()
  if (host.includes('instagram.com')) return 'Instagram'
  if (host.includes('linkedin.com')) return 'LinkedIn'
  if (host.includes('tiktok.com')) return 'TikTok'
  if (host.includes('youtube.com') || host.includes('youtu.be')) return 'YouTube'
  if (host.includes('twitter.com') || host.includes('x.com')) return 'X (Twitter)'
  if (host.includes('facebook.com')) return 'Facebook'
  return 'Web'
}

/**
 * Detect resource type from platform
 */
function detectType(platform: string, url: string): string {
  if (['YouTube', 'TikTok'].includes(platform)) return 'video'
  if (url.includes('webinar') || url.includes('live') || url.includes('event')) return 'webinar'
  return 'article'
}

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

  const $ = load(page.body)
  const ogTitle = $('meta[property="og:title"]').attr('content')
    || $('meta[name="twitter:title"]').attr('content')
    || $('title').text()
    || ''
  const ogDescription = $('meta[property="og:description"]').attr('content')
    || $('meta[name="twitter:description"]').attr('content')
    || $('meta[name="description"]').attr('content')
    || ''
  const ogImage = $('meta[property="og:image"]').attr('content')
    || $('meta[name="twitter:image"]').attr('content')
    || ''

  let mainContent = ogDescription
  let videoId: string | undefined
  if (platform === 'YouTube') {
    mainContent = $('meta[name="description"]').attr('content') || ogDescription
    videoId = extractYouTubeId(url) ?? undefined
  }
  else if (!['LinkedIn', 'Instagram'].includes(platform)) {
    const article = $('article').first()
    if (article.length) {
      article.find('script, style, nav, footer, .ads, .sidebar').remove()
      mainContent = article.text() || ogDescription
    }
  }

  const result: ScrapedData = {
    title: ogTitle.trim().slice(0, 255),
    description: ogDescription.trim().slice(0, 500),
    // Texte brut uniquement : il sera repris dans l'éditeur puis assaini à l'enregistrement.
    content: mainContent.trim().slice(0, 20_000),
    image: resolveImageUrl(ogImage, page.url),
    platform,
    type: detectType(platform, url),
  }
  if (videoId) result.videoId = videoId

  return { data: result }
})

/**
 * Extract YouTube video ID from various URL formats
 */
function extractYouTubeId(url: string): string | null {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
  ]
  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match && match[1]) return match[1]
  }
  return null
}

/**
 * Resolve relative image URLs to absolute
 */
function resolveImageUrl(imageUrl: string, pageUrl: string): string {
  if (!imageUrl) return ''
  try {
    const resolved = new URL(imageUrl, pageUrl)
    // Image reprise comme couverture : https uniquement (contenu mixte bloqué par les navigateurs).
    return resolved.protocol === 'https:' ? resolved.toString() : ''
  }
  catch {
    return ''
  }
}
