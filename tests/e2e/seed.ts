import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { eq, inArray } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import mongoose from 'mongoose'
import pg from 'pg'
import { auditLogs } from '../../server/db/schema/audit'
import { donations } from '../../server/db/schema/donations'
import { eventAttendees, events } from '../../server/db/schema/events'
import { mentorProfiles, mentorshipRequests } from '../../server/db/schema/mentors'
import { newsletterSubscribers } from '../../server/db/schema/newsletter'
import { notifications } from '../../server/db/schema/notifications'
import { studentProfiles } from '../../server/db/schema/students'
import { users } from '../../server/db/schema/users'
import { ForumPost } from '../../server/models/ForumPost'
import { ForumThread } from '../../server/models/ForumThread'
import { Message } from '../../server/models/Message'
import { ACCOUNTS, E2E_ENV, E2E_PASSWORD } from './env'

const root = fileURLToPath(new URL('../..', import.meta.url))
const DAY = 24 * 60 * 60 * 1000
const ago = (days: number) => new Date(Date.now() - days * DAY)
const inDays = (days: number) => new Date(Date.now() + days * DAY)

/**
 * Données fictives des tests d'interface : le jeu de démonstration (server/scripts/seed-demo.ts : mentors, membres,
 * ressources, événements, forum) complété par les situations à afficher — compte neuf, mentorat en cours, demande
 * en attente, mentorat clôturé, mentor complet, candidature à examiner, signalement, dons dans chaque état.
 * Domaines réservés (.invalid) : aucun email ne peut partir.
 */
export async function seedE2e() {
  const demo = spawnSync(`${root}node_modules/.bin/tsx`, ['server/scripts/seed-demo.ts'], {
    cwd: root,
    env: {
      PATH: process.env.PATH ?? '',
      NODE_ENV: 'test',
      NUXT_DATABASE_URL: E2E_ENV.databaseUrl,
      NUXT_MONGODB_URI: E2E_ENV.mongoUri,
      DEMO_PASSWORD: E2E_PASSWORD,
    },
    encoding: 'utf8',
  })
  if (demo.status !== 0) throw new Error(`seed-demo : ${demo.stderr || demo.stdout}`)

  const pool = new pg.Pool({ connectionString: E2E_ENV.databaseUrl, max: 2 })
  const db = drizzle(pool)
  try {
    const passwordHash = await bcrypt.hash(E2E_PASSWORD, 10)
    const now = new Date()
    const base = { passwordHash, countryOrigin: 'Bénin', emailVerifiedAt: now, termsAcceptedAt: now }

    const [admin, newMember, member, pendingMember, candidate, fullMentee] = await db
      .insert(users)
      .values([
        { ...base, email: ACCOUNTS.admin, name: 'Adèle Admin', status: 'installed', isAdmin: true, cityCurrentFr: 'Paris' },
        { ...base, email: ACCOUNTS.newMember, name: 'Nadia Nouvelle', status: 'predeparture' },
        { ...base, email: ACCOUNTS.member, name: 'Yao Membre', status: 'newcomer', cityCurrentFr: 'Lyon', domain: 'Informatique', createdAt: ago(60) },
        { ...base, email: ACCOUNTS.pendingMember, name: 'Inès Attente', status: 'installed', cityCurrentFr: 'Toulouse', domain: 'Santé', createdAt: ago(20) },
        { ...base, email: ACCOUNTS.candidate, name: 'Bruno Candidat', status: 'mentor', cityCurrentFr: 'Nantes', domain: 'Génie civil', createdAt: ago(2) },
        { ...base, email: 'paul.plein@e2e.capali.invalid', name: 'Paul Plein', status: 'newcomer', cityCurrentFr: 'Bordeaux', createdAt: ago(8) },
        // Seconde administratrice : un compte administrateur ne se supprime pas depuis le back-office (PD-13).
        { ...base, email: 'bea.bureau@e2e.capali.invalid', name: 'Béa Bureau', status: 'installed', isAdmin: true, cityCurrentFr: 'Paris', createdAt: ago(90) },
      ])
      .returning({ id: users.id })

    await db.insert(studentProfiles).values([
      { userId: member!.id, educationLevel: 'Master', schoolName: 'Université Lyon 1', needsHelp: ['logement', 'emploi'], targetedCities: ['Lyon'] },
      { userId: pendingMember!.id, educationLevel: 'Licence', needsHelp: ['sante'], targetedCities: ['Toulouse'] },
    ])

    // Candidature mentor à examiner (back-office).
    await db.insert(mentorProfiles).values({
      userId: candidate!.id,
      cityInFrance: 'Nantes',
      availableHoursMonth: 3,
      maxMentees: 2,
      helpTopics: ['etudes', 'emploi'],
      languages: ['Français'],
      currentProfession: 'Ingénieur structures',
      yearsInFrance: 7,
      motivation: 'Accompagner les étudiants en génie civil comme on m’a accompagné.',
      presentation: 'Ingénieur en bureau d’études à Nantes, arrivé pour un master en 2019.',
      isValidated: false,
      reviewStatus: 'pending',
    })

    const mentorRows = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(inArray(users.email, [ACCOUNTS.mentor, ACCOUNTS.fullMentor, 'koffi.agbodjan@demo.capali.invalid']))
    const byEmail = Object.fromEntries(mentorRows.map(row => [row.email, row]))
    const aicha = byEmail[ACCOUNTS.mentor]!
    const serge = byEmail[ACCOUNTS.fullMentor]!
    const koffi = byEmail['koffi.agbodjan@demo.capali.invalid']!

    // Serge n'accepte plus de mentorés : capacité 1, déjà prise par une relation en cours.
    await db.update(mentorProfiles).set({ maxMentees: 1 }).where(eq(mentorProfiles.userId, serge.id))

    const [active] = await db
      .insert(mentorshipRequests)
      .values([
        { menteeId: member!.id, mentorId: aicha.id, status: 'accepted', message: 'Bonjour, je cherche un logement à Lyon pour la rentrée et des conseils pour mon master.', expiresAt: inDays(30), acceptedAt: ago(10), createdAt: ago(12) },
        { menteeId: member!.id, mentorId: koffi.id, status: 'closed', message: 'Pouvez-vous m’aider pour mon titre de séjour ?', expiresAt: ago(40), acceptedAt: ago(55), closedAt: ago(15), closedBy: koffi.id, closeReason: 'Objectif atteint : titre de séjour obtenu.', createdAt: ago(58) },
        { menteeId: pendingMember!.id, mentorId: aicha.id, status: 'pending', message: 'Bonjour Aïcha, je voudrais des conseils pour une réorientation vers l’informatique.', expiresAt: inDays(4), createdAt: ago(1) },
        { menteeId: pendingMember!.id, mentorId: serge.id, status: 'refused', message: 'Question sur le droit du travail.', mentorNote: 'Je ne suis pas disponible ce mois-ci.', expiresAt: ago(5), createdAt: ago(9) },
        { menteeId: fullMentee!.id, mentorId: serge.id, status: 'accepted', message: 'Questions sur le droit des étrangers.', expiresAt: inDays(30), acceptedAt: ago(3), createdAt: ago(4) },
      ])
      .returning({ id: mentorshipRequests.id })

    await mongoose.connect(E2E_ENV.mongoUri, { serverSelectionTimeoutMS: 5000 })
    try {
      await Message.create([
        { mentorshipId: active!.id, senderId: member!.id, content: 'Bonjour Aïcha, merci d’avoir accepté !', isRead: true, createdAt: ago(9) },
        { mentorshipId: active!.id, senderId: aicha.id, content: 'Avec plaisir. Avez-vous déjà fait votre demande de logement CROUS ?', isRead: true, createdAt: ago(9) },
        { mentorshipId: active!.id, senderId: aicha.id, content: 'Je vous envoie la liste des résidences proches de Lyon 1 demain.', isRead: false, createdAt: ago(1) },
      ])

      await ForumThread.create({
        title: 'Bienvenue sur le forum : règles et bonnes pratiques',
        content: 'Présentez-vous, cherchez avant de poster, restez bienveillants. Les informations administratives se vérifient toujours sur les sites officiels.',
        category: 'Général', authorId: admin!.id, authorName: 'Adèle Admin', isPinned: true, viewCount: 64, replyCount: 0, lastActivityAt: ago(30),
      })
      const closed = await ForumThread.create({
        title: 'Calendrier Campus France 2026',
        content: 'Les dates ont été publiées, la discussion est close.',
        category: 'Démarches Administratives', authorId: admin!.id, authorName: 'Adèle Admin', isClosed: true, viewCount: 33, replyCount: 1, lastActivityAt: ago(20),
      })
      await ForumPost.create({ threadId: closed._id, content: 'Merci pour le lien !', authorId: member!.id, authorName: 'Yao Membre' })
      const reported = await ForumThread.create({
        title: 'Colocation à Toulouse',
        content: 'Je cherche une colocation près de Rangueil pour janvier.',
        category: 'Logement', authorId: pendingMember!.id, authorName: 'Inès Attente', viewCount: 8, replyCount: 1, lastActivityAt: ago(2),
      })
      await ForumPost.create({
        threadId: reported._id,
        content: 'Contactez-moi en privé, je loue une chambre sans bail, paiement en liquide uniquement.',
        authorId: candidate!.id,
        authorName: 'Bruno Candidat',
        reports: [{ reporterId: pendingMember!.id, reason: 'Proposition suspecte (location sans bail).' }],
      })
    }
    finally {
      await mongoose.disconnect()
    }

    const [freeEvent] = await db.select({ id: events.id, title: events.title }).from(events).where(eq(events.isPaid, false)).limit(1)
    await db.insert(eventAttendees).values({ eventId: freeEvent!.id, userId: member!.id, name: 'Yao Membre', email: ACCOUNTS.member, paymentStatus: 'free' })

    await db.insert(notifications).values([
      { userId: member!.id, type: 'mentorship_accepted', payload: { link: '/dashboard/mentorship', params: { name: aicha.name } }, createdAt: ago(10) },
      { userId: member!.id, type: 'event_reminder', payload: { link: `/events/${freeEvent!.id}`, params: { title: freeEvent!.title } }, createdAt: ago(1) },
      { userId: aicha.id, type: 'mentorship_request', payload: { link: '/dashboard/requests', params: { name: 'Inès Attente' } }, createdAt: ago(1) },
    ])

    await db.insert(donations).values([
      { firstName: 'Claire', lastName: 'Fictive', email: 'claire.fictive@e2e.capali.invalid', amount: 50, method: 'stripe', status: 'completed', transactionId: 'cs_test_e2e_completed', createdAt: ago(6) },
      { firstName: 'Rodrigue', lastName: 'Fictif', email: 'rodrigue.fictif@e2e.capali.invalid', amount: 20, method: 'kkiapay', status: 'pending', transactionId: 'kk_e2e_pending', createdAt: ago(1) },
      { firstName: 'Léa', lastName: 'Fictive', email: 'lea.fictive@e2e.capali.invalid', amount: 100, method: 'stripe', status: 'failed', transactionId: 'cs_test_e2e_failed', createdAt: ago(3) },
    ])

    await db.insert(newsletterSubscribers).values([
      { email: 'abonne.un@e2e.capali.invalid', firstName: 'Abel', source: 'orientation_test' },
      { email: 'abonne.deux@e2e.capali.invalid', source: 'footer' },
    ])

    await db.insert(auditLogs).values({
      actorId: admin!.id, action: 'admin.mentor_validate', targetType: 'mentor', targetId: aicha.id, createdAt: ago(30),
    })
    void newMember
  }
  finally {
    await pool.end()
  }
}
