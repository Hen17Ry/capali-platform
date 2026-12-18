import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { db, schema } from './db'

/**
 * Consultation des ressources (cahier des charges §4.3, Must Have) : recherche sur le titre et le contenu, filtres
 * combinables, brouillons jamais publiés, 20 par page, tri par date de publication décroissante.
 */
const tag = () => `zq${crypto.randomBytes(4).toString('hex')}`

async function resource(values: Partial<typeof schema.resources.$inferInsert> & { title: string }) {
  const [row] = await db.insert(schema.resources).values({
    content: 'Contenu de test.',
    theme: 'logement',
    targetLevel: 'first_month',
    isDraft: false,
    publishedAt: new Date(),
    ...values,
  }).returning()
  return row!
}

type Item = { id: string, title: string }

describe('liste publique des ressources', () => {
  it('recherche dans le titre et dans le contenu, sans montrer les brouillons', async () => {
    const word = tag()
    const inTitle = await resource({ title: `Ouvrir un compte ${word}` })
    const inContent = await resource({ title: 'Démarches CAF', content: `Étapes détaillées ${word} pour la CAF.` })
    await resource({ title: `Brouillon ${word}`, isDraft: true })

    const res = await new ApiClient().get(`/api/resources?q=${word}`)
    expect(res.status).toBe(200)
    expect((res.body.data as Item[]).map(item => item.id).sort()).toEqual([inTitle.id, inContent.id].sort())
    expect(res.body.meta.total).toBe(2)
  })

  it('combine thème, format, étape et pays', async () => {
    const word = tag()
    const match = await resource({ title: `Banque ${word}`, theme: 'banque', type: 'video', targetLevel: 'predeparture', targetCountry: 'benin' })
    await resource({ title: `Banque ${word} 2`, theme: 'banque', type: 'article', targetLevel: 'predeparture', targetCountry: 'benin' })
    await resource({ title: `Banque ${word} 3`, theme: 'banque', type: 'video', targetLevel: 'installed', targetCountry: 'benin' })
    await resource({ title: `Santé ${word}`, theme: 'sante', type: 'video', targetLevel: 'predeparture', targetCountry: 'benin' })

    const res = await new ApiClient().get(`/api/resources?q=${word}&theme=banque&type=video&level=predeparture&country=benin`)
    expect((res.body.data as Item[]).map(item => item.id)).toEqual([match.id])
  })

  it('20 par page par défaut, du plus récent au plus ancien', async () => {
    const word = tag()
    const base = Date.now() - 30 * 24 * 3600_000
    for (let i = 0; i < 23; i++) await resource({ title: `Guide ${word} n°${i}`, publishedAt: new Date(base + i * 60_000) })

    const first = await new ApiClient().get(`/api/resources?q=${word}`)
    expect(first.body.data).toHaveLength(20)
    expect(first.body.meta).toMatchObject({ total: 23, page: 1, perPage: 20, totalPages: 2 })
    expect((first.body.data as Item[])[0]!.title).toBe(`Guide ${word} n°22`)

    const second = await new ApiClient().get(`/api/resources?q=${word}&page=2`)
    expect((second.body.data as Item[]).map(item => item.title)).toEqual([`Guide ${word} n°2`, `Guide ${word} n°1`, `Guide ${word} n°0`])
  })

  it('un filtre inconnu est ignoré, une recherche avec caractères spéciaux ne casse rien', async () => {
    expect((await new ApiClient().get('/api/resources?theme=inexistant')).status).toBe(200)
    const res = await new ApiClient().get(`/api/resources?q=${encodeURIComponent('100%_\\')}`)
    expect(res.status).toBe(200)
    expect(res.body.meta.total).toBe(0)
  })
})
