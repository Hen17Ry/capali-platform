import { z } from 'zod'
import { and, eq, isNull } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { getConfig } from '~~/server/utils/config'
import { emailService } from '~~/server/utils/email'
import { logger } from '~~/server/utils/logger'
import { emailSchema, validateBody } from '~~/server/utils/http'
import { checkKeyRateLimit, checkRateLimit } from '~~/server/utils/rateLimit'
import { generateToken, hashToken } from '~~/server/utils/tokens'

const RESET_TTL_MS = 60 * 60 * 1000 // 1 heure
const GENERIC_RESPONSE = {
  success: true,
  message: 'Si un compte correspond à cette adresse, un email de réinitialisation vient d\'être envoyé.',
}

export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'forgot-password', { windowSeconds: 3600, maxRequests: 10 })
  const { email } = await validateBody(event, z.object({ email: emailSchema }))
  // Pas plus de 3 emails par heure vers une même adresse (protection contre le harcèlement par email).
  await checkKeyRateLimit('forgot-password-email', email, { windowSeconds: 3600, maxRequests: 3 })

  const [user] = await db
    .select({ id: users.id, email: users.email, name: users.name, suspendedAt: users.suspendedAt })
    .from(users)
    .where(and(eq(users.email, email), isNull(users.deletedAt)))
    .limit(1)

  // Même réponse que le compte existe ou non : impossible de savoir qui est inscrit.
  if (!user || user.suspendedAt) return GENERIC_RESPONSE

  const token = generateToken()
  await db.update(users)
    .set({ resetPasswordToken: hashToken(token), resetPasswordExpires: new Date(Date.now() + RESET_TTL_MS) })
    .where(eq(users.id, user.id))

  // Lien construit à partir de l'URL configurée, jamais de l'en-tête Host (empoisonnement du lien).
  // Jeton dans le fragment (#) : le navigateur ne l'envoie pas au serveur (absent des journaux d'accès et du Referer).
  const link = `${getConfig().appUrl}/auth/reset-password#token=${encodeURIComponent(token)}`
  // Non attendu : le temps de réponse ne doit pas révéler l'existence du compte.
  void emailService.sendPasswordReset(user.email, user.name, link)
  // Événement de sécurité (le jeton n'est jamais journalisé).
  logger.info('auth.password_reset_requested', { userId: user.id })

  return GENERIC_RESPONSE
})
