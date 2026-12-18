import { defineAdminHandler } from '~~/server/utils/auth'
import { kickEmailOutbox, retryOutboxEmail } from '~~/server/utils/emailOutbox'
import { httpError, idParamSchema, validateParams } from '~~/server/utils/http'
import { logger } from '~~/server/utils/logger'

/** Remet en file un email en échec, après correction de la cause (domaine, clé Resend, adresse…). */
export default defineAdminHandler(async (event, admin) => {
  const { id } = validateParams(event, idParamSchema)
  if (!(await retryOutboxEmail(id))) throw httpError(409, 'Cet email n\'est pas en échec.', 'CONFLICT')
  logger.info('admin.email_retry', { adminId: admin.id, outboxId: id })
  kickEmailOutbox()
  return { success: true }
})
