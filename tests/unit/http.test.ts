import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { emailSchema, escapeLike, escapeRegExp, isUniqueViolation, objectIdSchema, pageQuerySchema, uuidSchema, validateInput } from '~~/server/utils/http'

function validationError(fn: () => unknown) {
  try {
    fn()
  }
  catch (error) {
    return error as { statusCode: number, message: string, data: { code: string, issues: { path: string, message: string }[] } }
  }
  throw new Error('validation attendue en échec')
}

describe('validateInput', () => {
  it('renvoie les données validées et transformées', () => {
    expect(validateInput(z.object({ email: emailSchema }), { email: '  Alice@Example.COM ' })).toEqual({ email: 'alice@example.com' })
  })

  it('lève une 400 VALIDATION_ERROR avec un message lisible préfixé par le champ', () => {
    const error = validationError(() => validateInput(z.object({ email: emailSchema }), { email: 'pas-un-email' }))
    expect(error.statusCode).toBe(400)
    expect(error.data.code).toBe('VALIDATION_ERROR')
    expect(error.message).toBe('Email : adresse email invalide.')
    expect(error.data.issues).toEqual([{ path: 'email', message: 'Email : adresse email invalide.' }])
  })

  it('signale un champ manquant', () => {
    expect(validationError(() => validateInput(z.object({ title: z.string() }), {})).message).toBe('Titre : champ obligatoire.')
  })

  it.each([
    [z.object({ title: z.string().min(5) }), { title: 'ab' }, 'Titre : au moins 5 caractère(s).'],
    [z.object({ title: z.string().max(3) }), { title: 'abcd' }, 'Titre : au plus 3 caractère(s).'],
    [z.object({ tags: z.array(z.string()).max(2) }), { tags: ['a', 'b', 'c'] }, 'tags : au plus 2 élément(s).'],
    [z.object({ amount: z.number().min(1) }), { amount: 0 }, 'Montant : valeur minimale : 1.'],
    [z.object({ category: z.enum(['A', 'B']) }), { category: 'C' }, 'Catégorie : valeur non autorisée.'],
    [z.object({ when: z.coerce.date() }), { when: 'pas une date' }, 'when : date invalide.'],
  ])('traduit les erreurs génériques en français (%#)', (schema, input, expected) => {
    expect(validationError(() => validateInput(schema, input)).message).toBe(expected)
  })

  it('conserve tel quel un message écrit dans le schéma', () => {
    const schema = z.object({ password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères.') })
    expect(validationError(() => validateInput(schema, { password: 'court' })).message).toBe('Le mot de passe doit contenir au moins 8 caractères.')
  })

  it('remonte tous les champs en erreur', () => {
    const error = validationError(() => validateInput(z.object({ email: emailSchema, title: z.string() }), {}))
    expect(error.data.issues.map(issue => issue.path)).toEqual(['email', 'title'])
  })
})

describe('schémas réutilisables', () => {
  it('uuidSchema accepte le format 8-4-4-4-12 et refuse le reste', () => {
    expect(uuidSchema.safeParse('8da0e14a-5fa8-4f99-bcec-b1bd351ac77e').success).toBe(true)
    expect(uuidSchema.safeParse('00000000-0000-0000-0000-000000000001').success).toBe(true)
    expect(uuidSchema.safeParse('1 OR 1=1').success).toBe(false)
  })

  it('objectIdSchema n\'accepte que 24 caractères hexadécimaux', () => {
    expect(objectIdSchema.safeParse('6b1142603b9e574203581985').success).toBe(true)
    expect(objectIdSchema.safeParse({ $gt: '' }).success).toBe(false)
    expect(objectIdSchema.safeParse('not-an-id').success).toBe(false)
  })

  it('pageQuerySchema applique les valeurs par défaut et convertit les nombres', () => {
    expect(pageQuerySchema.parse({})).toEqual({ page: 1, limit: 20 })
    expect(pageQuerySchema.parse({ page: '3', limit: '50' })).toEqual({ page: 3, limit: 50 })
    expect(pageQuerySchema.safeParse({ limit: '1000' }).success).toBe(false)
  })
})

describe('échappements', () => {
  it('escapeRegExp neutralise les métacaractères', () => {
    const pattern = new RegExp(escapeRegExp('(.*'))
    expect(pattern.test('a(.*b')).toBe(true)
    expect(pattern.test('abc')).toBe(false)
  })

  it('escapeLike neutralise les jokers SQL', () => {
    expect(escapeLike('100%_\\')).toBe('100\\%\\_\\\\')
  })

  it('isUniqueViolation reconnaît le code PostgreSQL 23505, direct ou encapsulé', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true)
    expect(isUniqueViolation({ cause: { code: '23505' } })).toBe(true)
    expect(isUniqueViolation(new Error('autre'))).toBe(false)
  })
})
