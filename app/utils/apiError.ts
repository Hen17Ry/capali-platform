import SERVER_MESSAGES_EN from '~~/i18n/server-messages.en.json'

/**
 * Messages d'erreur de l'API. Le serveur répond en français dans `data.message` (server/utils/http.ts) avec un code
 * stable dans `data.code`. En anglais, le message est traduit par la table i18n/server-messages.en.json (générée à
 * partir des messages du serveur et vérifiée par tests/unit/i18n.test.ts) ; un message absent de la table reste en
 * français plutôt que d'afficher une clé.
 */
const DICTIONARY = SERVER_MESSAGES_EN as Record<string, string>

function currentLocale(): string {
  const locale = tryUseNuxtApp()?.$i18n?.locale
  return typeof locale === 'object' && locale && 'value' in locale ? String(locale.value) : 'fr'
}

/** Traduit un message du serveur dans la langue de l'interface (préfixe « Champ : » des erreurs de validation compris). */
export function translateApiMessage(message: string): string {
  if (currentLocale() !== 'en') return message
  if (DICTIONARY[message]) return DICTIONARY[message]
  // Erreurs de validation : « libellé du champ : message ».
  const separator = message.indexOf(' : ')
  if (separator > 0) {
    const field = message.slice(0, separator)
    const rest = message.slice(separator + 3)
    if (DICTIONARY[rest]) return `${DICTIONARY[field] ?? field}: ${DICTIONARY[rest]}`
  }
  return message
}

export function apiErrorMessage(error: unknown, fallback?: string): string {
  const data = (error as { data?: { message?: unknown } } | null)?.data
  if (typeof data?.message === 'string' && data.message) return translateApiMessage(data.message)
  if (fallback) return fallback
  return currentLocale() === 'en' ? 'Something went wrong. Please try again in a moment.' : 'Une erreur est survenue. Réessayez dans quelques instants.'
}

/** Code d'erreur stable renvoyé par l'API (`EMAIL_NOT_VERIFIED`, `RATE_LIMITED`…), s'il y en a un. */
export function apiErrorCode(error: unknown): string | undefined {
  const code = (error as { data?: { data?: { code?: unknown } } } | null)?.data?.data?.code
  return typeof code === 'string' ? code : undefined
}
