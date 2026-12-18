import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { db } from '~~/server/db'
import { users } from '~~/server/db/schema'
import { recordAudit } from '~~/server/utils/audit'
import { defineAdminHandler } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { httpError, idParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { createNotification } from '~~/server/utils/notifications'

const bodySchema = z.object({
  message: z.string().trim().min(10, 'Le message d\'avertissement doit contenir au moins 10 caractères.').max(1000),
})

/** Avertissement adressé à un membre (scénario 3.4 du cahier des charges) : email, notification et journal d'audit. */
export default defineAdminHandler(async (event) => {
  const { id } = validateParams(event, idParamSchema)
  const { message } = await validateBody(event, bodySchema)
  const adminId = (event.context.adminUser as { id: string }).id

  const [member] = await db.select({ name: users.name, email: users.email, deletedAt: users.deletedAt }).from(users).where(eq(users.id, id)).limit(1)
  if (!member || member.deletedAt) throw httpError(404, 'Utilisateur introuvable.', 'NOT_FOUND')

  void emailService.sendMemberWarning(member.email, member.name, message)
  void createNotification(id, 'admin_message', { link: '/conditions-utilisation', params: { kind: 'warning' } })
  // Le texte de l'avertissement n'est pas copié dans le journal : il reste dans la boîte du membre.
  await recordAudit({ actorId: adminId, action: 'admin.user_warned', targetType: 'user', targetId: id })
  return { success: true, message: 'Avertissement envoyé.' }
})
