import { z } from 'zod'
import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { requireUser } from '~~/server/utils/auth'
import { emailService } from '~~/server/utils/email'
import { httpError, objectIdSchema, validateBody } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const reportSchema = z.object({
  targetType: z.enum(['thread', 'post']),
  targetId: objectIdSchema,
  reason: z.string().trim().min(5, 'Précisez le motif (5 caractères minimum).').max(500),
})

/**
 * Signalement : le contenu est masqué immédiatement en attendant la décision d'un administrateur
 * (cahier des charges §4.4), et l'équipe est prévenue par email.
 */
export default defineEventHandler(async (event) => {
  // Un signalement masque le contenu : réservé aux adresses confirmées, comme la publication
  // (sinon des comptes jetables suffiraient à masquer tout le forum).
  const user = await requireUser(event, { verified: true })
  await checkRateLimit(event, 'forum-report', { windowSeconds: 3600, maxRequests: 10, key: user.id })
  const { targetType, targetId, reason } = await validateBody(event, reportSchema)
  await requireMongo()

  const report = { reporterId: user.id, reason, reportedAt: new Date() }
  // Un même membre ne peut signaler un contenu qu'une fois ; on ne signale pas son propre contenu.
  const filter = { _id: targetId, authorId: { $ne: user.id }, 'reports.reporterId': { $ne: user.id } }
  const update = { $push: { reports: report }, $set: { isHidden: true } }

  const result = targetType === 'thread'
    ? await ForumThread.updateOne(filter, update)
    : await ForumPost.updateOne(filter, update)

  if (result.matchedCount === 0) {
    const exists = targetType === 'thread'
      ? await ForumThread.exists({ _id: targetId })
      : await ForumPost.exists({ _id: targetId })
    if (!exists) throw httpError(404, 'Contenu introuvable.', 'NOT_FOUND')
    // Déjà signalé par ce membre, ou contenu de l'auteur lui-même : réponse identique, sans effet.
    return { success: true, message: 'Signalement envoyé à l\'équipe de modération.' }
  }

  void emailService.sendAdminAlert(
    'Nouveau signalement sur le forum',
    `Un ${targetType === 'thread' ? 'sujet' : 'message'} a été signalé et masqué en attendant votre décision. Motif : ${reason}`,
  )
  return { success: true, message: 'Signalement envoyé à l\'équipe de modération. Le contenu est masqué en attendant sa décision.' }
})
