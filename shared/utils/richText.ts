const HTML_TAG = /<\/?(?:p|h[1-6]|ul|ol|li|blockquote|br|strong|em|b|i|u|a|img|figure|pre|code|div|span|hr)\b[^>]*>/i

/**
 * Contenu de ressource écrit en HTML (ancien éditeur riche, import) ou en texte brut (éditeur actuel).
 * Serveur : seul le HTML passe par DOMPurify (le texte brut resterait sinon truffé de `&amp;`).
 * Client : le HTML assaini est rendu tel quel, le texte brut est affiché comme texte avec ses retours à la ligne.
 */
export function looksLikeHtml(content: string | null | undefined): boolean {
  return Boolean(content && HTML_TAG.test(content))
}
