/**
 * Règles de choix d'un mot de passe (NIST SP 800-63B §3.1.1.2, OWASP ASVS 5 V6.2), sans dépendance à Nuxt :
 * utilisées par l'API (inscription, réinitialisation) et par les outils d'exploitation (premier administrateur,
 * rotation).
 *
 * - Longueur plutôt que complexité : 12 caractères minimum, phrases de passe et espaces acceptés, aucune règle
 *   « une majuscule, un chiffre… ».
 * - bcrypt n'utilise que les 72 premiers octets : au-delà, la fin serait ignorée sans le dire. On refuse donc
 *   explicitement ce qui dépasse 72 octets UTF-8 (72 caractères sans accent, moins avec des accents ou emojis).
 * - Mots liés au contexte refusés : le nom du service (les mots de passe par défaut publiés en faisaient partie)
 *   et la partie locale de l'adresse email.
 * - Mots de passe connus des fuites : contrôle séparé (`pwnedPasswords.ts`), il demande un appel réseau.
 *
 * Seuls les nouveaux mots de passe sont contrôlés : les comptes existants se connectent comme avant.
 */
export const PASSWORD_MIN_LENGTH = 12
export const PASSWORD_MAX_BYTES = 72

const SERVICE_WORDS = ['capali']

/** Minuscules, formes Unicode compatibles réunies, séparateurs retirés : « Cap-Ali », « C A P A L I »… */
function compact(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s._\-'’]+/g, '')
}

export function passwordByteLength(password: string): number {
  return Buffer.byteLength(password.normalize('NFC'), 'utf8')
}

export interface PasswordContext {
  email?: string | null
}

/** Problèmes du mot de passe proposé (tableau vide s'il est acceptable). */
export function passwordProblems(password: string, context: PasswordContext = {}): string[] {
  const problems: string[] = []
  const length = [...password].length
  if (length < PASSWORD_MIN_LENGTH) {
    problems.push(
      `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères (une phrase de plusieurs mots convient très bien).`
    )
  }
  if (passwordByteLength(password) > PASSWORD_MAX_BYTES) {
    problems.push(
      `Le mot de passe est trop long : ${PASSWORD_MAX_BYTES} octets au plus (environ ${PASSWORD_MAX_BYTES} caractères sans accent).`
    )
  }
  if (length >= PASSWORD_MIN_LENGTH && new Set([...password]).size <= 2) {
    problems.push('Le mot de passe ne doit pas répéter un ou deux caractères.')
  }

  const candidate = compact(password)
  if (SERVICE_WORDS.some((word) => candidate.includes(word))) {
    problems.push('Le mot de passe ne doit pas contenir le nom du site.')
  }
  const local = context.email ? compact(context.email.split('@')[0] ?? '') : ''
  if (local.length >= 4 && candidate.includes(local)) {
    problems.push('Le mot de passe ne doit pas contenir votre adresse email.')
  }
  return problems
}
