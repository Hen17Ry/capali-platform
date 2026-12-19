import { and, eq, getTableColumns, isNull, ne, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db } from '../db'
import {
  donations,
  eventAttendees,
  events,
  mentorProfiles,
  mentorshipRequests,
  newsletterSubscribers,
  notifications,
  oauthAccounts,
  studentProfiles,
  users,
} from '../db/schema'
import { ForumPost } from '../models/ForumPost'
import { ForumThread } from '../models/ForumThread'
import { Message } from '../models/Message'
import { getConfig } from './config'
import { emailService } from './email'
import { httpError } from './http'
import { logger } from './logger'
import { connectMongo } from './mongo'
import { deleteFile } from './s3'
import { deleteAllUserSessions } from './session'

export const DELETED_USER_NAME = 'Compte supprimé'
/** Texte qui remplace le message de motivation d'une demande de mentorat après suppression du compte. */
const DELETED_TEXT = '[Contenu supprimé à la demande de son auteur]'

function anonymousEmail(id: string): string {
  return `supprime-${id}@anonyme.invalid`
}

/** MongoDB (forum, messagerie) doit répondre : sinon des données personnelles y resteraient. */
async function requireMongoIfConfigured(): Promise<boolean> {
  if (!getConfig().mongodbUri) return false
  if (!(await connectMongo())) {
    throw httpError(
      503,
      "La suppression n'a pas pu aboutir (service momentanément indisponible). Aucune donnée n'a été modifiée : réessayez dans quelques minutes.",
      'SERVICE_UNAVAILABLE'
    )
  }
  return true
}

/**
 * Suppression du compte (droit à l'effacement, RGPD art. 17) : la ligne `users` est conservée pour l'intégrité des
 * relations mais toutes ses données personnelles sont effacées ; les profils, préférences et jetons sont supprimés.
 *
 * Conservé sans lien avec le compte, pour obligation légale (art. 17.3.b) : les paiements (dons, billets payés).
 * Conservé anonymisé : messages du forum (« Compte supprimé ») et messages privés déjà reçus par l'autre membre.
 */
export async function deleteUserAccount(userId: string): Promise<void> {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      avatarUrl: users.avatarUrl,
      isAdmin: users.isAdmin,
      emailVerifiedAt: users.emailVerifiedAt,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!user || user.deletedAt) throw httpError(404, 'Compte introuvable.', 'NOT_FOUND')

  if (user.isAdmin) {
    const [otherAdmin] = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.isAdmin, true),
          ne(users.id, userId),
          isNull(users.suspendedAt),
          isNull(users.deletedAt)
        )
      )
      .limit(1)
    if (!otherAdmin)
      throw httpError(
        409,
        'Vous êtes le seul administrateur : nommez un autre administrateur avant de supprimer votre compte.',
        'CONFLICT'
      )
  }

  const hasMongo = await requireMongoIfConfigured()
  const now = new Date()

  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        email: anonymousEmail(user.id),
        name: DELETED_USER_NAME,
        passwordHash: null,
        avatarUrl: null,
        countryOrigin: null,
        cityCurrentFr: null,
        domain: null,
        bio: null,
        isAdmin: false,
        emailVerifiedAt: null,
        notifEmail: false,
        notifSummary: false,
        resetPasswordToken: null,
        resetPasswordExpires: null,
        deletedAt: now,
      })
      .where(eq(users.id, user.id))

    await tx.delete(studentProfiles).where(eq(studentProfiles.userId, user.id))
    await tx.delete(mentorProfiles).where(eq(mentorProfiles.userId, user.id))
    await tx.delete(notifications).where(eq(notifications.userId, user.id))
    await tx.delete(oauthAccounts).where(eq(oauthAccounts.userId, user.id))
    // Adresse non confirmée : rien ne prouve que le compte appartient au titulaire de l'adresse, dont
    // l'abonnement à la newsletter ne doit pas être supprimé par un tiers.
    if (user.emailVerifiedAt)
      await tx.delete(newsletterSubscribers).where(eq(newsletterSubscribers.email, user.email))

    // Mentorat : les demandes en cours sont annulées, les relations actives clôturées, les textes du membre effacés.
    const involved = or(
      eq(mentorshipRequests.menteeId, user.id),
      eq(mentorshipRequests.mentorId, user.id)
    )
    await tx
      .update(mentorshipRequests)
      .set({ closeReason: null })
      .where(eq(mentorshipRequests.closedBy, user.id))
    await tx
      .update(mentorshipRequests)
      .set({ status: 'cancelled', updatedAt: now })
      .where(and(involved, eq(mentorshipRequests.status, 'pending')))
    await tx
      .update(mentorshipRequests)
      .set({
        status: 'closed',
        closedAt: now,
        closedBy: user.id,
        closeReason: 'Compte supprimé.',
        updatedAt: now,
      })
      .where(and(involved, eq(mentorshipRequests.status, 'accepted')))
    await tx
      .update(mentorshipRequests)
      .set({ message: DELETED_TEXT })
      .where(eq(mentorshipRequests.menteeId, user.id))
    await tx
      .update(mentorshipRequests)
      .set({ mentorNote: null })
      .where(eq(mentorshipRequests.mentorId, user.id))

    // Événements : inscriptions gratuites anonymisées (les jauges passées restent justes), billets payés conservés
    // pour la comptabilité mais détachés du compte.
    const freeRows = await tx
      .select({ id: eventAttendees.id })
      .from(eventAttendees)
      .where(and(eq(eventAttendees.userId, user.id), ne(eventAttendees.paymentStatus, 'paid')))
    for (const row of freeRows) {
      await tx
        .update(eventAttendees)
        .set({
          name: DELETED_USER_NAME,
          email: anonymousEmail(row.id),
          phone: null,
          profession: null,
          userId: null,
        })
        .where(eq(eventAttendees.id, row.id))
    }
    await tx.update(eventAttendees).set({ userId: null }).where(eq(eventAttendees.userId, user.id))
  })

  if (hasMongo) {
    // Images envoyées en messagerie : fichiers publics (nom aléatoire) supprimés du stockage, pas seulement délistés.
    const sentImages = await Message.find(
      { senderId: user.id, type: 'image', mediaUrl: { $exists: true } },
      { mediaUrl: 1 }
    )
      .lean()
      .catch((error) => {
        logger.error('account.message_images_lookup_failed', { error, userId: user.id })
        return []
      })
    // Une image reprise dans un message d'un autre membre (même URL) n'est pas supprimée : on n'efface que ce
    // qui n'appartient qu'à ce compte, pas les envois de son correspondant.
    const urls = [
      ...new Set(
        sentImages.map((message) => message.mediaUrl).filter((url): url is string => Boolean(url))
      ),
    ]
    const shared = new Set(
      urls.length
        ? await Message.distinct('mediaUrl', {
            mediaUrl: { $in: urls },
            senderId: { $ne: user.id },
          }).catch(() => urls)
        : []
    )
    await Promise.all(
      urls
        .filter((url) => !shared.has(url))
        .map((url) =>
          deleteFile(url).catch((error) =>
            logger.warn('account.message_image_delete_failed', { error, userId: user.id })
          )
        )
    )

    await Promise.all([
      ForumThread.updateMany({ authorId: user.id }, { $set: { authorName: DELETED_USER_NAME } }),
      ForumPost.updateMany({ authorId: user.id }, { $set: { authorName: DELETED_USER_NAME } }),
      ForumThread.updateMany(
        { 'reports.reporterId': user.id },
        { $set: { 'reports.$[r].reporterId': 'deleted', 'reports.$[r].reason': DELETED_TEXT } },
        { arrayFilters: [{ 'r.reporterId': user.id }] }
      ),
      ForumPost.updateMany(
        { 'reports.reporterId': user.id },
        { $set: { 'reports.$[r].reporterId': 'deleted', 'reports.$[r].reason': DELETED_TEXT } },
        { arrayFilters: [{ 'r.reporterId': user.id }] }
      ),
      // Images envoyées en messagerie : retirées des conversations (le texte reste lisible par l'autre membre).
      Message.updateMany(
        { senderId: user.id, type: 'image' },
        { $set: { type: 'text', content: DELETED_TEXT }, $unset: { mediaUrl: 1 } }
      ),
    ]).catch((error) => {
      // PostgreSQL est déjà anonymisé : on journalise pour reprise manuelle plutôt que d'échouer à moitié.
      logger.error('account.mongo_anonymize_failed', { error, userId: user.id })
    })
  }

  await deleteAllUserSessions(user.id) // ferme aussi ses WebSocket
  // Un fichier encore utilisé par un autre compte (valeur héritée d'avant la règle d'unicité) est conservé.
  const [avatarShared] = user.avatarUrl
    ? await db.select({ id: users.id }).from(users).where(and(eq(users.avatarUrl, user.avatarUrl), ne(users.id, user.id))).limit(1)
    : []
  if (user.avatarUrl && !avatarShared) {
    await deleteFile(user.avatarUrl).catch((error) =>
      logger.warn('account.avatar_delete_failed', { error, userId: user.id })
    )
  }

  logger.info('account.deleted', { userId: user.id })
  void emailService.sendAccountDeleted(user.email, user.name)
}

/** Export des données personnelles (droit à la portabilité, RGPD art. 20) : tout ce qui concerne le membre. */
export async function exportUserData(userId: string) {
  const {
    passwordHash: _hash,
    resetPasswordToken: _token,
    resetPasswordExpires: _expires,
    ...accountColumns
  } = getTableColumns(users)
  const [account] = await db.select(accountColumns).from(users).where(eq(users.id, userId)).limit(1)
  if (!account) throw httpError(404, 'Compte introuvable.', 'NOT_FOUND')

  const mentor = alias(users, 'mentor')
  const mentee = alias(users, 'mentee')
  // Les dons, inscriptions et abonnements faits sans compte ne sont rattachés qu'à une adresse email : on ne les
  // remet qu'au titulaire prouvé de cette adresse. Sinon, créer un compte avec l'adresse d'un donateur (sans la
  // confirmer) suffirait à obtenir son nom, son téléphone et ses dons.
  const ownsEmail = Boolean(account.emailVerifiedAt)

  const [studentProfile, mentorProfile, mentorships, registrations, donationRows, newsletter] =
    await Promise.all([
      db.select().from(studentProfiles).where(eq(studentProfiles.userId, userId)),
      db.select().from(mentorProfiles).where(eq(mentorProfiles.userId, userId)),
      db
        .select({
          id: mentorshipRequests.id,
          role: mentorshipRequests.menteeId,
          menteeId: mentorshipRequests.menteeId,
          mentorName: mentor.name,
          menteeName: mentee.name,
          status: mentorshipRequests.status,
          message: mentorshipRequests.message,
          mentorNote: mentorshipRequests.mentorNote,
          closedAt: mentorshipRequests.closedAt,
          closeReason: mentorshipRequests.closeReason,
          createdAt: mentorshipRequests.createdAt,
          updatedAt: mentorshipRequests.updatedAt,
        })
        .from(mentorshipRequests)
        .innerJoin(mentor, eq(mentor.id, mentorshipRequests.mentorId))
        .innerJoin(mentee, eq(mentee.id, mentorshipRequests.menteeId))
        .where(
          or(eq(mentorshipRequests.menteeId, userId), eq(mentorshipRequests.mentorId, userId))
        ),
      db
        .select({
          event: events.title,
          eventDate: events.eventDate,
          name: eventAttendees.name,
          email: eventAttendees.email,
          phone: eventAttendees.phone,
          profession: eventAttendees.profession,
          paymentStatus: eventAttendees.paymentStatus,
          paymentProvider: eventAttendees.paymentProvider,
          registeredAt: eventAttendees.registeredAt,
        })
        .from(eventAttendees)
        .innerJoin(events, eq(events.id, eventAttendees.eventId))
        .where(
          ownsEmail
            ? or(eq(eventAttendees.userId, userId), eq(eventAttendees.email, account.email))
            : eq(eventAttendees.userId, userId)
        ),
      ownsEmail
        ? db
            .select({
              firstName: donations.firstName,
              lastName: donations.lastName,
              email: donations.email,
              amount: donations.amount,
              method: donations.method,
              status: donations.status,
              createdAt: donations.createdAt,
            })
            .from(donations)
            .where(eq(donations.email, account.email))
        : [],
      ownsEmail
        ? db
            .select()
            .from(newsletterSubscribers)
            .where(eq(newsletterSubscribers.email, account.email))
        : [],
    ])

  let forum: { threads: unknown[]; posts: unknown[]; reports: unknown[] } | null = null
  let messages: unknown[] | null = null
  if (getConfig().mongodbUri && (await connectMongo())) {
    const [threads, posts, reportedThreads, reportedPosts, sent] = await Promise.all([
      ForumThread.find(
        { authorId: userId },
        { title: 1, content: 1, category: 1, tags: 1, createdAt: 1, updatedAt: 1 }
      ).lean(),
      ForumPost.find(
        { authorId: userId },
        { threadId: 1, content: 1, createdAt: 1, updatedAt: 1 }
      ).lean(),
      ForumThread.find({ 'reports.reporterId': userId }, { title: 1, reports: 1 }).lean(),
      ForumPost.find({ 'reports.reporterId': userId }, { threadId: 1, reports: 1 }).lean(),
      Message.find(
        { senderId: userId },
        { mentorshipId: 1, type: 1, content: 1, mediaUrl: 1, createdAt: 1 }
      )
        .sort({ createdAt: 1 })
        .lean(),
    ])
    const ownReports = [...reportedThreads, ...reportedPosts].flatMap((doc) =>
      (doc.reports ?? [])
        .filter((report) => report.reporterId === userId)
        .map((report) => ({
          content: String(doc._id),
          reason: report.reason,
          reportedAt: report.reportedAt,
        }))
    )
    forum = { threads, posts, reports: ownReports }
    messages = sent
  }

  return {
    exportedAt: new Date().toISOString(),
    notice: 'Export de vos données personnelles sur CAP ALI (RGPD, article 20).',
    account,
    studentProfile: studentProfile[0] ?? null,
    mentorProfile: mentorProfile[0] ?? null,
    mentorships: mentorships.map(({ role, menteeId: _menteeId, ...rest }) => ({
      ...rest,
      role: role === userId ? 'mentee' : 'mentor',
    })),
    eventRegistrations: registrations,
    donations: donationRows,
    newsletter: newsletter[0]
      ? { subscribedAt: newsletter[0].createdAt, source: newsletter[0].source }
      : null,
    forum:
      forum ?? 'Forum momentanément indisponible : réessayez plus tard pour obtenir ces données.',
    messagesSent:
      messages ??
      'Messagerie momentanément indisponible : réessayez plus tard pour obtenir ces données.',
  }
}
