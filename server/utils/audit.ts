import { lt } from 'drizzle-orm'
import { db } from '../db'
import { auditLogs } from '../db/schema'
import { logger } from './logger'

/** Durée de conservation du journal d'audit (jours). */
export const AUDIT_RETENTION_DAYS = 365

export interface AuditEntry {
  actorId: string | null
  /** Libellé stable `domaine.action` (ex. `forum.thread_pinned`, `admin.user_suspended`). */
  action: string
  targetType?: string
  targetId?: string
  /** Identifiants et libellés uniquement : jamais de mot de passe, de jeton, d'adresse email ni de contenu privé. */
  metadata?: Record<string, unknown>
}

type Executor = Pick<typeof db, 'insert'>

/**
 * Inscrit une action sensible au journal d'audit. Un échec d'écriture est consigné dans les journaux techniques
 * mais n'annule pas l'action (sauf si `executor` est une transaction : l'écriture en fait alors partie).
 */
export async function recordAudit(entry: AuditEntry, executor: Executor = db): Promise<void> {
  try {
    await executor.insert(auditLogs).values({
      actorId: entry.actorId,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      metadata: entry.metadata ?? null,
    })
  }
  catch (error) {
    if (executor !== db) throw error
    logger.error('audit.write_failed', { error, action: entry.action })
  }
}

/** Purge des entrées plus anciennes que la durée de conservation (tâche quotidienne). */
export async function purgeAuditLogs(now = new Date()): Promise<number> {
  const limit = new Date(now.getTime() - AUDIT_RETENTION_DAYS * 86_400_000)
  const deleted = await db.delete(auditLogs).where(lt(auditLogs.createdAt, limit)).returning({ id: auditLogs.id })
  return deleted.length
}
