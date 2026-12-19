import { pgTable, uuid, varchar, integer, boolean, timestamp, text, pgEnum, jsonb } from 'drizzle-orm/pg-core'
import { users } from './users'

/**
 * Examen d'une candidature mentor par l'équipe (cahier des charges §4.5) : en attente, validée, refusée, ou compléments
 * demandés. `isValidated` reste l'indicateur de visibilité ; `reviewStatus` garde la décision et son historique récent.
 */
export const mentorReviewStatusEnum = pgEnum('mentor_review_status', ['pending', 'validated', 'refused', 'info_requested'])

export const mentorProfiles = pgTable('mentor_profiles', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  cityInFrance: varchar('city_in_france', { length: 100 }),
  availableHoursMonth: integer('available_hours_month'),
  maxMentees: integer('max_mentees').notNull().default(2),
  acceptsRemote: boolean('accepts_remote').notNull().default(true),
  acceptsInperson: boolean('accepts_inperson').notNull().default(false),
  // New enriched fields
  helpTopics: jsonb('help_topics').$type<string[]>().default([]),      // ['logement', 'etudes', 'emploi', ...]
  motivation: text('motivation'),                                       // Why they want to mentor
  yearsInFrance: integer('years_in_france'),                            // Seniority indicator
  yearsExperience: integer('years_experience'),                         // Professional experience
  currentProfession: varchar('current_profession', { length: 255 }),    // e.g. 'Software Engineer'
  languages: jsonb('languages').$type<string[]>().default([]),          // ['français', 'anglais', 'fon', ...]
  linkedinUrl: varchar('linkedin_url', { length: 500 }),                // Professional profile
  presentation: text('presentation'),                                   // About me
  experiences: jsonb('experiences').$type<Array<{
    title: string,
    company: string,
    startDate: string,
    endDate?: string,
    current: boolean,
    description?: string
  }>>().default([]), // CV journey
  isValidated: boolean('is_validated').notNull().default(false),
  isPaused: boolean('is_paused').notNull().default(false),
  validatedAt: timestamp('validated_at'),
  reviewStatus: mentorReviewStatusEnum('review_status').notNull().default('pending'),
  /** Motif du refus ou compléments demandés, visible par le candidat. */
  reviewNote: text('review_note'),
  reviewedAt: timestamp('reviewed_at'),
  reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
})

export const mentorshipStatusEnum = pgEnum('mentorship_status', [
  'pending', 'accepted', 'refused', 'cancelled', 'closed',
])


export const mentorshipRequests = pgTable('mentorship_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  menteeId: uuid('mentee_id').notNull().references(() => users.id),
  mentorId: uuid('mentor_id').notNull().references(() => users.id),
  status: mentorshipStatusEnum('status').notNull().default('pending'),
  message: text('message').notNull(),
  mentorNote: text('mentor_note'),
  expiresAt: timestamp('expires_at').notNull(),
  /** Date de la mise en relation (acceptation par le mentor) : début de la relation et statistiques mensuelles. */
  acceptedAt: timestamp('accepted_at'),
  /** Clôture d'une relation acceptée, par le mentor, le mentoré ou un administrateur (cahier des charges §4.2). */
  closedAt: timestamp('closed_at'),
  closedBy: uuid('closed_by').references(() => users.id, { onDelete: 'set null' }),
  closeReason: text('close_reason'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
})