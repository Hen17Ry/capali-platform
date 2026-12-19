import { clearPendingSignup, readPendingSignup, safeNextPath } from '~~/server/utils/googleAuth'
import { httpError, isUniqueViolation, validateBody } from '~~/server/utils/http'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { afterMemberCreated, createMemberAccount, registrationProfileSchema } from '~~/server/utils/registration'
import { openUserSession } from '~~/server/utils/session'

/**
 * Fin de l'inscription avec Google : statut obligatoire, consentement explicite et, pour un mentor, formulaire étendu
 * (cahier des charges §4.1). L'adresse, confirmée par Google (`email_verified`), est considérée comme vérifiée ; aucun
 * mot de passe n'est créé (le membre pourra en définir un par « mot de passe oublié »).
 */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'google-complete', { windowSeconds: 600, maxRequests: 10 })
  const pending = await readPendingSignup(event)
  if (!pending) throw httpError(410, 'Votre inscription avec Google a expiré. Recommencez depuis la page d\'inscription.', 'BAD_REQUEST')
  const data = await validateBody(event, registrationProfileSchema)

  let member
  try {
    member = await createMemberAccount({ ...data, email: pending.email }, {
      passwordHash: null,
      emailVerifiedAt: new Date(),
      google: { sub: pending.sub, email: pending.email },
    })
  }
  catch (error) {
    if (isUniqueViolation(error)) {
      await clearPendingSignup(event)
      throw httpError(409, 'Un compte CAP ALI existe déjà avec cette adresse ou ce compte Google. Connectez-vous, puis associez Google depuis votre profil.', 'CONFLICT')
    }
    throw error
  }
  await clearPendingSignup(event)
  afterMemberCreated(member)
  await openUserSession(event, {
    userId: member.id,
    email: member.email,
    name: member.name,
    status: member.status,
    isAdmin: member.isAdmin,
    avatarUrl: member.avatarUrl,
  }, { remember: pending.remember })

  return {
    data: {
      user: { ...member, emailVerified: true },
      // Candidat mentor : le profil (pièce maîtresse de la candidature) avant tout le reste.
      next: member.status === 'mentor' ? '/dashboard/profile' : safeNextPath(pending.next),
    },
  }
})
