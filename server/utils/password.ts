import bcrypt from 'bcryptjs'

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
