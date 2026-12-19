import { and, count, countDistinct, eq, gte, inArray, isNotNull, isNull, lt, ne } from 'drizzle-orm'
import { db } from '~~/server/db'
import { events, mentorProfiles, mentorshipRequests, resources, users } from '~~/server/db/schema'
import { availableMentorConditions } from '~~/server/utils/mentorship'

/**
 * Chiffres publics de la page d'accueil, calculés à partir des données réelles (aucune valeur saisie à la main).
 * Uniquement des totaux, jamais de donnée individuelle. Un total inférieur à `PUBLIC_STAT_MINIMUM` n'est pas publié
 * (`null`) : une plateforme qui démarre n'affiche pas « 3 membres », et un petit nombre pourrait identifier quelqu'un.
 * Mis en cache 10 minutes.
 */
const PUBLIC_STAT_MINIMUM = 10

const value = (rows: Array<{ value: number }>) => rows[0]?.value ?? 0
const publish = (total: number) => (total >= PUBLIC_STAT_MINIMUM ? total : null)

export default defineCachedEventHandler(async () => {
  const now = new Date()
  const activeMember = and(isNull(users.deletedAt), isNull(users.suspendedAt), eq(users.isAdmin, false), isNotNull(users.emailVerifiedAt))
  const [members, mentors, publishedResources, heldEvents, upcomingEvents, mentorships, countries] = await Promise.all([
    db.select({ value: count() }).from(users).where(activeMember).then(value),
    db.select({ value: count() }).from(users).innerJoin(mentorProfiles, eq(mentorProfiles.userId, users.id)).where(and(...availableMentorConditions())).then(value),
    db.select({ value: count() }).from(resources).where(eq(resources.isDraft, false)).then(value),
    db.select({ value: count() }).from(events).where(lt(events.eventDate, now)).then(value),
    db.select({ value: count() }).from(events).where(gte(events.eventDate, now)).then(value),
    db.select({ value: count() }).from(mentorshipRequests).where(inArray(mentorshipRequests.status, ['accepted', 'closed'])).then(value),
    db.select({ value: countDistinct(users.countryOrigin) }).from(users).where(and(activeMember, isNotNull(users.countryOrigin), ne(users.countryOrigin, ''))).then(value),
  ])
  return {
    data: {
      members: publish(members),
      mentors: publish(mentors),
      resources: publish(publishedResources),
      events: publish(heldEvents),
      // Événements à venir : affichés dès le premier (information pratique, pas une statistique d'impact).
      upcomingEvents,
      mentorships: publish(mentorships),
      countries: countries >= 3 && members >= PUBLIC_STAT_MINIMUM ? countries : null,
      minimum: PUBLIC_STAT_MINIMUM,
    },
  }
}, { maxAge: 600, name: 'public-stats', getKey: () => 'v1' })
