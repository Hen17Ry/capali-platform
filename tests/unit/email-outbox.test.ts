import { describe, expect, it } from 'vitest'
import { enqueueEmail, OUTBOX_MAX_ATTEMPTS, outboxBackoffMs } from '~~/server/utils/emailOutbox'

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

describe('file d\'envoi : mise en file', () => {
  it('un email mis en file est dû tout de suite pour un traitement lancé dans la même milliseconde', async () => {
    // Régression (CI) : l'échéance venait du now() de PostgreSQL (microsecondes), postérieur à l'heure de l'application
    // (millisecondes) utilisée par la réservation : un envoi immédiat pouvait être reporté à la tâche suivante.
    let values: Record<string, unknown> = {}
    const executor = {
      insert: () => ({
        values: (row: Record<string, unknown>) => {
          values = row
          return { onConflictDoNothing: () => ({ returning: async () => [{ id: 'id' }] }) }
        },
      }),
    } as unknown as Parameters<typeof enqueueEmail>[1]

    expect(await enqueueEmail({ template: 'adminAlert', to: 'equipe@example.org', params: { title: 'T', message: 'M' } }, executor)).toBe(true)
    const claimAt = new Date()
    expect(values.nextAttemptAt).toBeInstanceOf(Date)
    expect((values.nextAttemptAt as Date).getTime()).toBeLessThanOrEqual(claimAt.getTime())
  })
})
