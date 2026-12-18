/* eslint-disable no-console */
/**
 * Journalisation structurée (une ligne JSON par événement) : lisible par `docker logs`, Loki, Datadog…
 *
 * Confidentialité (docs/qa/SECURITY_MATRIX.md, P3-4/P3-5) : quoi que l'appelant passe, rien de secret ne sort.
 * - champs dont le nom désigne un secret (mot de passe, jeton, cookie, session, clé, signature…) : masqués ;
 * - textes : jetons dans les URL (`token=…`), en-têtes `Bearer …`, adresses email masquées ;
 * - erreurs Drizzle : la requête est gardée, ses paramètres (emails, empreintes, jetons…) sont retirés ;
 * - erreurs : nom, code, message et pile (nettoyés), cause sur un niveau.
 */
type Level = 'debug' | 'info' | 'warn' | 'error'

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }
const REDACTED = '[REDACTED]'
const MAX_DEPTH = 4

/** Noms de champs dont la valeur n'est jamais journalisée. */
const SECRET_KEY = /password|passwd|passphrase|^pass$|secret|token|cookie|authori[sz]ation|^(session|session_?id|sid)$|api[-_]?key|private[-_]?key|signature|credential|^otp|hash$/i

function minLevel(): number {
  const configured = (process.env.NUXT_LOG_LEVEL || process.env.LOG_LEVEL || '').toLowerCase() as Level
  if (configured in LEVELS) return LEVELS[configured]
  return process.env.NODE_ENV === 'test' ? LEVELS.error : LEVELS.info
}

/** Retire les secrets d'un texte libre (message d'erreur, URL, pile). */
export function scrubText(text: string): string {
  return text
    // Erreur Drizzle « Failed query: … \nparams: … » : les paramètres sont des données personnelles.
    .replace(/(\n|^)params: [^\n]*/g, '$1params: [REDACTED]')
    // Jetons dans une URL ou un fragment (?token=, &token=, #token=, reset_token=…).
    .replace(/([?&#;]|\b)([\w-]*token|code|key|secret|signature)=([^&#\s"']+)/gi, (_match, sep: string, name: string) => `${sep}${name}=${REDACTED}`)
    .replace(/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, `$1 ${REDACTED}`)
    // Adresses email : seule la première lettre et le domaine restent (corrélation sans identification directe).
    .replace(/\b([\w.+-])[\w.+-]*@([\w-]+(?:\.[\w-]+)+)\b/g, '$1***@$2')
}

function serializeError(error: Error, depth: number): Record<string, unknown> {
  const extra = error as Error & { code?: unknown, cause?: unknown, statusCode?: unknown }
  const result: Record<string, unknown> = {
    name: error.name,
    message: scrubText(error.message),
    stack: error.stack ? scrubText(error.stack) : undefined,
  }
  if (typeof extra.code === 'string' || typeof extra.code === 'number') result.code = extra.code
  if (typeof extra.statusCode === 'number') result.statusCode = extra.statusCode
  if (extra.cause instanceof Error && depth < 1) {
    const cause = serializeError(extra.cause, depth + 1)
    delete cause.stack
    result.cause = cause
  }
  return result
}

/** Copie journalisable d'une valeur de contexte. */
export function sanitize(value: unknown, depth = 0, key = ''): unknown {
  if (key && SECRET_KEY.test(key) && value !== null && value !== undefined && typeof value !== 'boolean') return REDACTED
  if (value instanceof Error) return serializeError(value, 0)
  if (typeof value === 'string') return scrubText(value)
  if (value === null || typeof value !== 'object') return value
  if (value instanceof Date) return value.toISOString()
  if (depth >= MAX_DEPTH) return '[…]'
  if (Array.isArray(value)) return value.slice(0, 50).map(item => sanitize(item, depth + 1))
  const output: Record<string, unknown> = {}
  for (const [entryKey, entryValue] of Object.entries(value as Record<string, unknown>)) {
    output[entryKey] = sanitize(entryValue, depth + 1, entryKey)
  }
  return output
}

function write(level: Level, message: string, context?: Record<string, unknown>) {
  if (LEVELS[level] < minLevel()) return
  const entry: Record<string, unknown> = { level, time: new Date().toISOString(), msg: message }
  if (context) {
    for (const [key, value] of Object.entries(context)) entry[key] = sanitize(value, 0, key)
  }
  const line = JSON.stringify(entry)
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

export const logger = {
  debug: (message: string, context?: Record<string, unknown>) => write('debug', message, context),
  info: (message: string, context?: Record<string, unknown>) => write('info', message, context),
  warn: (message: string, context?: Record<string, unknown>) => write('warn', message, context),
  error: (message: string, context?: Record<string, unknown>) => write('error', message, context),
}
