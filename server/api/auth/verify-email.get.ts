import { z } from 'zod'
import { and, eq, isNull } from 'drizzle-orm'
import { sendRedirect } from 'h3'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { emailService } from '~~/server/utils/email'
import { readEmailVerificationToken } from '~~/server/utils/emailVerification'
import { validateQuery } from '~~/server/utils/http'

/** Lien reçu par email : confirme l'adresse puis redirige vers l'espace membre. */
export default defineEventHandler(async (event) => {
  const { token } = validateQuery(event, z.object({ token: z.string().max(500) }))
  const payload = readEmailVerificationToken(token)
  if (!payload) return sendRedirect(event, '/auth/login?verification=invalid', 302)

  const [user] = await db.update(users)
    .set({ emailVerifiedAt: new Date() })
    .where(and(
      eq(users.id, payload.userId),
      eq(users.email, payload.email),
      isNull(users.emailVerifiedAt),
      isNull(users.deletedAt),
    ))
    .returning({ email: users.email, name: users.name })

  // Premier passage : email de bienvenue (une seule fois, grâce à la condition ci-dessus).
  if (user) void emailService.sendWelcomeEmail(user.email, user.name)
  return sendRedirect(event, '/dashboard?verification=success', 302)
})
