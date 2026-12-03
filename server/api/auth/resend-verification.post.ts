import { requireUser } from '~~/server/utils/auth'
import { sendEmailVerification } from '~~/server/utils/emailVerification'
import { httpError } from '~~/server/utils/http'
import { checkKeyRateLimit } from '~~/server/utils/rateLimit'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  if (user.emailVerifiedAt) throw httpError(400, 'Votre adresse email est déjà confirmée.')
  await checkKeyRateLimit('resend-verification', user.id, { windowSeconds: 3600, maxRequests: 3 })
  await sendEmailVerification(user)
  return { success: true, message: 'Un nouveau lien de confirmation vient de vous être envoyé.' }
})
