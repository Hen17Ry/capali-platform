import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { newsletterSubscribers, users } from '~~/server/db/schema'
import { httpError } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { verifySignedToken } from '~~/server/utils/tokens'

const inputSchema = z.object({
  kind: z.enum(['newsletter', 'alerts']),
  token: z.string().min(10).max(1000),
})

/**
 * Désinscription en un clic (lien des emails et en-tête List-Unsubscribe, RFC 8058).
 * Le jeton signé suffit : aucune connexion n'est demandée.
 */
export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const body = await readBody(event).catch(() => null)
  const parsed = inputSchema.safeParse({
    kind: query.kind ?? body?.kind,
    token: query.token ?? body?.token,
  })
  if (!parsed.success) throw httpError(400, 'Lien de désinscription invalide.')

  const { kind, token } = parsed.data
  const subject = verifySignedToken(`unsubscribe:${kind}`, token)
  if (!subject) throw httpError(400, 'Lien de désinscription invalide.')

  if (kind === 'newsletter') {
    const email = subject.toLowerCase()
    await db.delete(newsletterSubscribers).where(eq(newsletterSubscribers.email, email))
    await db.update(users).set({ notifEmail: false }).where(eq(users.email, email))
  }
  else {
    await db.update(users).set({ notifEmail: false }).where(eq(users.id, subject))
  }

  logger.info('newsletter.unsubscribed', { kind })
  return { success: true, message: 'Vous ne recevrez plus ces emails.' }
})
