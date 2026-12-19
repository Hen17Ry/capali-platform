import { z } from 'zod'
import { httpError, validateBody } from '~~/server/utils/http'
import { confirmEmailWithToken } from '~~/server/utils/emailVerification'
import { checkRateLimit } from '~~/server/utils/rateLimit'

/** Confirmation d'adresse depuis la page /auth/verify-email (jeton lu dans le fragment de l'URL). */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'verify-email', { windowSeconds: 600, maxRequests: 20 })
  const { token } = await validateBody(event, z.object({ token: z.string().min(1).max(500) }))
  const result = await confirmEmailWithToken(token)
  if (result === 'invalid') throw httpError(400, 'Ce lien de confirmation est invalide ou expiré. Demandez-en un nouveau depuis votre espace.', 'VALIDATION_ERROR')
  return { success: true, status: result }
})
