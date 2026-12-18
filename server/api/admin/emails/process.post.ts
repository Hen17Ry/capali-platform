import { defineAdminHandler } from '~~/server/utils/auth'
import { processEmailOutbox, queueEventReminders } from '~~/server/utils/emailOutbox'
import { httpError } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { withLock } from '~~/server/utils/redis'

/** Lance tout de suite les tâches planifiées des emails (mêmes verrous que les tâches : jamais en double). */
export default defineAdminHandler(async (_event, admin) => {
  const queued = await withLock('cron:event-reminders', 15 * 60, () => queueEventReminders())
  const run = await withLock('cron:email-outbox', 4 * 60, () => processEmailOutbox())
  if (queued === null && run === null) throw httpError(409, 'Un envoi est déjà en cours. Réessayez dans un instant.', 'CONFLICT')
  logger.info('admin.email_outbox_run', { adminId: admin.id, queued, ...run })
  return { remindersQueued: queued ?? 0, ...(run ?? { sent: 0, retried: 0, failed: 0 }) }
})
