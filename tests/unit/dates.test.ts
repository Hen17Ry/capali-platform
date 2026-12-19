import { describe, expect, it } from 'vitest'
import { addBusinessDays, parisWeekday } from '~~/server/utils/dates'

const days = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / 86_400_000)

describe('addBusinessDays (délai de réponse des mentors)', () => {
  it('compte 5 jours ouvrés en sautant le week-end', () => {
    const thursday = new Date('2026-12-03T10:00:00Z')
    const deadline = addBusinessDays(thursday, 5)
    expect(parisWeekday(deadline)).toBe('Thu')
    expect(days(thursday, deadline)).toBe(7)
  })

  it('du lundi au lundi suivant', () => {
    const monday = new Date('2026-12-07T09:00:00Z')
    expect(days(monday, addBusinessDays(monday, 5))).toBe(7)
  })

  it('une demande du samedi expire le vendredi suivant', () => {
    const saturday = new Date('2026-12-05T15:00:00Z')
    const deadline = addBusinessDays(saturday, 5)
    expect(parisWeekday(deadline)).toBe('Fri')
    expect(days(saturday, deadline)).toBe(6)
  })

  it('utilise le jour de la semaine à Paris (dimanche 23 h 30 UTC = lundi à Paris)', () => {
    expect(parisWeekday(new Date('2026-12-06T23:30:00Z'))).toBe('Mon')
  })

  it('ne modifie pas la date de départ', () => {
    const start = new Date('2026-12-03T10:00:00Z')
    addBusinessDays(start, 5)
    expect(start.toISOString()).toBe('2026-12-03T10:00:00.000Z')
  })
})
