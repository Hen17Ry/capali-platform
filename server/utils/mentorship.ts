import { and, eq, inArray, isNull, lt, sql, type SQL } from 'drizzle-orm'
import { db } from '../db'
import { mentorProfiles, mentorshipRequests, users } from '../db/schema'
import type { AuthUser } from './auth'
import { enqueueEmail, kickEmailOutbox } from './emailOutbox'
import { httpError } from './http'
import { logger } from './logger'


/** Le membre participe-t-il (mentor ou mentoré) à au moins une mise en relation acceptée ? */
export async function hasAcceptedMentorship(userId: string): Promise<boolean> {
  const [row] = await db.select({ id: mentorshipRequests.id }).from(mentorshipRequests)
    .where(and(
      eq(mentorshipRequests.status, 'accepted'),
      sql`(${mentorshipRequests.menteeId} = ${userId} or ${mentorshipRequests.mentorId} = ${userId})`,
    ))
    .limit(1)
  return Boolean(row)
}

/** Cahier des charges §4.2 : le mentor a 5 jours ouvrés pour répondre, sinon la demande est annulée. */
export const MENTORSHIP_REQUEST_BUSINESS_DAYS = 5
export const MENTORSHIP_MESSAGE_MIN_LENGTH = 100
export const MAX_ACTIVE_MENTORS_PER_MENTEE = 2

/** Mentors visibles et sollicitables : validés par l'équipe, non en pause, compte actif. */
export function availableMentorConditions(): SQL[] {
  return [
    eq(users.status, 'mentor'),
    isNull(users.deletedAt),
    isNull(users.suspendedAt),
    eq(mentorProfiles.isValidated, true),
    eq(mentorProfiles.isPaused, false),
  ]
}

type Executor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Nombre de mentorés actuellement suivis (relations acceptées). */
export function activeMenteeCount(mentorId: string, executor: Executor = db) {
  return executor
    .select({ count: sql<number>`count(*)::int` })
    .from(mentorshipRequests)
    .where(and(eq(mentorshipRequests.mentorId, mentorId), eq(mentorshipRequests.status, 'accepted')))
    .then(rows => rows[0]?.count ?? 0)
}

/** Sous-requête : nombre de mentorés suivis par le mentor de la ligne courante. */
export const activeMenteesSql = sql<number>`(select count(*)::int from ${mentorshipRequests} where ${mentorshipRequests.mentorId} = ${users.id} and ${mentorshipRequests.status} = 'accepted')`

/** Verrou transactionnel PostgreSQL : sérialise les demandes concurrentes sur une même clé. */
export async function lockKey(tx: Executor, key: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`)
}

/** Conversation d'une relation de mentorat, accessible à ses deux membres (et en lecture aux administrateurs). */
export async function getMentorshipForParticipant(mentorshipId: string, user: AuthUser, options: { allowAdmin?: boolean } = {}) {
  const [mentorship] = await db.select().from(mentorshipRequests).where(eq(mentorshipRequests.id, mentorshipId)).limit(1)
  if (!mentorship) throw httpError(404, 'Conversation introuvable.', 'NOT_FOUND')
  const isParticipant = mentorship.menteeId === user.id || mentorship.mentorId === user.id
  if (!isParticipant && !(options.allowAdmin && user.isAdmin)) throw httpError(403, 'Accès refusé.', 'FORBIDDEN')
  return { mentorship, isParticipant }
}

/**
 * Demandes restées sans réponse au-delà du délai : annulées automatiquement, le mentoré est prévenu
 * et peut solliciter un autre mentor. Exécuté par la tâche planifiée (server/plugins/cron.ts).
 */
export async function expireStaleMentorshipRequests(now = new Date()): Promise<number> {
  const expired = await db.update(mentorshipRequests)
    .set({ status: 'cancelled', mentorNote: 'Demande expirée sans réponse.', updatedAt: now })
    .where(and(eq(mentorshipRequests.status, 'pending'), lt(mentorshipRequests.expiresAt, now)))
    .returning({ id: mentorshipRequests.id, menteeId: mentorshipRequests.menteeId, mentorId: mentorshipRequests.mentorId })
  if (expired.length === 0) return 0

  const people = await db.select({ id: users.id, name: users.name, email: users.email, deletedAt: users.deletedAt })
    .from(users)
    .where(inArray(users.id, [...new Set(expired.flatMap(row => [row.menteeId, row.mentorId]))]))
  const byId = new Map(people.map(person => [person.id, person]))

  // File d'envoi durable : la demande est déjà annulée, l'email ne doit pas se perdre si Resend est indisponible.
  for (const { id, menteeId, mentorId } of expired) {
    const mentee = byId.get(menteeId)
    if (!mentee || mentee.deletedAt) continue
    await enqueueEmail({
      template: 'mentorshipExpired',
      to: mentee.email,
      params: { mentorName: byId.get(mentorId)?.name ?? 'le mentor' },
      dedupeKey: `mentorship-expired:${id}`,
    })
  }
  kickEmailOutbox()
  logger.info('mentorship.requests_expired', { count: expired.length })
  return expired.length
}
