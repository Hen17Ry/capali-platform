import { describe, expect, it } from 'vitest'
import { eventInputSchema, eventPatchSchema, normalizeEventPricing, resourceInputSchema } from '~~/server/utils/content'
import { validatePatchBody } from '~~/server/utils/http'
import { fakeEvent } from '../helpers/h3'

const validEvent = { title: 'Soirée d\'accueil', type: 'online', eventDate: '2027-01-10T18:00:00.000Z' }

describe('validatePatchBody', () => {
  it('ne garde que les champs envoyés (pas de remise à zéro des autres)', async () => {
    const body = await validatePatchBody(fakeEvent({ method: 'PATCH', body: { title: 'Nouveau titre' } }), resourceInputSchema.partial())
    expect(body).toEqual({ title: 'Nouveau titre' })
  })

  it('conserve un champ explicitement vidé', async () => {
    const body = await validatePatchBody(fakeEvent({ method: 'PATCH', body: { excerpt: '', isDraft: false } }), resourceInputSchema.partial())
    expect(body).toEqual({ excerpt: null, isDraft: false })
  })

  it('valide toujours les champs envoyés', async () => {
    await expect(validatePatchBody(fakeEvent({ method: 'PATCH', body: { title: 'ab' } }), resourceInputSchema.partial()))
      .rejects.toMatchObject({ statusCode: 400, data: { code: 'VALIDATION_ERROR' } })
  })

  it('un PATCH d\'événement sans isPaid ne remet pas le prix à zéro', async () => {
    const body = normalizeEventPricing(await validatePatchBody(fakeEvent({ method: 'PATCH', body: { title: 'Autre titre' } }), eventPatchSchema))
    expect(body).toEqual({ title: 'Autre titre' })
  })
})

describe('règles des événements', () => {
  it('accepte un événement gratuit minimal', () => {
    const parsed = eventInputSchema.parse(validEvent)
    expect(parsed.isPaid).toBe(false)
    expect(parsed.eventDate).toBeInstanceOf(Date)
  })

  it('exige un prix d\'au moins 1 € pour un événement payant', () => {
    const result = eventInputSchema.safeParse({ ...validEvent, isPaid: true })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.path).toEqual(['priceEur'])
  })

  it('refuse les centimes', () => {
    expect(eventInputSchema.safeParse({ ...validEvent, isPaid: true, priceEur: 9.5 }).success).toBe(false)
  })

  it('exige un nombre de places pour un événement limité', () => {
    expect(eventInputSchema.safeParse({ ...validEvent, isLimited: true }).success).toBe(false)
    expect(eventInputSchema.safeParse({ ...validEvent, isLimited: true, maxAttendees: '30' }).success).toBe(true)
  })

  it('refuse une clôture des inscriptions après l\'événement', () => {
    expect(eventInputSchema.safeParse({ ...validEvent, registrationDeadline: '2027-02-01T00:00:00.000Z' }).success).toBe(false)
  })

  it('normalizeEventPricing met le prix à 0 si gratuit et retire la limite de places', () => {
    expect(normalizeEventPricing({ isPaid: false, priceEur: 20, isLimited: false, maxAttendees: 50 }))
      .toEqual({ isPaid: false, priceEur: 0, isLimited: false, maxAttendees: null })
  })
})

describe('ressources', () => {
  const validResource = { title: 'Ouvrir un compte bancaire', content: '<p>Étapes</p>', theme: 'banque', targetLevel: 'first_month' }

  it('applique les valeurs par défaut à la création', () => {
    const result = resourceInputSchema.safeParse(validResource)
    if (!result.success) throw new Error(JSON.stringify(result.error.issues))
    expect(result.data).toMatchObject({ type: 'article', targetCountry: 'both', isDraft: true, coverImage: null })
  })

  it.each([
    ['javascript:alert(1)'],
    ['http://exemple.com/image.png'],
    ['/s3/../../etc/passwd'],
  ])('refuse une image non sûre : %s', (coverImage) => {
    expect(resourceInputSchema.safeParse({ ...validResource, coverImage }).success).toBe(false)
  })

  it('accepte une image déposée ou en https', () => {
    expect(resourceInputSchema.safeParse({ ...validResource, coverImage: '/s3/resources/123-abc.png' }).success).toBe(true)
    expect(resourceInputSchema.safeParse({ ...validResource, coverImage: 'https://images.exemple.com/a.jpg' }).success).toBe(true)
  })
})
