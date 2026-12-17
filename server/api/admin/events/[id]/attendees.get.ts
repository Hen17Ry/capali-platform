import { and, desc, eq, inArray } from 'drizzle-orm'
import { db } from '~~/server/db'
import { eventAttendees, events, users } from '~~/server/db/schema'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { defineAdminHandler } from '~~/server/utils/auth'

export default defineAdminHandler(async (event) => {
  const { id: eventId } = validateParams(event, idParamSchema)

  const [evt] = await db.select().from(events).where(eq(events.id, eventId))
  if (!evt) throw httpError(404, 'Événement introuvable.', 'NOT_FOUND')

  // Récupérer les participants inscrits avec leurs informations (issues soit de la table utilisateur soit de la table attendees)
  const attendeesList = await db.select({
    id: eventAttendees.id,
    name: eventAttendees.name,
    email: eventAttendees.email,
    phone: eventAttendees.phone,
    profession: eventAttendees.profession,
    paymentStatus: eventAttendees.paymentStatus,
    paymentProvider: eventAttendees.paymentProvider,
    registeredAt: eventAttendees.registeredAt,
    userProfileImage: users.avatarUrl
  })
  .from(eventAttendees)
  .leftJoin(users, eq(eventAttendees.userId, users.id))
  .where(and(eq(eventAttendees.eventId, eventId), inArray(eventAttendees.paymentStatus, ['paid', 'free'])))
  .orderBy(desc(eventAttendees.registeredAt))

  return {
    data: {
      event: evt,
      attendees: attendeesList
    }
  }
})
