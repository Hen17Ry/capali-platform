import DOMPurify from 'isomorphic-dompurify'
import { looksLikeHtml } from '../../shared/utils/richText'

/**
 * Assainissement du HTML riche saisi dans l'éditeur (ressources, newsletter) : seules les balises
 * de mise en forme produites par TipTap sont conservées ; scripts, gestionnaires d'événements,
 * iframes et URL javascript: sont supprimés.
 */
const ALLOWED_TAGS = [
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'span', 'sub', 'sup', 'small',
  'ul', 'ol', 'li', 'blockquote', 'pre', 'code',
  'a', 'img', 'figure', 'figcaption',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
]
const ALLOWED_ATTR = ['href', 'target', 'rel', 'src', 'alt', 'title', 'style', 'width', 'height', 'colspan', 'rowspan', 'data-color']
/** Liens http(s), mailto, tel et chemins internes (/s3/… pour les images déposées). */
const ALLOWED_URI_REGEXP = /^(?:https?:|mailto:|tel:|\/(?!\/))/i
/** Styles en ligne utilisés par TipTap (couleur, surlignage, alignement) ; tout le reste est retiré. */
const ALLOWED_STYLES = new Set(['color', 'background-color', 'text-align'])
const SAFE_STYLE_VALUE = /^[\w\s#%(),.-]+$/

let hooksInstalled = false
function installHooks() {
  if (hooksInstalled) return
  hooksInstalled = true

  DOMPurify.addHook('uponSanitizeAttribute', (_node, data) => {
    if (data.attrName !== 'style') return
    const kept = data.attrValue
      .split(';')
      .map(rule => rule.split(':').map(part => part.trim()))
      .filter(([property, value]) => property && value && ALLOWED_STYLES.has(property.toLowerCase()) && SAFE_STYLE_VALUE.test(value) && !/url\s*\(|expression/i.test(value))
      .map(([property, value]) => `${property!.toLowerCase()}: ${value}`)
    if (kept.length === 0) data.keepAttr = false
    else data.attrValue = kept.join('; ')
  })

  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    // Liens externes : nouvel onglet sans accès à la page d'origine.
    if (node.tagName === 'A' && node.getAttribute('href')) {
      const href = node.getAttribute('href') ?? ''
      if (/^https?:/i.test(href)) {
        node.setAttribute('target', '_blank')
        node.setAttribute('rel', 'noopener noreferrer nofollow')
      }
      else {
        node.removeAttribute('target')
      }
    }
  })
}

export function sanitizeRichHtml(html: string | null | undefined): string {
  if (!html) return ''
  installHooks()
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
  })
}

/** Contenu d'une ressource : HTML assaini, ou texte brut laissé intact (il est affiché comme texte). */
export function sanitizeResourceContent(content: string | null | undefined): string {
  if (!content) return ''
  return looksLikeHtml(content) ? sanitizeRichHtml(content) : content
}
