import { readPendingSignup } from '~~/server/utils/googleAuth'
import { httpError } from '~~/server/utils/http'

/** Inscription avec Google en cours : adresse et nom proposés par Google, pour préremplir le formulaire. */
export default defineEventHandler(async (event) => {
  const pending = await readPendingSignup(event)
  if (!pending) throw httpError(404, 'Aucune inscription avec Google en cours, ou elle a expiré. Recommencez depuis la page d\'inscription.', 'NOT_FOUND')
  return { data: { email: pending.email, name: pending.name } }
})
