import { and, eq, inArray, isNull } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'
import type { AuthUser } from './auth'
import { emailService } from './email'
import { logger } from './logger'

/** Catégories proposées par l'interface (app/pages/forum/index.vue). */
export const FORUM_CATEGORIES = [
  'Général',
  'Logement',
  'Études',
  'Emploi & Stages',
  'Démarches Administratives',
  'Vie Quotidienne',
  'Événements',
] as const

/** Champs jamais renvoyés au public : l'identité des signaleurs et les motifs restent réservés à la modération. */
export const PUBLIC_PROJECTION = { reports: 0 } as const

export function canManage(user: AuthUser | null, authorId: string): boolean {
  return Boolean(user && (user.isAdmin || user.id === authorId))
}

/** Contenu masqué (signalé) : visible seulement par son auteur et les administrateurs. */
export function canSeeHidden(user: AuthUser | null, authorId: string): boolean {
  return canManage(user, authorId)
}

const normalizeName = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '').toLowerCase()

/**
 * Notifications d'une nouvelle réponse : auteur de la discussion et personnes mentionnées (@Prénom ou @PrénomNom).
 * Les mentions ne visent que les participants de la discussion, pour qu'on ne puisse pas envoyer d'email
 * à n'importe quel membre. Les préférences (notifEmail) et les comptes suspendus ou supprimés sont respectés.
 */
export async function notifyForumReply(params: {
  thread: { id: string, title: string, authorId: string, authorName: string }
  participants: Array<{ authorId: string, authorName: string }>
  replyAuthor: { id: string, name: string }
  content: string
}): Promise<void> {
  const { thread, participants, replyAuthor, content } = params
  const replyRecipients = new Set<string>()
  const mentionRecipients = new Set<string>()

  if (thread.authorId !== replyAuthor.id) replyRecipients.add(thread.authorId)

  const tokens = [...content.matchAll(/@([\p{L}\p{N}_-]{2,40})/gu)].map(match => normalizeName(match[1] ?? '')).slice(0, 5)
  if (tokens.length > 0) {
    const people = [{ authorId: thread.authorId, authorName: thread.authorName }, ...participants]
    for (const person of people) {
      if (person.authorId === replyAuthor.id) continue
      const full = normalizeName(person.authorName)
      const first = normalizeName(person.authorName.split(/\s+/)[0] ?? '')
      if (tokens.some(token => token === full || token === first)) mentionRecipients.add(person.authorId)
    }
  }

  const ids = [...new Set([...replyRecipients, ...mentionRecipients])]
  if (ids.length === 0) return

  try {
    const recipients = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(and(inArray(users.id, ids), eq(users.notifEmail, true), isNull(users.deletedAt), isNull(users.suspendedAt)))

    await Promise.all(recipients.map(recipient => mentionRecipients.has(recipient.id) && !replyRecipients.has(recipient.id)
      ? emailService.sendForumMention(recipient.email, thread.title, replyAuthor.name, thread.id)
      : emailService.sendForumReply(recipient.email, thread.title, replyAuthor.name, thread.id)))
  }
  catch (error) {
    logger.error('forum.notification_failed', { error, threadId: thread.id })
  }
}
