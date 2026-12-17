/* eslint-disable no-console */
import 'dotenv/config'
import crypto from 'node:crypto'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { pgTable, uuid, varchar, boolean, timestamp, pgEnum } from 'drizzle-orm/pg-core'
import { eq } from 'drizzle-orm'
import bcrypt from 'bcryptjs'
import { passwordProblems } from '../utils/passwordPolicy'

/**
 * Crée le premier compte administrateur s'il n'en existe aucun.
 *
 *   ADMIN_EMAIL=admin@mondomaine.org npm run db:seed
 *   ADMIN_EMAIL=admin@mondomaine.org ADMIN_PASSWORD='…' npm run db:seed
 *
 * Sans ADMIN_PASSWORD, un mot de passe aléatoire est généré et affiché une seule fois :
 * changez-le dès la première connexion (« Mot de passe oublié »). Aucun mot de passe n'est écrit dans le code.
 */

// Schéma minimal en ligne (le script est exécuté par tsx, hors du contexte Nuxt).
const userStatusEnum = pgEnum('user_status', ['predeparture', 'newcomer', 'installed', 'mentor'])
const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }),
  name: varchar('name', { length: 100 }).notNull(),
  status: userStatusEnum('status').notNull().default('predeparture'),
  isAdmin: boolean('is_admin').notNull().default(false),
  emailVerifiedAt: timestamp('email_verified_at'),
  termsAcceptedAt: timestamp('terms_accepted_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

const databaseUrl = process.env.NUXT_DATABASE_URL || process.env.DATABASE_URL
const email = (process.env.ADMIN_EMAIL || process.argv[2] || '').trim().toLowerCase()
const name = process.env.ADMIN_NAME || 'Administrateur CAP ALI'

async function seedAdmin() {
  if (!databaseUrl) throw new Error('NUXT_DATABASE_URL (ou DATABASE_URL) manquant.')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error(
      "Indiquez l'adresse du compte : ADMIN_EMAIL=admin@mondomaine.org npm run db:seed"
    )

  const provided = process.env.ADMIN_PASSWORD
  // Mêmes règles que pour les membres (12 caractères, 72 octets, pas le nom du site ni l'adresse) :
  // aucun mot de passe « par défaut » ou dérivé du nom de l'association ne peut être utilisé.
  const [problem] = provided ? passwordProblems(provided, { email }) : []
  if (problem) throw new Error(`ADMIN_PASSWORD refusé : ${problem}`)

  const pool = new Pool({ connectionString: databaseUrl })
  const db = drizzle(pool)
  try {
    const [existing] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.isAdmin, true))
      .limit(1)
    if (existing) {
      console.log(`Un administrateur existe déjà (${existing.email}). Rien à faire.`)
      return
    }

    const password = provided || crypto.randomBytes(18).toString('base64url')

    const [admin] = await db
      .insert(users)
      .values({
        email,
        name,
        passwordHash: await bcrypt.hash(password, 12),
        isAdmin: true,
        status: 'installed',
        emailVerifiedAt: new Date(),
        termsAcceptedAt: new Date(),
      })
      .returning({ id: users.id, email: users.email })

    console.log(`Administrateur créé : ${admin!.email}`)
    if (!provided) {
      console.log(`Mot de passe temporaire (affiché une seule fois) : ${password}`)
      console.log(
        'Conservez-le dans un gestionnaire de mots de passe ; pour le changer : « Mot de passe oublié » sur la page de connexion.'
      )
    }
  } finally {
    await pool.end()
  }
}

seedAdmin()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Échec :', error instanceof Error ? error.message : error)
    process.exit(1)
  })
