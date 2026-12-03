/* eslint-disable no-console */
/**
 * Journalisation structurée (une ligne JSON par événement) : lisible par `docker logs`, Loki, Datadog…
 * Les objets `Error` sont réduits à leur nom, message et pile ; aucun secret ne doit être passé en contexte.
 */
type Level = 'debug' | 'info' | 'warn' | 'error'

const LEVELS: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 }

function minLevel(): number {
  const configured = (process.env.NUXT_LOG_LEVEL || process.env.LOG_LEVEL || '').toLowerCase() as Level
  if (configured in LEVELS) return LEVELS[configured]
  return process.env.NODE_ENV === 'test' ? LEVELS.error : LEVELS.info
}

function serialize(value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack }
  }
  return value
}

function write(level: Level, message: string, context?: Record<string, unknown>) {
  if (LEVELS[level] < minLevel()) return
  const entry: Record<string, unknown> = { level, time: new Date().toISOString(), msg: message }
  if (context) {
    for (const [key, value] of Object.entries(context)) entry[key] = serialize(value)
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
