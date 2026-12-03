import { describe, expect, it } from 'vitest'
import { looksLikeHtml } from '~~/shared/utils/richText'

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
