import { z } from 'zod'
import { db } from '~~/server/db'
import { newsletterSubscribers } from '~~/server/db/schema'
import { emailService } from '~~/server/utils/email'
import { emailSchema, validateBody } from '~~/server/utils/http'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const subscribeSchema = z.object({
  email: emailSchema,
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  source: z.string().trim().max(50).regex(/^[\w-]+$/).default('orientation_test'),
})

export default defineEventHandler(async (event) => {
  await checkRateLimit(event, 'newsletter-subscribe', { windowSeconds: 600, maxRequests: 5 })
  const { email, firstName, lastName, source } = await validateBody(event, subscribeSchema)

  const [inserted] = await db.insert(newsletterSubscribers)
    .values({ email, firstName: firstName || null, lastName: lastName || null, source })
    .onConflictDoNothing()
    .returning({ id: newsletterSubscribers.id })

  // Email de bienvenue (avec lien de désinscription) uniquement pour une nouvelle inscription.
  if (inserted) void emailService.sendNewsletterWelcome(email)

  // Réponse identique que l'adresse soit déjà inscrite ou non.
  return { success: true, message: 'Inscription enregistrée.' }
})
