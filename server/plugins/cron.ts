import cron from 'node-cron'
import { and, eq, gt, inArray, lt } from 'drizzle-orm'
import { db } from '../db'
import { eventAttendees, events } from '../db/schema'
import { emailService } from '../utils/email'
import { logger } from '../utils/logger'
import { expireStaleMentorshipRequests } from '../utils/mentorship'
import { reconcilePayments } from '../utils/paymentReconciliation'
import { formatEventDate, formatEventLocation } from '../utils/eventFormat'
import { getRedis, withLock } from '../utils/redis'

/**
 * Rappels 48 h avant chaque événement, pour tous les inscrits confirmés (membres et invités).
 * La fenêtre de 47 à 49 h tolère une exécution manquée ; le marqueur Redis empêche tout doublon.
 */
export async function sendEventReminders(now = new Date()): Promise<number> {
  const upcoming = await db
    .select({ id: events.id, title: events.title, eventDate: events.eventDate, type: events.type, city: events.city, registrationUrl: events.registrationUrl })
    .from(events)
    .where(and(gt(events.eventDate, new Date(now.getTime() + 47 * 3600_000)), lt(events.eventDate, new Date(now.getTime() + 49 * 3600_000))))

  let sent = 0
  for (const evt of upcoming) {
    const marked = await getRedis().set(`reminder-sent:${evt.id}`, '1', 'EX', 7 * 86_400, 'NX')
    if (!marked) continue

    const attendees = await db
      .select({ email: eventAttendees.email })
      .from(eventAttendees)
      .where(and(eq(eventAttendees.eventId, evt.id), inArray(eventAttendees.paymentStatus, ['paid', 'free'])))

    const emails = [...new Set(attendees.map(attendee => attendee.email.toLowerCase()))]
    for (const email of emails) {
      await emailService.sendEventReminder(email, evt.title, formatEventDate(evt.eventDate), formatEventLocation(evt), evt.id)
    }
    sent += emails.length
    logger.info('cron.event_reminder_sent', { eventId: evt.id, recipients: emails.length })
  }
  return sent
}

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
  schedule('event-reminders', '0 * * * *', () => sendEventReminders())
  schedule('mentorship-expiry', '15 * * * *', () => expireStaleMentorshipRequests())
  // Paiements : revérification auprès des prestataires (docs/qa/PAYMENT_RECONCILIATION.md).
  schedule('payment-reconciliation', '*/2 * * * *', () => reconcilePayments(), 5 * 60)
})
