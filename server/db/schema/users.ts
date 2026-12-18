import { pgTable, uuid, varchar, boolean, timestamp, pgEnum } from 'drizzle-orm/pg-core'

export const userStatusEnum = pgEnum('user_status', [
  'predeparture',
  'newcomer',
  'installed',
  'mentor',
])

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }),
  name: varchar('name', { length: 100 }).notNull(),
  avatarUrl: varchar('avatar_url', { length: 500 }),
  countryOrigin: varchar('country_origin', { length: 100 }),
  cityCurrentFr: varchar('city_current_fr', { length: 100 }),
  status: userStatusEnum('status').notNull().default('predeparture'),
  domain: varchar('domain', { length: 100 }),
  bio: varchar('bio', { length: 280 }),
  isAdmin: boolean('is_admin').notNull().default(false),
  emailVerifiedAt: timestamp('email_verified_at'),
  notifEmail: boolean('notif_email').notNull().default(true),
  notifSummary: boolean('notif_summary').notNull().default(false),
  /** Notifications dans l'application (cloche), désactivables par le membre (cahier des charges §4.1). */
  notifInApp: boolean('notif_in_app').notNull().default(true),
  /** Langue de l'interface et des emails choisie par le membre (`fr` ou `en`). */
  locale: varchar('locale', { length: 5 }).notNull().default('fr'),
  /** WhatsApp facultatif, communiqué uniquement aux membres d'une mise en relation acceptée (cahier des charges §4.2). */
  whatsapp: varchar('whatsapp', { length: 30 }),
  resetPasswordToken: varchar('reset_password_token', { length: 255 }),
  resetPasswordExpires: timestamp('reset_password_expires'),
  /** Consentement aux CGU et à la politique de confidentialité (preuve RGPD). */
  termsAcceptedAt: timestamp('terms_accepted_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  /** Suspension par un administrateur (réversible), distincte de la suppression RGPD. */
  suspendedAt: timestamp('suspended_at'),
  /** Suppression du compte : les données personnelles sont anonymisées au même moment. */
  deletedAt: timestamp('deleted_at'),
})

export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert