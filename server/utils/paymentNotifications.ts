import { eq } from 'drizzle-orm'
import { db } from '../db'
import { donations, eventAttendees, events } from '../db/schema'
import { emailService } from './email'
import { formatEventDate, formatEventLocation } from './eventFormat'
import { logger } from './logger'
import type { CompletedTarget } from './paymentAttempts'

/**
 * Emails envoyés une seule fois, quand un paiement passe à « réglé » (la transition elle-même est unique,
 * voir `markAttemptSucceeded`) : reçu au donateur ou billet au participant, et alerte à l'équipe.
 */
export async function queuePaymentConfirmation(
  target: CompletedTarget,
  providerReference: string
): Promise<void> {
  if (target.kind === 'donation') {
    const [donation] = await db.select().from(donations).where(eq(donations.id, target.id)).limit(1)
    if (!donation) return
    const amount = `${donation.amount} €`
    await emailService.sendDonationConfirmation(
      donation.email,
      amount,
      new Date().toLocaleDateString('fr-FR')
    )
    await emailService.sendAdminAlert(
      'Nouveau don reçu',
      `Un don de ${amount} (${donation.method}) a été effectué par ${donation.firstName} ${donation.lastName}.`
    )
    return
  }

  const [row] = await db
    .select({ attendee: eventAttendees, event: events })
    .from(eventAttendees)
    .innerJoin(events, eq(events.id, eventAttendees.eventId))
    .where(eq(eventAttendees.id, target.id))
    .limit(1)
  if (!row) {
    logger.warn('payment.notification_target_missing', { attendeeId: target.id })
    return
  }
  const { attendee, event: evt } = row
  const price = attendee.amountDueEur ?? evt.priceEur ?? 0
  await emailService.sendEventRegistrationConfirmation(
    attendee.email,
    evt.title,
    formatEventDate(evt.eventDate),
    formatEventLocation(evt),
    true,
    price,
    providerReference
  )
  await emailService.sendAdminAlert(
    'Nouvelle inscription payante',
    `${attendee.name} a réglé ${price} € pour « ${evt.title} ».`
  )
}
