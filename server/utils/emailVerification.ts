import { and, eq, isNull } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'
import { getConfig } from './config'
import { emailService } from './email'
import { logger } from './logger'
import { signToken, verifySignedToken } from './tokens'

const PURPOSE = 'verify-email'
const TTL_SECONDS = 48 * 60 * 60

/** Le jeton lie l'utilisateur à l'adresse : il devient invalide si l'adresse change entre-temps. */
export function emailVerificationLink(userId: string, email: string): string {
  const token = signToken(PURPOSE, `${userId}:${email}`, TTL_SECONDS)
  // Fragment (#token=…) : jamais envoyé au serveur, donc absent des journaux d'accès et de l'en-tête Referer.
  return `${getConfig().appUrl}/auth/verify-email#token=${encodeURIComponent(token)}`
}

/**
 * Confirme l'adresse portée par le jeton. `already` : adresse déjà confirmée (lien rouvert). L'email de bienvenue
 * part une seule fois, grâce à la condition `email_verified_at IS NULL`.
 */
export async function confirmEmailWithToken(token: string): Promise<'verified' | 'already' | 'invalid'> {
  const payload = readEmailVerificationToken(token)
  if (!payload) return 'invalid'
  const [user] = await db.update(users)
    .set({ emailVerifiedAt: new Date() })
    .where(and(
      eq(users.id, payload.userId),
      eq(users.email, payload.email),
      isNull(users.emailVerifiedAt),
      isNull(users.deletedAt),
    ))
    .returning({ id: users.id, email: users.email, name: users.name })
  if (user) {
    logger.info('auth.email_verified', { userId: user.id })
    void emailService.sendWelcomeEmail(user.email, user.name)
    return 'verified'
  }
  const [existing] = await db.select({ verifiedAt: users.emailVerifiedAt }).from(users)
    .where(and(eq(users.id, payload.userId), eq(users.email, payload.email), isNull(users.deletedAt)))
    .limit(1)
  return existing?.verifiedAt ? 'already' : 'invalid'
}

export function readEmailVerificationToken(token: string): { userId: string, email: string } | null {
  const payload = verifySignedToken(PURPOSE, token)
  if (!payload) return null
  const separator = payload.indexOf(':')
  if (separator < 1) return null
  return { userId: payload.slice(0, separator), email: payload.slice(separator + 1) }
}

export function sendEmailVerification(user: { id: string, email: string, name: string }) {
  return emailService.sendEmailVerification(user.email, user.name, emailVerificationLink(user.id, user.email))
}
