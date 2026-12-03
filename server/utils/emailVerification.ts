import { getConfig } from './config'
import { emailService } from './email'
import { signToken, verifySignedToken } from './tokens'

const PURPOSE = 'verify-email'
const TTL_SECONDS = 48 * 60 * 60

/** Le jeton lie l'utilisateur à l'adresse : il devient invalide si l'adresse change entre-temps. */
export function emailVerificationLink(userId: string, email: string): string {
  const token = signToken(PURPOSE, `${userId}:${email}`, TTL_SECONDS)
  return `${getConfig().appUrl}/api/auth/verify-email?token=${encodeURIComponent(token)}`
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
