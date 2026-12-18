import { describe, expect, it } from 'vitest'
import { FORUM_CATEGORY_CODES } from '~~/app/utils/forumCategories'
import { FORUM_CATEGORIES, LEGACY_FORUM_CATEGORIES, normalizeForumCategory, storedCategoriesFor } from '~~/server/utils/forum'

describe('catégories du forum = thèmes des ressources (PD-12)', () => {
  it('reprend les 8 thèmes des ressources, plus « general »', () => {
    expect([...FORUM_CATEGORIES].sort()).toEqual(['banque', 'droits', 'emploi', 'etudes', 'general', 'logement', 'orientation', 'sante', 'vie_quotidienne'])
  })

  it('la liste affichée par l\'interface est celle du serveur', () => {
    expect([...FORUM_CATEGORY_CODES]).toEqual([...FORUM_CATEGORIES])
  })

  it('convertit les anciens libellés sans réécrire les données', () => {
    expect(normalizeForumCategory('Démarches Administratives')).toBe('droits')
    expect(normalizeForumCategory('Emploi & Stages')).toBe('emploi')
    expect(normalizeForumCategory('logement')).toBe('logement')
    expect(normalizeForumCategory('inconnue')).toBe('general')
    expect(normalizeForumCategory(undefined)).toBe('general')
    for (const code of Object.values(LEGACY_FORUM_CATEGORIES)) expect(FORUM_CATEGORIES).toContain(code)
  })

  it('un filtre retrouve aussi les discussions enregistrées avec l\'ancien libellé', () => {
    expect(storedCategoriesFor('logement').sort()).toEqual(['Logement', 'logement'])
    expect(storedCategoriesFor('general').sort()).toEqual(['general', 'Général', 'Événements'].sort())
    expect(storedCategoriesFor('sante')).toEqual(['sante'])
  })
})
