import { and, eq, isNotNull, isNull } from 'drizzle-orm'
import { db } from '../db'
import { newsletterSubscribers, users } from '../db/schema'

export interface NewsletterRecipient {
  id: string
  firstName: string | null
  lastName?: string | null
  email: string
  source: string | null
  createdAt: Date | null
}

/**
 * Audience de la newsletter : abonnés externes (formulaire public) et membres actifs
 * qui n'ont pas désactivé les emails. Dédoublonnée par adresse.
 */
export async function newsletterAudience(): Promise<NewsletterRecipient[]> {
  const [members, external] = await Promise.all([
    db.select({ id: users.id, firstName: users.name, email: users.email, source: users.status, createdAt: users.createdAt })
      .from(users)
      // Adresse confirmée uniquement : un compte peut avoir été créé avec l'adresse de quelqu'un d'autre.
      .where(and(eq(users.isAdmin, false), eq(users.notifEmail, true), isNotNull(users.emailVerifiedAt), isNull(users.deletedAt), isNull(users.suspendedAt))),
    db.select({
      id: newsletterSubscribers.id,
      firstName: newsletterSubscribers.firstName,
      lastName: newsletterSubscribers.lastName,
      email: newsletterSubscribers.email,
      source: newsletterSubscribers.source,
      createdAt: newsletterSubscribers.createdAt,
    }).from(newsletterSubscribers),
  ])

  const byEmail = new Map<string, NewsletterRecipient>()
  for (const recipient of [...members, ...external]) {
    const key = recipient.email.toLowerCase()
    if (!byEmail.has(key)) byEmail.set(key, recipient)
  }
  return [...byEmail.values()].sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
}
