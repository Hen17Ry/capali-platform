import { pgTable, uuid, jsonb, boolean, timestamp, pgEnum, index } from 'drizzle-orm/pg-core'
import { users } from './users'

/** Types de notification (cahier des charges §4.4 : mentorat, forum, événements, administration). */
export const notifTypeEnum = pgEnum('notif_type', [
  'mentorship_request', 'mentorship_accepted', 'mentorship_refused',
  'forum_reply', 'new_event', 'admin_message',
  'mentorship_cancelled', 'mentorship_expired', 'mentorship_closed', 'mentor_application',
  'forum_mention', 'forum_moderation', 'event_reminder', 'account_security', 'new_message',
])

export const notifications = pgTable('notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  type: notifTypeEnum('type').notNull(),
  payload: jsonb('payload'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, table => [
  index('notifications_user_created_idx').on(table.userId, table.createdAt),
])