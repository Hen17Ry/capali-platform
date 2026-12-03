import { z } from 'zod'
import { ForumPost } from '~~/server/models/ForumPost'
import { requireUser } from '~~/server/utils/auth'
import { canManage, PUBLIC_PROJECTION } from '~~/server/utils/forum'
import { httpError, objectIdParamSchema, validateBody, validateParams } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'

const editSchema = z.object({
  content: z.string().trim().min(2, 'Le message est trop court.').max(5000, 'Le message est trop long (5 000 caractères maximum).'),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { id } = validateParams(event, objectIdParamSchema)
  const { content } = await validateBody(event, editSchema)
  await requireMongo()

  const post = await ForumPost.findById(id, { authorId: 1 }).lean()
  if (!post) throw httpError(404, 'Réponse introuvable.', 'NOT_FOUND')
  if (!canManage(user, post.authorId)) throw httpError(403, 'Vous ne pouvez modifier que vos propres réponses.', 'FORBIDDEN')

  const updated = await ForumPost.findByIdAndUpdate(id, { $set: { content } }, { returnDocument: 'after', projection: PUBLIC_PROJECTION }).lean()
  return { data: updated }
})
