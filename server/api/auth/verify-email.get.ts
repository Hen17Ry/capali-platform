import { z } from 'zod'
import { sendRedirect } from 'h3'
import { confirmEmailWithToken } from '~~/server/utils/emailVerification'
import { validateQuery } from '~~/server/utils/http'

/**
 * Anciens liens (jeton dans l'URL, envoyés avant le passage au fragment) : toujours acceptés pendant leur durée
 * de validité (48 h). Le paramètre `token` est retiré des journaux d'accès par Caddy (deploy/Caddyfile).
 */
export default defineEventHandler(async (event) => {
  const { token } = validateQuery(event, z.object({ token: z.string().max(500) }))
  const result = await confirmEmailWithToken(token)
  if (result === 'invalid') return sendRedirect(event, '/auth/login?verification=invalid', 302)
  return sendRedirect(event, '/dashboard?verification=success', 302)
})
