import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { mentorProfiles, users } from '~~/server/db/schema'
import { emailService } from '~~/server/utils/email'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'
import { defineAdminHandler } from '~~/server/utils/auth'

const bodySchema = z.object({ action: z.enum(['validate', 'refuse', 'pause', 'unpause']) })

const UPDATES = {
  validate: () => ({ isValidated: true, validatedAt: new Date() }),
  refuse: () => ({ isValidated: false, validatedAt: null }),
  pause: () => ({ isPaused: true }),
  unpause: () => ({ isPaused: false }),
} as const

export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const { action } = await validateBody(event, bodySchema)

  const [updated] = await db.update(mentorProfiles).set(UPDATES[action]()).where(eq(mentorProfiles.userId, id)).returning()
  if (!updated) throw httpError(404, 'Profil mentor introuvable.', 'NOT_FOUND')
  logger.info('admin.mentor_updated', { adminId: (event.context.adminUser as { id: string }).id, mentorId: id, action })

  if (action === 'validate' || action === 'refuse') {
    const [user] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, id)).limit(1)
    if (user) {
      void (action === 'validate'
        ? emailService.sendMentorRequestConfirmedEmail(user.email, user.name)
        : emailService.sendMentorRequestRefusedEmail(user.email, user.name))
    }
  }

  return { data: updated }
})
