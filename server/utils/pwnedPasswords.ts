import { createHash } from 'node:crypto'
import { getConfig } from './config'
import { logger } from './logger'

/**
 * Mots de passe déjà publiés dans des fuites (Have I Been Pwned, « Pwned Passwords », API par plage).
 *
 * Confidentialité (k-anonymat) : seuls les 5 premiers caractères de l'empreinte SHA-1 quittent le serveur ;
 * le service renvoie toutes les empreintes commençant par ce préfixe, et la comparaison se fait ici.
 * L'en-tête `Add-Padding` ajoute des réponses factices pour que la taille de la réponse ne trahisse rien.
 * Aucune clé d'API n'est nécessaire.
 *
 * Indisponibilité (délai dépassé, erreur réseau, réponse inattendue) : le contrôle est ignoré et l'incident
 * journalisé (`password.breach_check_unavailable`) ; l'inscription et la réinitialisation ne doivent pas dépendre
 * d'un service tiers. Les autres règles (longueur, nom du site…) restent appliquées.
 *
 * `NUXT_PWNED_PASSWORDS_API=off` désactive le contrôle (réseau sans accès sortant).
 */
const TIMEOUT_MS = 3000

export type BreachCheckResult = 'pwned' | 'clean' | 'unavailable'

export async function checkPwnedPassword(password: string): Promise<BreachCheckResult> {
  const base = getConfig().security.pwnedPasswordsApi
  if (!base) return 'unavailable'

  const digest = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase()
  const prefix = digest.slice(0, 5)
  const suffix = digest.slice(5)
  try {
    const response = await fetch(`${base}/range/${prefix}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'CAP-ALI-password-check' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const body = await response.text()
    for (const line of body.split('\n')) {
      const [hashSuffix, count] = line.trim().split(':')
      // Les lignes de remplissage ont un compteur à 0.
      if (hashSuffix === suffix && Number(count) > 0) return 'pwned'
    }
    return 'clean'
  } catch (error) {
    logger.warn('password.breach_check_unavailable', {
      error: error instanceof Error ? error.message : String(error),
    })
    return 'unavailable'
  }
}
