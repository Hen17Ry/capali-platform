import mongoose from 'mongoose'
import type { ForumReport } from './ForumThread'

export interface ForumPostDoc {
  threadId: mongoose.Types.ObjectId
  /** Réponse à une autre réponse (un seul niveau d'imbrication, cahier des charges §4.4). */
  parentId?: mongoose.Types.ObjectId | null
  content: string
  authorId: string // users.id (PostgreSQL)
  authorName: string
  /** Masqué dès le premier signalement, en attente de modération. */
  isHidden: boolean
  reports: ForumReport[]
  upvotes: string[]
  createdAt: Date
  updatedAt: Date
}

const forumPostSchema = new mongoose.Schema<ForumPostDoc>({
  threadId: { type: mongoose.Schema.Types.ObjectId, ref: 'ForumThread', required: true },
  parentId: { type: mongoose.Schema.Types.ObjectId, ref: 'ForumPost', default: null },
  content: { type: String, required: true, maxlength: 5000 },
  authorId: { type: String, required: true, index: true },
  authorName: { type: String, required: true },
  isHidden: { type: Boolean, default: false },
  reports: [{ reporterId: String, reason: String, reportedAt: { type: Date, default: Date.now }, _id: false }],
  upvotes: [{ type: String }],
}, { timestamps: true })

forumPostSchema.index({ threadId: 1, createdAt: 1 })

export const ForumPost = (mongoose.models.ForumPost as mongoose.Model<ForumPostDoc> | undefined)
  ?? mongoose.model<ForumPostDoc>('ForumPost', forumPostSchema)
