/**
 * Message lisible d'une erreur d'appel à l'API ($fetch, useFetch). Le serveur renvoie toujours un message en
 * français dans `data.message` (voir server/utils/http.ts) et un code stable dans `data.code`.
 */
export function apiErrorMessage(error: unknown, fallback = 'Une erreur est survenue. Réessayez dans quelques instants.'): string {
  const data = (error as { data?: { message?: unknown } } | null)?.data
  return typeof data?.message === 'string' && data.message ? data.message : fallback
}

/** Code d'erreur stable renvoyé par l'API (`EMAIL_NOT_VERIFIED`, `RATE_LIMITED`…), s'il y en a un. */
export function apiErrorCode(error: unknown): string | undefined {
  const code = (error as { data?: { data?: { code?: unknown } } } | null)?.data?.data?.code
  return typeof code === 'string' ? code : undefined
}
