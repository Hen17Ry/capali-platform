import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'
import { getConfig } from './config'
import { emailService, type AlertRecipient } from './email'
import { logger } from './logger'
import { createNotification } from './notifications'

/**
 * Destinataires des alertes (nouvel événement, nouvelle ressource) : membres actifs, à l'adresse confirmée,
 * qui n'ont pas désactivé les notifications par email.
 */
export async function alertRecipients(): Promise<AlertRecipient[]> {
  return db
    .select({ id: users.id, email: users.email })
    .from(users)
    .where(and(
      eq(users.notifEmail, true),
      eq(users.isAdmin, false),
      isNotNull(users.emailVerifiedAt),
      isNull(users.deletedAt),
      isNull(users.suspendedAt),
    ))
}

/** Membres qui reçoivent les notifications dans l'application (cloche) : préférence `notifInApp` respectée. */
async function inAppRecipients(): Promise<string[]> {
  const rows = await db.select({ id: users.id }).from(users)
    .where(and(eq(users.notifInApp, true), eq(users.isAdmin, false), isNull(users.deletedAt), isNull(users.suspendedAt)))
  return rows.map(row => row.id)
}

/**
 * Scénario 3.4 du cahier des charges : à la publication d'un événement, les membres sont prévenus « selon leurs
 * préférences » (email si `notifEmail`, cloche si `notifInApp`). Envoi en tâche de fond : la réponse à
 * l'administrateur n'attend pas des centaines d'emails.
 */
export function announceNewEvent(event: { id: string, title: string }): void {
  void alertRecipients()
    .then(recipients => emailService.sendNewEventAlert(recipients, event.title, `${getConfig().appUrl}/events/${event.id}`))
    .catch(error => logger.error('alerts.event_failed', { error, eventId: event.id }))
  void inAppRecipients()
    .then(ids => createNotification(ids, 'new_event', { link: `/events/${event.id}`, params: { title: event.title.slice(0, 120) } }))
    .catch(error => logger.error('alerts.event_in_app_failed', { error, eventId: event.id }))
}

export function announceNewResource(resource: { id: string, title: string }): void {
  void alertRecipients()
    .then(recipients => emailService.sendNewResourceAlert(recipients, resource.title, `${getConfig().appUrl}/resources/${resource.id}`))
    .catch(error => logger.error('alerts.resource_failed', { error, resourceId: resource.id }))
}
