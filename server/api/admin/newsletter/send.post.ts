import { z } from 'zod'
import { emailService } from '~~/server/utils/email'
import { httpError, validateBody } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { newsletterAudience } from '~~/server/utils/newsletter'
import { acquireLock } from '~~/server/utils/redis'
import { recordAudit } from '~~/server/utils/audit'
import { sanitizeRichHtml } from '~~/server/utils/sanitize'
import { defineAdminHandler } from '~~/server/utils/auth'

const bodySchema = z.object({
  subject: z.string().trim().min(3, 'Objet trop court.').max(200),
  html: z.string().min(1).max(500_000),
  /** Sélection facultative : seules les adresses présentes dans l'audience sont retenues. */
  recipientEmails: z.array(z.string().trim().toLowerCase().email()).max(50_000).optional(),
})

export default defineAdminHandler(async (event) => {
  const { subject, html, recipientEmails } = await validateBody(event, bodySchema)
  const adminId = (event.context.adminUser as { id: string }).id

  const contentHtml = sanitizeRichHtml(html)
  if (!contentHtml.replace(/<[^>]*>/g, '').trim() && !contentHtml.includes('<img')) {
    throw httpError(400, 'Le contenu de la newsletter est vide.')
  }

  const audience = await newsletterAudience()
  const selected = recipientEmails ? new Set(recipientEmails) : null
  const emails = audience.map(recipient => recipient.email.toLowerCase()).filter(email => !selected || selected.has(email))
  if (emails.length === 0) throw httpError(400, 'Aucun destinataire.')

  // Un seul envoi à la fois (double clic, deux administrateurs) ; envoi en arrière-plan par lots de 100.
  const release = await acquireLock('newsletter-send', 60 * 60)
  if (!release) throw httpError(409, 'Un envoi de newsletter est déjà en cours.', 'CONFLICT')

  // Envoi de masse, irréversible : tracé au journal d'audit (objet et nombre de destinataires, jamais les adresses).
  await recordAudit({ actorId: adminId, action: 'admin.newsletter_sent', targetType: 'newsletter', metadata: { subject, recipients: emails.length } })

  void emailService.sendNewsletter(emails, subject, contentHtml)
    .then(async (result) => {
      logger.info('newsletter.sent', { adminId, ...result })
      if (result.failed > 0) {
        await emailService.sendAdminAlert('Newsletter : envoi incomplet', `« ${subject} » : ${result.sent} envoyés, ${result.failed} en échec. Consultez les journaux.`)
      }
    })
    .catch(error => logger.error('newsletter.send_failed', { error, adminId }))
    .finally(release)

  return { success: true, message: `Envoi de la newsletter en cours à ${emails.length} destinataire(s).` }
})
