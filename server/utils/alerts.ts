import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'
import { getConfig } from './config'
import { emailService, type AlertRecipient } from './email'
import { logger } from './logger'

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

/** Envoi en tâche de fond : la réponse à l'administrateur n'attend pas des centaines d'emails. */
export function announceNewEvent(event: { id: string, title: string }): void {
  void alertRecipients()
    .then(recipients => emailService.sendNewEventAlert(recipients, event.title, `${getConfig().appUrl}/events/${event.id}`))
    .catch(error => logger.error('alerts.event_failed', { error, eventId: event.id }))
}

export function announceNewResource(resource: { id: string, title: string }): void {
  void alertRecipients()
    .then(recipients => emailService.sendNewResourceAlert(recipients, resource.title, `${getConfig().appUrl}/resources/${resource.id}`))
    .catch(error => logger.error('alerts.resource_failed', { error, resourceId: resource.id }))
}
