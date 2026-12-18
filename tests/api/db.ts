import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from '~~/server/db/schema'
import { TEST_ENV } from './env'
import { ApiClient } from './client'

const pool = new pg.Pool({ connectionString: TEST_ENV.databaseUrl, max: 3 })
export const db = drizzle(pool, { schema })
export { schema }

export async function closeTestDb() {
  await pool.end()
}

export const TEST_PASSWORD = 'motdepasse123'
// Coût bcrypt minimal pour accélérer les tests (le serveur rehache au coût 12 à la connexion).
const passwordHash = bcrypt.hashSync(TEST_PASSWORD, 4)

export function uniqueEmail(prefix = 'membre') {
  return `${prefix}-${crypto.randomBytes(5).toString('hex')}@example.com`
}

export async function createUser(overrides: Partial<typeof schema.users.$inferInsert> = {}) {
  const [user] = await db.insert(schema.users).values({
    email: uniqueEmail(),
    name: 'Membre Test',
    status: 'newcomer',
    passwordHash,
    emailVerifiedAt: new Date(),
    termsAcceptedAt: new Date(),
    ...overrides,
  }).returning()
  return user!
}

export async function createMentor(profile: Partial<typeof schema.mentorProfiles.$inferInsert> = {}, overrides: Partial<typeof schema.users.$inferInsert> = {}) {
  const user = await createUser({ status: 'mentor', name: 'Mentor Test', ...overrides })
  await db.insert(schema.mentorProfiles).values({
    userId: user.id,
    maxMentees: 2,
    isValidated: true,
    validatedAt: new Date(),
    reviewStatus: 'validated',
    currentProfession: 'Ingénieure',
    ...profile,
  })
  return user
}

/** Crée un compte et renvoie un client déjà connecté. */
export async function signedIn(overrides: Partial<typeof schema.users.$inferInsert> = {}) {
  const user = await createUser(overrides)
  const client = new ApiClient()
  await client.login(user.email)
  return { user, client }
}

export async function signedInMentor(profile: Partial<typeof schema.mentorProfiles.$inferInsert> = {}) {
  const user = await createMentor(profile)
  const client = new ApiClient()
  await client.login(user.email)
  return { user, client }
}

export async function signedInAdmin() {
  return signedIn({ isAdmin: true, status: 'installed', name: 'Admin Test' })
}

export async function getUser(id: string) {
  const [user] = await db.select().from(schema.users).where(eq(schema.users.id, id))
  return user
}

/** Message de motivation valide pour une demande de mentorat (100 caractères minimum). */
export const MENTORSHIP_MESSAGE = 'Bonjour, je viens d\'arriver à Lyon pour mon master et je cherche des conseils pour le logement et les démarches.'
