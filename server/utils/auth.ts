import { eq } from 'drizzle-orm'
import { defineEventHandler, type H3Event } from 'h3'
import { db } from '../db'
import { users } from '../db/schema'
import { httpError } from './http'
import { deleteSession, getRedisSession, getSessionIdFromEvent } from './session'

export interface AuthUser {
  id: string
  email: string
  name: string
  status: 'predeparture' | 'newcomer' | 'installed' | 'mentor'
  isAdmin: boolean
  avatarUrl: string | null
  emailVerifiedAt: Date | null
  sessionId: string
}

const AUTH_CONTEXT_KEY = 'authUser'

/**
 * Utilisateur connecté, relu en base à chaque requête : une suspension, une suppression ou un retrait des droits
 * administrateur prennent effet immédiatement, même sur une session ouverte avant le changement.
 * Le résultat est mis en cache sur l'événement pour la durée de la requête.
 */
export async function getAuthUser(event: H3Event): Promise<AuthUser | null> {
  if (AUTH_CONTEXT_KEY in event.context) return event.context[AUTH_CONTEXT_KEY] as AuthUser | null

  let authUser: AuthUser | null = null
  const sessionId = getSessionIdFromEvent(event)
  const session = sessionId ? await getRedisSession(sessionId) : null

  if (sessionId && session) {
    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        status: users.status,
        isAdmin: users.isAdmin,
        avatarUrl: users.avatarUrl,
        emailVerifiedAt: users.emailVerifiedAt,
        suspendedAt: users.suspendedAt,
        deletedAt: users.deletedAt,
      })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1)

    if (user && !user.suspendedAt && !user.deletedAt) {
      const { suspendedAt: _s, deletedAt: _d, ...rest } = user
      authUser = { ...rest, sessionId }
    } else {
      await deleteSession(sessionId)
    }
  }

  event.context[AUTH_CONTEXT_KEY] = authUser
  return authUser
}

export async function requireUser(
  event: H3Event,
  options: { verified?: boolean } = {}
): Promise<AuthUser> {
  const user = await getAuthUser(event)
  if (!user) throw httpError(401, 'Vous devez être connecté.', 'UNAUTHORIZED')
  if (options.verified && !user.emailVerifiedAt) {
    throw httpError(
      403,
      'Confirmez votre adresse email pour utiliser cette fonctionnalité.',
      'EMAIL_NOT_VERIFIED'
    )
  }
  return user
}

export async function requireAdmin(event: H3Event): Promise<AuthUser> {
  const user = await requireUser(event)
  if (!user.isAdmin) throw httpError(403, 'Accès réservé aux administrateurs.', 'FORBIDDEN')
  return user
}

/**
 * Route d'administration : les droits sont vérifiés dans la route elle-même, en plus de server/middleware/admin.ts
 * (défense en profondeur : une erreur sur le chemin dans le middleware ne suffit plus à ouvrir la route).
 * Le résultat de `requireAdmin` est mis en cache sur la requête : la double vérification ne coûte rien.
 */
export function defineAdminHandler<T>(
  handler: (event: H3Event, admin: AuthUser) => T | Promise<T>
) {
  return defineEventHandler(async (event) => {
    const admin = await requireAdmin(event)
    event.context.adminUser = { id: admin.id }
    return handler(event, admin)
  })
}
