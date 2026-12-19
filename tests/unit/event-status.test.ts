import { describe, expect, it } from 'vitest'
import { registrationStatus } from '~~/server/utils/eventRegistration'
import { pathForLocale } from '~~/server/utils/locale'

const now = new Date('2026-06-01T12:00:00Z')
const base = { eventDate: new Date('2026-06-10T18:00:00Z'), registrationDeadline: null, isLimited: false, maxAttendees: null }

describe('registrationStatus', () => {
  it('ouvert sans jauge : pas de places restantes affichées', () => {
    expect(registrationStatus(base, 40, now)).toEqual({ status: 'open', seatsLeft: null })
  })
  it('jauge : places restantes, puis complet', () => {
    expect(registrationStatus({ ...base, isLimited: true, maxAttendees: 10 }, 7, now)).toEqual({ status: 'open', seatsLeft: 3 })
    expect(registrationStatus({ ...base, isLimited: true, maxAttendees: 10 }, 10, now)).toEqual({ status: 'full', seatsLeft: 0 })
    expect(registrationStatus({ ...base, isLimited: true, maxAttendees: 10 }, 12, now)).toEqual({ status: 'full', seatsLeft: 0 })
  })
  it('date limite dépassée puis événement passé, prioritaires sur la jauge', () => {
    expect(registrationStatus({ ...base, registrationDeadline: new Date('2026-05-31T00:00:00Z'), isLimited: true, maxAttendees: 1 }, 1, now).status).toBe('closed')
    expect(registrationStatus({ ...base, eventDate: new Date('2026-05-01T00:00:00Z') }, 0, now).status).toBe('past')
  })
})

describe('pathForLocale', () => {
  it('le français reste sans préfixe, l\'anglais passe sous /en, sans doublon', () => {
    expect(pathForLocale('fr', '/events/1')).toBe('/events/1')
    expect(pathForLocale('en', '/events/1')).toBe('/en/events/1')
    expect(pathForLocale('en', '/')).toBe('/en')
    expect(pathForLocale('en', '/en/dashboard')).toBe('/en/dashboard')
  })
})
