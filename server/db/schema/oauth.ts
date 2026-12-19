import { pgTable, uuid, varchar, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core'
import { users } from './users'

/**
 * Comptes externes associés (Google). `providerAccountId` est l'identifiant stable du fournisseur (`sub` Google), jamais
 * l'adresse email. Un compte Google ne peut être associé qu'à un seul compte CAP ALI, et un compte CAP ALI à un seul
 * compte Google. Aucun jeton du fournisseur n'est conservé (`accessToken` et `refreshToken` restent vides) : CAP ALI
 * n'appelle aucune API Google au nom du membre. Voir docs/qa/GOOGLE_OAUTH.md.
 */
export const oauthAccounts = pgTable('oauth_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  provider: varchar('provider', { length: 50 }).notNull(),
  providerAccountId: varchar('provider_account_id', { length: 255 }).notNull(),
  /** Adresse du compte Google au moment de l'association (affichage dans le profil uniquement). */
  email: varchar('email', { length: 255 }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, table => [
  uniqueIndex('oauth_accounts_provider_account_unique').on(table.provider, table.providerAccountId),
  uniqueIndex('oauth_accounts_user_provider_unique').on(table.userId, table.provider),
])
