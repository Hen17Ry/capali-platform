import { load } from 'cheerio'
import { httpError } from './http'

/**
 * Lecture des métadonnées d'une page (titre, description, image, texte principal) pour la reprise d'un lien
 * dans l'administration des ressources (server/api/admin/resources/scrape.post.ts). Les sélecteurs sont fixes :
 * seul le HTML vient de la page récupérée.
 */
export interface ScrapedData {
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
export function detectPlatform(url: string): string {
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
export function detectType(platform: string, url: string): string {
  if (['YouTube', 'TikTok'].includes(platform)) return 'video'
  if (url.includes('webinar') || url.includes('live') || url.includes('event')) return 'webinar'
  return 'article'
}

/**
 * Profondeur d'imbrication maximale, celle à laquelle Chromium arrête lui-même d'imbriquer les éléments
 * (kMaximumHTMLParserDOMTreeDepth). Au-delà, l'analyse par cheerio devient quadratique : une page piégée de
 * 2 Mio bloquerait le serveur plusieurs minutes.
 */
export const MAX_HTML_DEPTH = 512
// Éléments vides ou dont la balise de fin est facultative : ils ne comptent pas, pour ne pas refuser une page
// ordinaire qui ne ferme pas ses <p> ou ses <li>.
const NOT_NESTING = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr',
  'p', 'li', 'dt', 'dd', 'option', 'optgroup', 'tr', 'td', 'th', 'tbody', 'thead', 'tfoot', 'colgroup', 'caption', 'rb', 'rp', 'rt', 'rtc',
  'html', 'head', 'body'])
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noscript'])

const TAG_NAME = /<(\/?)([a-z][\w:-]*)/y

/**
 * Lecture linéaire des balises : vrai si l'imbrication dépasse `max` (sans construire le document).
 * Le parcours se fait sur une seule copie plate de la page (toLowerCase) : sur une chaîne construite par morceaux,
 * V8 peut recopier le texte entier à chaque extraction, ce qui rendrait la vérification elle-même quadratique.
 */
export function htmlDepthExceeds(html: string, max = MAX_HTML_DEPTH): boolean {
  const page = html.toLowerCase()
  let depth = 0
  let start = page.indexOf('<')
  while (start !== -1) {
    const end = page.indexOf('>', start + 1)
    if (end === -1) break
    TAG_NAME.lastIndex = start
    const tag = TAG_NAME.exec(page)
    let next = end + 1
    if (tag && TAG_NAME.lastIndex <= end) {
      const name = tag[2]!
      const closing = tag[1] === '/'
      if (RAW_TEXT.has(name)) {
        // Le contenu d'un <script> ou d'un <style> n'est pas du HTML ; sa balise de fin ne compte pas non plus.
        if (!closing) {
          const close = page.indexOf(`</${name}`, next)
          next = close === -1 ? page.length : page.indexOf('>', close) + 1 || page.length
        }
      }
      else if (!NOT_NESTING.has(name) && page[end - 1] !== '/') {
        if (closing) depth = Math.max(0, depth - 1)
        else if (++depth > max) return true
      }
    }
    start = page.indexOf('<', next)
  }
  return false
}

/** Métadonnées d'une page HTML déjà récupérée (url : lien demandé ; pageUrl : adresse finale, après redirections). */
export function extractPageMetadata(html: string, url: string, pageUrl: string, platform: string): ScrapedData {
  if (htmlDepthExceeds(html)) throw httpError(422, 'Cette page est trop complexe pour être analysée.')
  const $ = load(html)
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
    image: resolveImageUrl(ogImage, pageUrl),
    platform,
    type: detectType(platform, url),
  }
  if (videoId) result.videoId = videoId

  return result
}

/**
 * Extract YouTube video ID from various URL formats
 */
export function extractYouTubeId(url: string): string | null {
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
export function resolveImageUrl(imageUrl: string, pageUrl: string): string {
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
