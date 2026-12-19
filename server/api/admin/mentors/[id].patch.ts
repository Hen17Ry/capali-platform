import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, users } from '~~/server/db/schema'
import { recordAudit } from '~~/server/utils/audit'
import { defineAdminHandler } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { createNotification } from '~~/server/utils/notifications'

/**
 * Décisions de l'équipe sur un profil mentor (cahier des charges §4.5) : valider, refuser (motif facultatif), demander
 * des compléments (message obligatoire), mettre en pause ou réactiver. Chaque décision est journalisée.
 */
const bodySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('validate') }),
  z.object({ action: z.literal('refuse'), note: z.string().trim().max(1000).optional() }),
  z.object({ action: z.literal('request_info'), note: z.string().trim().min(10, 'Précisez les informations attendues (10 caractères minimum).').max(1000) }),
  z.object({ action: z.literal('pause') }),
  z.object({ action: z.literal('unpause') }),
])

export default defineAdminHandler(async (event) => {
  const admin = event.context.adminUser as { id: string }
  const { id } = validateParams(event, idParamSchema)
  const body = await validateBody(event, bodySchema)
  const now = new Date()
  const note = 'note' in body ? body.note || null : null

  const updates = {
    validate: { isValidated: true, validatedAt: now, reviewStatus: 'validated' as const, reviewNote: null, reviewedAt: now, reviewedBy: admin.id },
    refuse: { isValidated: false, validatedAt: null, reviewStatus: 'refused' as const, reviewNote: note, reviewedAt: now, reviewedBy: admin.id },
    request_info: { isValidated: false, reviewStatus: 'info_requested' as const, reviewNote: note, reviewedAt: now, reviewedBy: admin.id },
    pause: { isPaused: true },
    unpause: { isPaused: false },
  }[body.action]

  const [updated] = await db.update(mentorProfiles).set(updates).where(eq(mentorProfiles.userId, id)).returning()
  if (!updated) throw httpError(404, 'Profil mentor introuvable.', 'NOT_FOUND')
  logger.info('admin.mentor_updated', { adminId: admin.id, mentorId: id, action: body.action })
  await recordAudit({ actorId: admin.id, action: `admin.mentor_${body.action}`, targetType: 'mentor', targetId: id })

  if (body.action === 'validate' || body.action === 'refuse' || body.action === 'request_info') {
    const [user] = await db.select({ name: users.name, email: users.email, deletedAt: users.deletedAt }).from(users).where(eq(users.id, id)).limit(1)
    if (user && !user.deletedAt) {
      if (body.action === 'validate') void emailService.sendMentorRequestConfirmedEmail(user.email, user.name)
      else if (body.action === 'refuse') void emailService.sendMentorRequestRefusedEmail(user.email, user.name, note)
      else void emailService.sendMentorInfoRequestedEmail(user.email, user.name, note ?? '')
      void createNotification(id, 'mentor_application', { link: '/dashboard/profile', params: { decision: body.action } })
    }
  }

  return { data: updated }
})
