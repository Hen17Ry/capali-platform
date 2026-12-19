import SERVER_MESSAGES_EN from '~~/i18n/server-messages.en.json'

/**
 * Messages d'erreur de l'API. Le serveur répond en français dans `data.message` (server/utils/http.ts) avec un code
 * stable dans `data.code`. En anglais, le message est traduit par la table i18n/server-messages.en.json (générée à
 * partir des messages du serveur et vérifiée par tests/unit/i18n.test.ts) ; un message absent de la table reste en
 * français plutôt que d'afficher une clé.
 */
const DICTIONARY = SERVER_MESSAGES_EN as Record<string, string>

/** Messages de validation génériques qui contiennent une valeur (server/utils/http.ts, genericMessage). */
const PATTERNS: Array<[RegExp, string]> = [
  [/^au moins (\d+) caractère\(s\)\.$/, 'at least $1 character(s).'],
  [/^au plus (\d+) caractère\(s\)\.$/, 'at most $1 character(s).'],
  [/^au moins (\d+) élément\(s\)\.$/, 'at least $1 item(s).'],
  [/^au plus (\d+) élément\(s\)\.$/, 'at most $1 item(s).'],
  [/^valeur minimale : (.+)\.$/, 'minimum value: $1.'],
  [/^valeur maximale : (.+)\.$/, 'maximum value: $1.'],
]

function translateFragment(message: string): string | undefined {
  if (DICTIONARY[message]) return DICTIONARY[message]
  for (const [pattern, replacement] of PATTERNS) if (pattern.test(message)) return message.replace(pattern, replacement)
  return undefined
}

function currentLocale(): string {
  const locale = tryUseNuxtApp()?.$i18n?.locale
  return typeof locale === 'object' && locale && 'value' in locale ? String(locale.value) : 'fr'
}

/** Traduit un message du serveur dans la langue de l'interface (préfixe « Champ : » des erreurs de validation compris). */
export function translateApiMessage(message: string): string {
  if (currentLocale() !== 'en') return message
  const whole = DICTIONARY[message]
  if (whole) return whole
  // Erreurs de validation : « libellé du champ : message ».
  const separator = message.indexOf(' : ')
  if (separator > 0) {
    const field = message.slice(0, separator)
    const rest = translateFragment(message.slice(separator + 3))
    if (rest) return `${DICTIONARY[field] ?? field}: ${rest}`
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

/** Champ mis en cause par une erreur de validation (`password`, `email`…), s'il est indiqué par l'API. */
export function apiErrorField(error: unknown): string | undefined {
  const field = (error as { data?: { data?: { field?: unknown } } } | null)?.data?.data?.field
  return typeof field === 'string' ? field : undefined
}

/** Erreurs de validation détaillées par champ (`issues` de server/utils/http.ts), messages traduits. */
export function apiErrorIssues(error: unknown): Array<{ path: string, message: string }> {
  const issues = (error as { data?: { data?: { issues?: unknown } } } | null)?.data?.data?.issues
  if (!Array.isArray(issues)) return []
  return issues
    .filter((issue): issue is { path: string, message: string } => typeof issue?.path === 'string' && typeof issue?.message === 'string')
    .map(issue => ({ path: issue.path, message: translateApiMessage(issue.message) }))
}
