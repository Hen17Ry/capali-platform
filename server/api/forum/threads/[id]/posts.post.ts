import { z } from 'zod'
import { ForumPost } from '~~/server/models/ForumPost'
import { ForumThread } from '~~/server/models/ForumThread'
import { requireUser } from '~~/server/utils/auth'
import { notifyForumReply } from '~~/server/utils/forum'
import { httpError, objectIdParamSchema, objectIdSchema, validateBody, validateParams } from '~~/server/utils/http'
import { requireMongo } from '~~/server/utils/mongo'
import { checkRateLimit } from '~~/server/utils/rateLimit'

const postSchema = z.object({
  content: z.string().trim().min(2, 'Le message est trop court.').max(5000, 'Le message est trop long (5 000 caractères maximum).'),
  /** Réponse à une réponse : un seul niveau d'imbrication (cahier des charges §4.4). */
  parentId: objectIdSchema.optional(),
})

export default defineEventHandler(async (event) => {
  const user = await requireUser(event, { verified: true })
  const { id: threadId } = validateParams(event, objectIdParamSchema)
  await checkRateLimit(event, 'forum-post', { windowSeconds: 600, maxRequests: 20, key: user.id })
  const { content, parentId } = await validateBody(event, postSchema)
  await requireMongo()

  const thread = await ForumThread.findById(threadId, { title: 1, authorId: 1, authorName: 1, isClosed: 1, isHidden: 1 }).lean()
  if (!thread || (thread.isHidden && !user.isAdmin && thread.authorId !== user.id)) {
    throw httpError(404, 'Discussion introuvable.', 'NOT_FOUND')
  }
  if (thread.isClosed) throw httpError(403, 'Cette discussion est fermée.', 'FORBIDDEN')
  if (parentId) {
    // Le parent doit être une réponse visible de cette discussion, elle-même de premier niveau.
    const parent = await ForumPost.findOne({ _id: parentId, threadId, isHidden: { $ne: true } }, { parentId: 1 }).lean()
    if (!parent) throw httpError(404, 'Réponse introuvable.', 'NOT_FOUND')
    if (parent.parentId) throw httpError(400, 'On ne peut répondre qu\'à une réponse de premier niveau.', 'BAD_REQUEST')
  }

  const post = await ForumPost.create({ threadId, content, authorId: user.id, authorName: user.name, parentId: parentId ?? null })
  await ForumThread.updateOne({ _id: threadId }, { $inc: { replyCount: 1 }, $set: { lastActivityAt: new Date() } })

  const participants = await ForumPost.find({ threadId, isHidden: { $ne: true } }, { authorId: 1, authorName: 1, _id: 0 }).limit(200).lean()
  void notifyForumReply({
    thread: { id: threadId, title: thread.title, authorId: thread.authorId, authorName: thread.authorName },
    participants,
    replyAuthor: { id: user.id, name: user.name },
    content,
  })

  const { reports: _reports, ...publicPost } = post.toObject()
  return { data: publicPost }
})
