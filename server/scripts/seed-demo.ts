/* eslint-disable no-console */
import 'dotenv/config'
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { eq, like } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import mongoose from 'mongoose'
import { Pool } from 'pg'
import { events, mentorProfiles, resources, users } from '../db/schema'
import { ForumPost } from '../models/ForumPost'
import { ForumThread } from '../models/ForumThread'

/**
 * Données de démonstration pour le développement local et les captures d'écran : mentors validés, membres,
 * ressources, événements et discussions du forum. Refusé en production.
 *
 *   npm run db:seed:demo
 *
 * Les comptes créés ont une adresse en @demo.capali.invalid (domaine réservé, aucun email ne peut partir) et le
 * mot de passe DEMO_PASSWORD, ou un mot de passe aléatoire affiché à la fin. Relancer le script ne crée rien de plus.
 */

const DEMO_DOMAIN = 'demo.capali.invalid'
const databaseUrl = process.env.NUXT_DATABASE_URL || process.env.DATABASE_URL
const mongoUri = process.env.NUXT_MONGODB_URI || process.env.MONGODB_URI

const DAY = 24 * 60 * 60 * 1000
const daysFromNow = (days: number, hour = 18) => {
  const date = new Date(Date.now() + days * DAY)
  date.setUTCHours(hour - 1, 0, 0, 0)
  return date
}

const MENTORS = [
  {
    name: 'Aïcha Dossou',
    city: 'Lyon',
    status: 'mentor',
    domain: 'Informatique',
    profession: 'Ingénieure logiciel',
    years: 6,
    topics: ['etudes', 'emploi', 'logement'],
    languages: ['Français', 'Anglais', 'Fon'],
    remote: true,
    inperson: true,
    bio: "Arrivée de Cotonou pour un master à Lyon, je travaille aujourd'hui dans une entreprise de logiciels. J'aide sur les candidatures, le logement étudiant et le premier emploi.",
  },
  {
    name: 'Koffi Agbodjan',
    city: 'Paris',
    status: 'mentor',
    domain: 'Finance',
    profession: 'Analyste financier',
    years: 8,
    topics: ['administratif', 'emploi', 'vie_quotidienne'],
    languages: ['Français', 'Anglais'],
    remote: true,
    inperson: false,
    bio: "Huit ans en France, d'abord étudiant puis salarié. Titre de séjour, changement de statut, recherche d'alternance : je partage ce que j'ai appris.",
  },
  {
    name: 'Mariam Bello',
    city: 'Toulouse',
    status: 'mentor',
    domain: 'Santé',
    profession: 'Interne en médecine',
    years: 5,
    topics: ['etudes', 'sante', 'integration'],
    languages: ['Français', 'Yoruba'],
    remote: true,
    inperson: true,
    bio: "Interne au CHU de Toulouse. Je peux vous parler des études de santé, de la PASS et de l'équivalence des diplômes.",
  },
  {
    name: 'Serge Houngbo',
    city: 'Bordeaux',
    status: 'mentor',
    domain: 'Droit',
    profession: 'Juriste',
    years: 10,
    topics: ['administratif', 'orientation'],
    languages: ['Français'],
    remote: true,
    inperson: false,
    bio: 'Juriste en droit des étrangers. Je vous aide à comprendre les démarches (visa, titre de séjour, CAF) et à éviter les erreurs courantes.',
  },
  {
    name: 'Grâce Adjovi',
    city: 'Lille',
    status: 'mentor',
    domain: 'Marketing',
    profession: 'Cheffe de projet digital',
    years: 4,
    topics: ['emploi', 'integration', 'vie_quotidienne'],
    languages: ['Français', 'Anglais', 'Mina'],
    remote: true,
    inperson: true,
    bio: 'Après une école de commerce à Lille, je travaille dans le digital. Réseau, stages, entretiens : posez-moi vos questions.',
  },
  {
    name: 'Yao Kouassi',
    city: 'Montpellier',
    status: 'mentor',
    domain: 'Agronomie',
    profession: 'Doctorant',
    years: 3,
    topics: ['etudes', 'logement', 'orientation'],
    languages: ['Français', 'Baoulé'],
    remote: true,
    inperson: false,
    bio: 'Doctorant en agronomie. Je connais bien les bourses, Campus France et la vie en résidence universitaire.',
  },
] as const

const MEMBERS = [
  {
    name: 'Fiacre Tossou',
    status: 'predeparture',
    city: null,
    country: 'Bénin',
    domain: 'Informatique',
  },
  {
    name: 'Nadège Akpovi',
    status: 'newcomer',
    city: 'Paris',
    country: 'Bénin',
    domain: 'Économie',
  },
  {
    name: 'Ibrahim Sanni',
    status: 'installed',
    city: 'Lyon',
    country: 'Bénin',
    domain: 'Génie civil',
  },
] as const

const RESOURCES = [
  {
    title: 'Trouver un logement étudiant avant son arrivée',
    theme: 'logement',
    level: 'predeparture',
    excerpt:
      'CROUS, résidences privées, colocation : les pistes à explorer depuis le Bénin et les pièges à éviter.',
    type: 'article',
  },
  {
    title: 'Ouvrir un compte bancaire en France : les documents à préparer',
    theme: 'banque',
    level: 'first_month',
    excerpt:
      "Pièce d'identité, justificatif de domicile, attestation d'inscription : la liste complète et les banques en ligne.",
    type: 'article',
  },
  {
    title: 'Valider son titre de séjour étudiant (VLS-TS) en ligne',
    theme: 'droits',
    level: 'first_month',
    excerpt:
      'Dans les trois mois suivant votre arrivée, la validation se fait en ligne. Pas à pas, avec les justificatifs.',
    type: 'article',
  },
  {
    title: "Réussir sa première année à l'université française",
    theme: 'etudes',
    level: 'first_month',
    excerpt:
      'Méthodologie, contrôle continu, tutorat : ce qui change par rapport au système béninois.',
    type: 'video',
  },
  {
    title: 'Trouver une alternance : calendrier et conseils',
    theme: 'emploi',
    level: 'installed',
    excerpt: 'Quand postuler, comment rédiger son CV à la française et préparer les entretiens.',
    type: 'webinar',
  },
  {
    title: "Sécurité sociale et mutuelle : s'inscrire dès l'arrivée",
    theme: 'sante',
    level: 'first_month',
    excerpt:
      'Inscription sur etudiant-etranger.ameli.fr, carte Vitale, médecin traitant et complémentaire santé.',
    type: 'article',
  },
] as const

const EVENTS = [
  {
    title: 'Atelier : préparer son départ pour la rentrée',
    type: 'online',
    city: null,
    inDays: 12,
    paid: false,
    price: 0,
    description:
      'Visa, logement, budget : une heure pour poser vos questions à des étudiants déjà installés.',
  },
  {
    title: 'Rencontre de la communauté à Lyon',
    type: 'france',
    city: 'Lyon',
    inDays: 26,
    paid: true,
    price: 10,
    description:
      'Afterwork convivial avec les mentors et membres de la région lyonnaise. Boisson comprise.',
  },
  {
    title: 'Forum orientation à Cotonou',
    type: 'benin',
    city: 'Cotonou',
    inDays: 40,
    paid: false,
    price: 0,
    description: 'Présentation des filières, témoignages et ateliers dossier Campus France.',
  },
] as const

const THREADS = [
  {
    title: 'Quel quartier pour un étudiant à Lyon ?',
    category: 'Logement',
    content:
      "J'arrive en septembre pour un master à Lyon 2. Quels quartiers conseillez-vous pour un budget de 450 € par mois ?",
    replies: [
      'La Guillotière et Villeurbanne restent abordables et bien desservis.',
      'Pense aussi aux résidences CROUS, la demande se fait dès mars.',
    ],
  },
  {
    title: 'Délai pour la validation du VLS-TS',
    category: 'Démarches Administratives',
    content:
      'Combien de temps avez-vous attendu après la validation en ligne ? Je dois voyager en décembre.',
    replies: ["La confirmation est immédiate, gardez bien l'attestation PDF."],
  },
  {
    title: 'Alternance en informatique : quand commencer à chercher ?',
    category: 'Emploi & Stages',
    content: 'Je suis en L3 et je vise une alternance pour le master. Février est-il trop tard ?',
    replies: [],
  },
] as const

const paragraphs = (excerpt: string) =>
  [
    `<p>${excerpt}</p>`,
    "<h2>Ce qu'il faut savoir</h2>",
    "<p>Chaque situation est différente : vérifiez toujours les informations sur les sites officiels (service-public.fr, Campus France, CROUS) et n'hésitez pas à poser vos questions sur le forum ou à un mentor.</p>",
    "<ul><li>Anticipez : la plupart des démarches prennent plusieurs semaines.</li><li>Gardez une copie numérique de chaque document.</li><li>Demandez de l'aide tôt plutôt que tard.</li></ul>",
  ].join('\n')

async function seedDemo() {
  if (process.env.NODE_ENV === 'production')
    throw new Error('Données de démonstration refusées en production.')
  if (!databaseUrl) throw new Error('NUXT_DATABASE_URL (ou DATABASE_URL) manquant.')
  // Défense supplémentaire : NODE_ENV peut manquer sur un poste qui vise une base distante (production, préproduction).
  // Les comptes de démonstration ne sont créés que dans une base locale, sauf demande explicite.
  const host = new URL(databaseUrl).hostname.replace(/^\[|\]$/g, '')
  if (!['localhost', '127.0.0.1', '::1'].includes(host) && process.env.DEMO_SEED_ALLOW_REMOTE !== 'yes') {
    throw new Error(`Base « ${host} » non locale : données de démonstration refusées (DEMO_SEED_ALLOW_REMOTE=yes pour une préproduction jetable).`)
  }

  const pool = new Pool({ connectionString: databaseUrl })
  const db = drizzle(pool)
  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(like(users.email, `%@${DEMO_DOMAIN}`))
      .limit(1)
    if (existing.length) {
      console.log('Les données de démonstration sont déjà présentes. Rien à faire.')
      return
    }

    const password = process.env.DEMO_PASSWORD || crypto.randomBytes(12).toString('base64url')
    const passwordHash = await bcrypt.hash(password, 12)
    const now = new Date()
    const email = (name: string) =>
      `${name
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z]+/g, '.')}@${DEMO_DOMAIN}`

    const mentorRows = await db
      .insert(users)
      .values(
        MENTORS.map((mentor) => ({
          email: email(mentor.name),
          name: mentor.name,
          passwordHash,
          status: 'mentor' as const,
          cityCurrentFr: mentor.city,
          countryOrigin: 'Bénin',
          domain: mentor.domain,
          bio: mentor.bio.slice(0, 280),
          emailVerifiedAt: now,
          termsAcceptedAt: now,
        }))
      )
      .returning({ id: users.id })

    await db.insert(mentorProfiles).values(
      MENTORS.map((mentor, index) => ({
        userId: mentorRows[index]!.id,
        cityInFrance: mentor.city,
        availableHoursMonth: 4,
        maxMentees: 3,
        acceptsRemote: mentor.remote,
        acceptsInperson: mentor.inperson,
        helpTopics: [...mentor.topics],
        languages: [...mentor.languages],
        currentProfession: mentor.profession,
        yearsInFrance: mentor.years,
        motivation: "Rendre ce que j'ai reçu à mon arrivée.",
        presentation: mentor.bio,
        isValidated: true,
        validatedAt: now,
      }))
    )

    const memberRows = await db
      .insert(users)
      .values(
        MEMBERS.map((member) => ({
          email: email(member.name),
          name: member.name,
          passwordHash,
          status: member.status,
          cityCurrentFr: member.city,
          countryOrigin: member.country,
          domain: member.domain,
          emailVerifiedAt: now,
          termsAcceptedAt: now,
        }))
      )
      .returning({ id: users.id, name: users.name })

    const authorId = mentorRows[0]!.id
    await db.insert(resources).values(
      RESOURCES.map((resource, index) => ({
        title: resource.title,
        excerpt: resource.excerpt,
        content: paragraphs(resource.excerpt),
        type: resource.type,
        theme: resource.theme,
        targetLevel: resource.level,
        targetCountry: 'both' as const,
        authorId,
        isDraft: false,
        publishedAt: new Date(now.getTime() - index * 3 * DAY),
      }))
    )

    await db.insert(events).values(
      EVENTS.map((event) => ({
        title: event.title,
        description: event.description,
        type: event.type,
        city: event.city,
        eventDate: daysFromNow(event.inDays),
        registrationDeadline: daysFromNow(event.inDays - 2),
        isPaid: event.paid,
        priceEur: event.price,
        isLimited: true,
        maxAttendees: 40,
        createdBy: authorId,
      }))
    )

    if (mongoUri) {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 })
      for (const [index, thread] of THREADS.entries()) {
        const author = memberRows[index % memberRows.length]!
        const doc = await ForumThread.create({
          title: thread.title,
          content: thread.content,
          category: thread.category,
          authorId: author.id,
          authorName: author.name,
          tags: [],
          replyCount: thread.replies.length,
          viewCount: 12 + index * 9,
          lastActivityAt: new Date(now.getTime() - index * DAY),
        })
        for (const [replyIndex, reply] of thread.replies.entries()) {
          await ForumPost.create({
            threadId: doc._id,
            content: reply,
            authorId: mentorRows[replyIndex]!.id,
            authorName: MENTORS[replyIndex]!.name,
          })
        }
      }
      await mongoose.disconnect()
    } else {
      console.log('NUXT_MONGODB_URI absent : forum non rempli.')
    }

    const [firstMentor] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, authorId))
    console.log(
      `Démonstration créée : ${MENTORS.length} mentors, ${MEMBERS.length} membres, ${RESOURCES.length} ressources, ${EVENTS.length} événements, ${THREADS.length} discussions.`
    )
    console.log(`Connexion : ${firstMentor!.email} (ou tout compte @${DEMO_DOMAIN})`)
    if (!process.env.DEMO_PASSWORD)
      console.log(`Mot de passe des comptes de démonstration : ${password}`)
  } finally {
    await pool.end()
  }
}

seedDemo()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Échec :', error instanceof Error ? error.message : error)
    process.exit(1)
  })
