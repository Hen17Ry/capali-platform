import { describe, expect, it } from 'vitest'
import { OUTBOX_MAX_ATTEMPTS, outboxBackoffMs } from '~~/server/utils/emailOutbox'

/** P3-11 : délais entre essais. Tous les essais tiennent dans la fenêtre d'idempotence de Resend (24 h). */
describe('file d\'envoi : délais entre essais', () => {
  it('double à chaque essai, plafonné à 2 heures', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9].map(outboxBackoffMs).map(ms => ms / 60_000)).toEqual([1, 2, 4, 8, 16, 32, 64, 120, 120])
  })

  it('tous les essais tiennent largement dans les 24 h de la clé d\'idempotence', () => {
    let total = 0
    for (let attempt = 1; attempt < OUTBOX_MAX_ATTEMPTS; attempt++) total += outboxBackoffMs(attempt)
    expect(total).toBeLessThan(6 * 3600_000)
  })
})
