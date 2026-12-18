import { describe, expect, it } from 'vitest'
import { looksLikeHtml, plainTextToHtml } from '~~/shared/utils/richText'

describe('looksLikeHtml (affichage des ressources)', () => {
  it('reconnaît le HTML de l\'éditeur riche', () => {
    expect(looksLikeHtml('<p>Bonjour</p>')).toBe(true)
    expect(looksLikeHtml('Intro<br>suite')).toBe(true)
    expect(looksLikeHtml('<h2 class="x">Titre</h2>')).toBe(true)
  })

  it('laisse le texte brut en texte, même avec des chevrons', () => {
    expect(looksLikeHtml('Étape 1\nÉtape 2')).toBe(false)
    expect(looksLikeHtml('Budget < 500 € et loyer > 300 €')).toBe(false)
    expect(looksLikeHtml('Le format <nom>.<prenom>@exemple.fr')).toBe(false)
    expect(looksLikeHtml('')).toBe(false)
    expect(looksLikeHtml(null)).toBe(false)
  })
})

describe('plainTextToHtml (ouverture d\'une ressource en texte brut dans l\'éditeur riche)', () => {
  it('garde les paragraphes et les retours à la ligne', () => {
    expect(plainTextToHtml('Étape 1\nÉtape 2\n\nDeuxième paragraphe')).toBe('<p>Étape 1<br>Étape 2</p><p>Deuxième paragraphe</p>')
    expect(plainTextToHtml('Ligne\r\n\r\nSuite')).toBe('<p>Ligne</p><p>Suite</p>')
  })

  it('échappe les caractères spéciaux au lieu de les interpréter', () => {
    expect(plainTextToHtml('Budget < 500 € & loyer > 300 € <script>alert(1)</script>')).toBe('<p>Budget &lt; 500 € &amp; loyer &gt; 300 € &lt;script&gt;alert(1)&lt;/script&gt;</p>')
  })

  it('laisse un contenu HTML et un contenu vide inchangés', () => {
    expect(plainTextToHtml('<p>Déjà <strong>riche</strong></p>')).toBe('<p>Déjà <strong>riche</strong></p>')
    expect(plainTextToHtml('')).toBe('')
    expect(plainTextToHtml(null)).toBe('')
  })
})
