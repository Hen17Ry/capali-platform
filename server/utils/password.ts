import bcrypt from 'bcryptjs'
import { httpError } from './http'
import { passwordProblems } from './passwordPolicy'
import { checkPwnedPassword } from './pwnedPasswords'

/** Coût bcrypt exigé par le cahier des charges (§8.1). */
export const BCRYPT_ROUNDS = 12

export async function hashUserPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS)
}

export async function verifyUserPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash)
}

/** Vrai si le hash a été produit avec un coût inférieur à la norme actuelle (à recalculer à la connexion). */
export function needsRehash(hash: string): boolean {
  try {
    return bcrypt.getRounds(hash) < BCRYPT_ROUNDS
  }
  catch {
    return false
  }
}

/**
 * Hash factice calculé une fois : comparer le mot de passe même quand le compte n'existe pas
 * rend le temps de réponse identique et empêche de deviner quels emails sont inscrits.
 */
let dummyHash: Promise<string> | null = null
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummyHash ??= bcrypt.hash('capali-timing-equalizer', BCRYPT_ROUNDS)
  await bcrypt.compare(password, await dummyHash)
  return false
}

/**
 * Contrôles d'un nouveau mot de passe qui demandent le contexte (adresse du compte) ou un appel réseau
 * (fuites publiques). Les règles locales sont déjà appliquées par `passwordSchema`.
 */
export async function assertAcceptableNewPassword(password: string, options: { field: string, email?: string | null }): Promise<void> {
  const reject = (message: string) =>
    httpError(400, message, 'VALIDATION_ERROR', { issues: [{ path: options.field, message }] })
  const [problem] = passwordProblems(password, { email: options.email })
  if (problem) throw reject(problem)
  if (await checkPwnedPassword(password) === 'pwned') {
    throw reject('Ce mot de passe figure dans des fuites de données publiques : choisissez-en un autre.')
  }
}
