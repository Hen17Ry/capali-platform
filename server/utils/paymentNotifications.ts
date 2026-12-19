import { eq } from 'drizzle-orm'
import { db } from '../db'
import { donations, eventAttendees, events } from '../db/schema'
import { enqueueAdminAlert, enqueueEmail, kickEmailOutbox } from './emailOutbox'
import { formatEventDate, formatEventLocation } from './eventFormat'
import { logger } from './logger'
import type { CompletedTarget } from './paymentAttempts'

/**
 * Emails envoyés une seule fois, quand un paiement passe à « réglé » (la transition elle-même est unique,
 * voir `markAttemptSucceeded`) : reçu au donateur ou billet au participant, et alerte à l'équipe.
 * Ils passent par la file d'envoi durable : une panne de Resend retarde l'email sans le perdre.
 */
export async function queuePaymentConfirmation(
  target: CompletedTarget,
  providerReference: string
): Promise<void> {
  if (target.kind === 'donation') {
    const [donation] = await db.select().from(donations).where(eq(donations.id, target.id)).limit(1)
    if (!donation) return
    const amount = `${donation.amount} €`
    const key = `payment-confirmation:donation:${donation.id}:${providerReference}`
    await enqueueEmail({
      template: 'donationConfirmation',
      to: donation.email,
      params: { amount, date: new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' }) },
      dedupeKey: key,
    })
    await enqueueAdminAlert(
      'Nouveau don reçu',
      `Un don de ${amount} (${donation.method}) a été effectué par ${donation.firstName} ${donation.lastName}.`,
      `${key}:admin`
    )
    kickEmailOutbox()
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
  const key = `payment-confirmation:ticket:${attendee.id}:${providerReference}`
  await enqueueEmail({
    template: 'eventRegistrationConfirmation',
    to: attendee.email,
    params: {
      eventName: evt.title,
      date: formatEventDate(evt.eventDate),
      place: formatEventLocation(evt),
      isPaid: true,
      amountEur: price,
      transactionId: providerReference,
    },
    dedupeKey: key,
  })
  await enqueueAdminAlert(
    'Nouvelle inscription payante',
    `${attendee.name} a réglé ${price} € pour « ${evt.title} ».`,
    `${key}:admin`
  )
  kickEmailOutbox()
}
