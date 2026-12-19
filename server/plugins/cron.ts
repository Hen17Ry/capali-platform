import cron from 'node-cron'
import { processEmailOutbox, purgeEmailOutbox, queueEventReminders } from '../utils/emailOutbox'
import { purgeAuditLogs } from '../utils/audit'
import { logger } from '../utils/logger'
import { purgeNotifications } from '../utils/notifications'
import { expireStaleMentorshipRequests } from '../utils/mentorship'
import { reconcilePayments } from '../utils/paymentReconciliation'
import { withLock } from '../utils/redis'

function schedule(name: string, expression: string, task: () => Promise<unknown>, lockSeconds = 15 * 60) {
  cron.schedule(expression, async () => {
    try {
      // Plusieurs instances de l'application : une seule exécute la tâche.
      await withLock(`cron:${name}`, lockSeconds, task)
    }
    catch (error) {
      logger.error('cron.task_failed', { error, task: name })
    }
  }, { timezone: 'Europe/Paris' })
}

export default defineNitroPlugin(() => {
  if (import.meta.prerender || process.env.NODE_ENV === 'test' || process.env.NUXT_DISABLE_CRON === 'true') return
  // Emails : rappels mis en file chaque heure, file d'envoi traitée chaque minute (nouveaux essais compris).
  schedule('event-reminders', '0 * * * *', () => queueEventReminders())
  schedule('email-outbox', '* * * * *', () => processEmailOutbox(), 4 * 60)
  schedule('email-outbox-purge', '30 3 * * *', () => purgeEmailOutbox())
  schedule('mentorship-expiry', '15 * * * *', () => expireStaleMentorshipRequests())
  // Paiements : revérification auprès des prestataires (docs/qa/PAYMENT_RECONCILIATION.md).
  schedule('payment-reconciliation', '*/2 * * * *', () => reconcilePayments(), 5 * 60)
  // Durées de conservation : notifications 180 jours, journal d'audit 365 jours.
  schedule('retention-purge', '45 3 * * *', () => Promise.all([purgeNotifications(), purgeAuditLogs()]))
})
