import { emailSchema, isUniqueViolation, passwordSchema, validateBody } from '~~/server/utils/http'
import { assertAcceptableNewPassword, hashUserPassword } from '~~/server/utils/password'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { afterMemberCreated, createMemberAccount, notifyExistingAccount, registrationProfileSchema } from '~~/server/utils/registration'

const registerSchema = registrationProfileSchema.extend({
  email: emailSchema,
  password: passwordSchema,
})

/**
 * Inscription par email et mot de passe (cahier des charges §4.1).
 *
 * Décision PD-02 (option B, limitation de l'énumération des comptes) : la réponse est identique que l'adresse soit
 * nouvelle ou déjà inscrite. Nouvelle adresse : le compte est créé et un lien de confirmation est envoyé. Adresse
 * connue : le titulaire reçoit un email d'information, son compte n'est pas modifié. Aucune session n'est ouverte ici :
 * le membre se connecte ensuite (accès limité tant que l'adresse n'est pas confirmée).
 */
export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'register', { windowSeconds: 600, maxRequests: 5 })
  const data = await validateBody(event, registerSchema)
  await assertAcceptableNewPassword(data.password, { field: 'password', email: data.email })
  // Hachage dans tous les cas : le temps de réponse ne dépend pas de l'existence du compte.
  const passwordHash = await hashUserPassword(data.password)

  try {
    afterMemberCreated(await createMemberAccount(data, { passwordHash }))
  }
  catch (error) {
    if (!isUniqueViolation(error)) throw error
    void notifyExistingAccount(data.email)
  }

  return {
    success: true,
    data: { email: data.email, verificationRequired: true },
    message: 'Inscription enregistrée. Ouvrez le lien que nous venons d\'envoyer à votre adresse email pour confirmer votre compte.',
  }
})
