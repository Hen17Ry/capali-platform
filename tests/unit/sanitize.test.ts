import { describe, expect, it } from 'vitest'
import { sanitizeResourceContent, sanitizeRichHtml } from '~~/server/utils/sanitize'

describe('sanitizeRichHtml', () => {
  it('conserve la mise en forme produite par l\'éditeur', () => {
    const input = '<h2>Titre</h2><p><strong>Gras</strong> <em>italique</em> <mark>surligné</mark></p><ul><li>un</li></ul>'
    expect(sanitizeRichHtml(input)).toBe(input)
  })

  it.each([
    ['<script>alert(1)</script><p>ok</p>', '<p>ok</p>'],
    ['<img src="/s3/a.png" onerror="alert(1)">', '<img src="/s3/a.png">'],
    ['<a href="javascript:alert(1)">lien</a>', '<a>lien</a>'],
    ['<iframe src="https://evil.example"></iframe><p>ok</p>', '<p>ok</p>'],
    ['<img src="//evil.example/pixel.png">', '<img>'],
    ['<svg onload="alert(1)"><p>ok</p></svg>', '<p>ok</p>'],
    ['<p style="color: red; position: fixed; background-image: url(https://evil.example)">texte</p>', '<p style="color: red">texte</p>'],
    ['<form action="/api/auth/logout"><button>x</button></form>', 'x'],
  ])('supprime le contenu dangereux (%#)', (input, expected) => {
    expect(sanitizeRichHtml(input)).toBe(expected)
  })

  it('ouvre les liens externes dans un nouvel onglet sans accès à la page d\'origine', () => {
    expect(sanitizeRichHtml('<a href="https://campusfrance.org">Campus France</a>'))
      .toBe('<a href="https://campusfrance.org" target="_blank" rel="noopener noreferrer nofollow">Campus France</a>')
  })

  it('garde les liens internes et les images déposées', () => {
    expect(sanitizeRichHtml('<a href="/resources" target="_blank">voir</a>')).toBe('<a href="/resources">voir</a>')
    expect(sanitizeRichHtml('<img src="/s3/resources/a.png" alt="plan">')).toBe('<img src="/s3/resources/a.png" alt="plan">')
  })

  it('renvoie une chaîne vide pour une valeur absente', () => {
    expect(sanitizeRichHtml(null)).toBe('')
    expect(sanitizeRichHtml(undefined)).toBe('')
  })
})

describe('sanitizeResourceContent', () => {
  it('laisse le texte brut intact (pas d\'entités HTML qui s\'accumulent à chaque modification)', () => {
    const text = 'Loyer < 500 € & charges > 50 €\nÉtape 2 : "dossier" complet'
    expect(sanitizeResourceContent(text)).toBe(text)
    expect(sanitizeResourceContent(sanitizeResourceContent(text))).toBe(text)
  })

  it('assainit le contenu HTML', () => {
    expect(sanitizeResourceContent('<p>Bonjour</p><script>alert(1)</script>')).toBe('<p>Bonjour</p>')
  })

  it('du balisage non reconnu reste du texte (affiché tel quel, donc inoffensif)', () => {
    expect(sanitizeResourceContent('<svg onload=alert(1)>')).toBe('<svg onload=alert(1)>')
  })
})
