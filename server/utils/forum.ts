import { and, eq, inArray, isNull } from 'drizzle-orm'
import { db } from '../db'
import { users } from '../db/schema'
import type { AuthUser } from './auth'
import { emailService } from './email'
import { logger } from './logger'
import { createNotification } from './notifications'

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

const normalizeName = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '').toLowerCase()

/** Nombre maximal de mentions prises en compte par message (pas d'envoi en masse par une seule réponse). */
export const MAX_MENTIONS_PER_POST = 5

/**
 * Personnes à prévenir pour une réponse : l'auteur de la discussion (réponse) et les participants mentionnés
 * (`@Prénom` ou `@PrénomNom`, sans tenir compte des accents ni de la casse). Seuls les participants de la discussion
 * peuvent être mentionnés, jamais l'auteur de la réponse lui-même.
 */
export function forumReplyRecipients(params: {
  thread: { authorId: string, authorName: string }
  participants: Array<{ authorId: string, authorName: string }>
  replyAuthorId: string
  content: string
}): { replyRecipients: Set<string>, mentionRecipients: Set<string> } {
  const { thread, participants, replyAuthorId, content } = params
  const replyRecipients = new Set<string>()
  const mentionRecipients = new Set<string>()

  if (thread.authorId !== replyAuthorId) replyRecipients.add(thread.authorId)

  const tokens = [...content.matchAll(/@([\p{L}\p{N}_-]{2,40})/gu)].map(match => normalizeName(match[1] ?? '')).slice(0, MAX_MENTIONS_PER_POST)
  if (tokens.length > 0) {
    const people = [{ authorId: thread.authorId, authorName: thread.authorName }, ...participants]
    for (const person of people) {
      if (person.authorId === replyAuthorId) continue
      const full = normalizeName(person.authorName)
      const first = normalizeName(person.authorName.split(/\s+/)[0] ?? '')
      if (tokens.some(token => token === full || token === first)) mentionRecipients.add(person.authorId)
    }
  }
  return { replyRecipients, mentionRecipients }
}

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
  const { replyRecipients, mentionRecipients } = forumReplyRecipients({ thread, participants, replyAuthorId: replyAuthor.id, content })

  const ids = [...new Set([...replyRecipients, ...mentionRecipients])]
  if (ids.length === 0) return

  // Cloche, une notification par personne, comme pour les emails : l'auteur de la discussion reçoit l'avis de réponse
  // (même s'il est aussi mentionné), les autres participants mentionnés l'avis de mention. Préférences et comptes
  // suspendus ou supprimés : filtrés par createNotification.
  const payload = { link: `/forum/${thread.id}`, params: { name: replyAuthor.name.slice(0, 80), title: thread.title.slice(0, 120) } }
  const mentionedOnly = [...mentionRecipients].filter(id => !replyRecipients.has(id))
  await Promise.all([
    replyRecipients.size > 0 ? createNotification([...replyRecipients], 'forum_reply', payload) : 0,
    mentionedOnly.length > 0 ? createNotification(mentionedOnly, 'forum_mention', payload) : 0,
  ])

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
