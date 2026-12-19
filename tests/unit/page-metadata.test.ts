import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { detectPlatform, extractPageMetadata, htmlDepthExceeds, MAX_HTML_DEPTH, resolveImageUrl } from '~~/server/utils/pageMetadata'

/**
 * P3-3 : css-what passe en 8.1 (override npm, correctifs GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff, GHSA-4x64-245j-54h4).
 * La reprise d'un lien dans l'administration des ressources, seul usage de cheerio, doit rester identique.
 */
const page = `<!doctype html><html lang="fr"><head><title> Titre de la page </title>
<meta property="og:title" content="Titre OG"><meta name="twitter:title" content="Titre Twitter">
<meta property="og:description" content="Résumé OG"><meta name="description" content="Description simple">
<meta property="og:image" content="/images/couverture.jpg"></head>
<body><nav>Menu</nav><article><h1>Article</h1><p>Premier paragraphe.</p><script>tracker()</script><style>.x{}</style>
<nav>Fil d'Ariane</nav><div class="ads">Publicité</div><aside class="sidebar">À lire aussi</aside><footer>Pied</footer>
<p>Second paragraphe.</p></article><article>Autre article</article></body></html>`

describe('lecture des métadonnées d\'une page', () => {
  it('utilise css-what 8.1 ou plus récent', () => {
    const require = createRequire(import.meta.url)
    const [major, minor] = (require('css-what/package.json') as { version: string }).version.split('.').map(Number)
    expect(major! > 8 || (major === 8 && minor! >= 1)).toBe(true)
  })

  it('lit titre, description, image et texte du premier article sans scripts, styles ni encarts', () => {
    const data = extractPageMetadata(page, 'https://blog.example.org/article', 'https://blog.example.org/article/', 'Web')
    expect(data).toMatchObject({
      title: 'Titre OG',
      description: 'Résumé OG',
      image: 'https://blog.example.org/images/couverture.jpg',
      platform: 'Web',
      type: 'article',
    })
    expect(data.content).toContain('Premier paragraphe.')
    expect(data.content).toContain('Second paragraphe.')
    expect(data.content).not.toMatch(/tracker|\.x\{|Fil d'Ariane|Publicité|À lire aussi|Pied|Autre article/)
  })

  it('se replie sur les balises Twitter puis <title>, et sur la description quand il n\'y a pas d\'article', () => {
    const twitter = extractPageMetadata('<head><title>T</title><meta name="twitter:title" content="TW"><meta name="description" content="D"></head><body><p>x</p></body>', 'https://a.example/x', 'https://a.example/x', 'Web')
    expect(twitter).toMatchObject({ title: 'TW', description: 'D', content: 'D', image: '' })
    expect(extractPageMetadata('<title> Seul titre </title>', 'https://a.example', 'https://a.example', 'Web').title).toBe('Seul titre')
  })

  it('YouTube : identifiant de vidéo et description de la page', () => {
    const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    const data = extractPageMetadata('<meta name="description" content="Vidéo"><meta property="og:description" content="OG">', url, url, detectPlatform(url))
    expect(data).toMatchObject({ platform: 'YouTube', type: 'video', videoId: 'dQw4w9WgXcQ', content: 'Vidéo' })
  })

  it('n\'accepte que des images https', () => {
    expect(resolveImageUrl('http://cdn.example/a.png', 'https://site.example/')).toBe('')
    expect(resolveImageUrl('javascript:alert(1)', 'https://site.example/')).toBe('')
    expect(resolveImageUrl('//cdn.example/a.png', 'https://site.example/')).toBe('https://cdn.example/a.png')
  })

  it('refuse vite une page piégée (imbrication profonde) au lieu de bloquer le serveur', () => {
    const deep = '<div>'.repeat(180_000) + 'x' + '</div>'.repeat(180_000)
    const started = performance.now()
    expect(() => extractPageMetadata(`<title>t</title>${deep}`, 'https://a.example', 'https://a.example', 'Web')).toThrow(/trop complexe/)
    expect(performance.now() - started).toBeLessThan(1000)
    expect(htmlDepthExceeds('<div>'.repeat(MAX_HTML_DEPTH + 1))).toBe(true)
    expect(htmlDepthExceeds('<div>'.repeat(MAX_HTML_DEPTH))).toBe(false)
  })

  it('accepte une page ordinaire : <p> et <li> non fermés, scripts, éléments vides, balises auto-fermantes', () => {
    const list = '<ul>' + '<li>élément'.repeat(5000) + '</ul>'
    const paragraphs = '<p>texte'.repeat(5000)
    const scripts = '<script>for (let i = 0; i < n; i++) { html += "<div>" }</script>'.repeat(2000)
    const voids = '<br><img src="a.png"><input><hr><svg><path d="M0 0"/></svg>'.repeat(2000)
    for (const body of [list, paragraphs, scripts, voids]) expect(htmlDepthExceeds(`<html><body>${body}</body></html>`)).toBe(false)
    const nested = '<div>'.repeat(300) + '<article><p>Contenu</p></article>' + '</div>'.repeat(300)
    expect(extractPageMetadata(nested, 'https://a.example', 'https://a.example', 'Web').content).toBe('Contenu')
  })

  it('reste linéaire sur une page faite de chevrons sans fin de balise ni scripts', () => {
    const started = performance.now()
    htmlDepthExceeds('<a'.repeat(1_000_000))
    htmlDepthExceeds('<script>x</script>'.repeat(100_000))
    expect(performance.now() - started).toBeLessThan(1000)
  })
})
