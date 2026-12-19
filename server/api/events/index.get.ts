import { desc } from 'drizzle-orm'
import { db } from '~~/server/db'
import { events } from '~~/server/db/schema'
import { registrationStatus, reservedSeatsByEvent } from '~~/server/utils/eventRegistration'

/** Liste publique des événements, avec le tarif et l'état des inscriptions (ouvertes, closes, complet, passé). */
export default defineEventHandler(async () => {
  const rows = await db
    .select({
      id: events.id,
      title: events.title,
      description: events.description,
      coverImage: events.coverImage,
      type: events.type,
      city: events.city,
      eventDate: events.eventDate,
      registrationDeadline: events.registrationDeadline,
      registrationUrl: events.registrationUrl,
      isPaid: events.isPaid,
      priceEur: events.priceEur,
      isLimited: events.isLimited,
      maxAttendees: events.maxAttendees,
    })
    .from(events)
    .orderBy(desc(events.eventDate))

  const now = new Date()
  const reserved = await reservedSeatsByEvent(rows.filter(row => row.isLimited && row.maxAttendees && row.eventDate >= now).map(row => row.id), now)
  return {
    data: rows.map(({ isLimited, maxAttendees, ...row }) => ({
      ...row,
      registration: registrationStatus({ ...row, isLimited, maxAttendees }, reserved.get(row.id) ?? 0, now),
    })),
  }
})
