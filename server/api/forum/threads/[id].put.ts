import { z } from 'zod'
import { ForumThread } from '~~/server/models/ForumThread'
import { requireUser } from '~~/server/utils/auth'
import { canManage, PUBLIC_PROJECTION } from '~~/server/utils/forum'
import { httpError, objectIdParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'

const editSchema = z.object({
  title: z.string().trim().min(5, 'Le titre doit contenir au moins 5 caractères.').max(150),
  content: z.string().trim().min(10, 'Le message doit contenir au moins 10 caractères.').max(10_000),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, objectIdParamSchema)
  const { title, content } = await validateBody(event, editSchema)
  await requireMongo()

  const thread = await ForumThread.findById(id, { authorId: 1, isClosed: 1 }).lean()
  if (!thread) throw httpError(404, 'Discussion introuvable.', 'NOT_FOUND')
  if (!canManage(user, thread.authorId)) throw httpError(403, 'Vous ne pouvez modifier que vos propres discussions.', 'FORBIDDEN')
  // Discussion fermée par l'équipe : figée, sauf pour les administrateurs.
  if (thread.isClosed && !user.isAdmin) throw httpError(403, 'Cette discussion est fermée : elle ne peut plus être modifiée.', 'FORBIDDEN')

  const updated = await ForumThread.findByIdAndUpdate(id, { $set: { title, content } }, { returnDocument: 'after', projection: PUBLIC_PROJECTION }).lean()
  return { data: updated }
})
