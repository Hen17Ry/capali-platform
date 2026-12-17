import { asc, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { paymentEvents } from '~~/server/db/schema'
import { defineAdminHandler } from '~~/server/utils/auth'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { attemptTargetLabel, getAttempt } from '~~/server/utils/paymentAttempts'

/** Détail d'une tentative de paiement et historique complet de ses vérifications. */
export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const attempt = await getAttempt(id)
  if (!attempt) throw httpError(404, 'Paiement introuvable.')
  const history = await db.select().from(paymentEvents)
    .where(eq(paymentEvents.attemptId, id))
    .orderBy(asc(paymentEvents.createdAt))
    .limit(500)
  return {
    attempt: { ...attempt, target: await attemptTargetLabel(attempt) },
    history: history.map(entry => ({
      id: entry.id,
      source: entry.source,
      type: entry.type,
      providerReference: entry.providerReference,
      detail: entry.detail,
      createdAt: entry.createdAt,
    })),
  }
})
