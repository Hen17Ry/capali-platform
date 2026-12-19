import { z } from 'zod'
import { and, eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { oauthAccounts } from '~~/server/db/schema'
import { getAuthUser } from '~~/server/utils/auth'
import { GoogleAuthError, isGoogleAuthEnabled, startGoogleFlow } from '~~/server/utils/googleAuth'
import { httpError, validateBody } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const bodySchema = z.object({
  mode: z.enum(['login', 'link']).default('login'),
  next: z.string().max(300).optional(),
  remember: z.boolean().optional(),
})

/**
 * Début de la connexion (ou de l'association) avec Google. Requête POST protégée par le jeton CSRF : un site tiers ne
 * peut pas lancer un parcours au nom du membre. Renvoie l'adresse de la page de consentement Google.
 */
export default defineEventHandler(async (event) => {
  if (!isGoogleAuthEnabled()) throw httpError(404, 'La connexion avec Google n\'est pas disponible.', 'NOT_FOUND')
  await checkRateLimit(event, 'google-start', { windowSeconds: 600, maxRequests: 20 })
  const { mode, next, remember } = await validateBody(event, bodySchema)

  let userId: string | undefined
  let sessionId: string | undefined
  if (mode === 'link') {
    const user = await getAuthUser(event)
    if (!user) throw httpError(401, 'Connectez-vous pour associer un compte Google.', 'UNAUTHORIZED')
    const [linked] = await db.select({ id: oauthAccounts.id }).from(oauthAccounts)
      .where(and(eq(oauthAccounts.userId, user.id), eq(oauthAccounts.provider, 'google'))).limit(1)
    if (linked) throw httpError(409, 'Un compte Google est déjà associé à votre compte.', 'CONFLICT')
    userId = user.id
    sessionId = user.sessionId
  }

  try {
    return { data: { url: await startGoogleFlow(event, { mode, next, remember, userId, sessionId }) } }
  }
  catch (error) {
    if (error instanceof GoogleAuthError) {
      logger.warn('auth.google_start_failed', { reason: error.reason })
      throw httpError(503, 'Google ne répond pas pour le moment. Réessayez dans quelques instants.', 'SERVICE_UNAVAILABLE')
    }
    throw error
  }
})
