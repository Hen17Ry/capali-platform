const HTML_TAG = /<\/?(?:p|h[1-6]|ul|ol|li|blockquote|br|strong|em|b|i|u|a|img|figure|pre|code|div|span|hr)\b[^>]*>/i

/**
 * Contenu de ressource écrit en HTML (éditeur riche, import) ou en texte brut (ressources saisies pendant la période où
 * le back-office utilisait une simple zone de texte).
 * Serveur : seul le HTML passe par DOMPurify (le texte brut resterait sinon truffé de `&amp;`).
 * Client : le HTML assaini est rendu tel quel, le texte brut est affiché comme texte avec ses retours à la ligne.
 */
export function looksLikeHtml(content: string | null | undefined): boolean {
  return Boolean(content && HTML_TAG.test(content))
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }

/**
 * Texte brut → HTML pour l'éditeur riche : paragraphes séparés par une ligne vide, retours à la ligne conservés,
 * caractères spéciaux échappés. Un contenu déjà en HTML est renvoyé tel quel.
 */
export function plainTextToHtml(content: string | null | undefined): string {
  if (!content) return ''
  if (looksLikeHtml(content)) return content
  return content
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map(block => block.trim())
    .filter(Boolean)
    .map(block => `<p>${block.replace(/[&<>"']/g, char => ESCAPES[char]!).replace(/\n/g, '<br>')}</p>`)
    .join('')
}
