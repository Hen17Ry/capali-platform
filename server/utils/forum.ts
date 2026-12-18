import { and, eq, inArray, isNull } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'
import type { AuthUser } from './auth'
import { emailService } from './email'
import { logger } from './logger'

/**
 * Catégories du forum = thématiques des ressources (cahier des charges §4.4 : « mêmes thèmes que les ressources »),
 * plus « général » pour les questions qui ne relèvent d'aucun thème (écart documenté, PD-12). Codes stables, libellés
 * traduits par l'interface.
 */
export const FORUM_CATEGORIES = [
  'general', 'logement', 'banque', 'etudes', 'emploi', 'vie_quotidienne', 'sante', 'orientation', 'droits',
] as const
export type ForumCategory = (typeof FORUM_CATEGORIES)[number]

/** Anciennes catégories enregistrées en toutes lettres : lues comme le thème correspondant, sans réécrire les données. */
export const LEGACY_FORUM_CATEGORIES: Record<string, ForumCategory> = {
  'Général': 'general',
  'Logement': 'logement',
  'Études': 'etudes',
  'Emploi & Stages': 'emploi',
  'Démarches Administratives': 'droits',
  'Vie Quotidienne': 'vie_quotidienne',
  'Événements': 'general',
}

export function normalizeForumCategory(value: string | undefined | null): ForumCategory {
  if (value && (FORUM_CATEGORIES as readonly string[]).includes(value)) return value as ForumCategory
  return (value && LEGACY_FORUM_CATEGORIES[value]) || 'general'
}

/** Valeurs stockées correspondant à un thème : le code et les anciens libellés qui y mènent. */
export function storedCategoriesFor(category: ForumCategory): string[] {
  return [category, ...Object.entries(LEGACY_FORUM_CATEGORIES).filter(([, code]) => code === category).map(([label]) => label)]
}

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
