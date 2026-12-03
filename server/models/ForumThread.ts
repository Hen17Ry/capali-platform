import mongoose from 'mongoose'

export interface ForumReport {
  reporterId: string
  reason: string
  reportedAt: Date
}

export interface ForumThreadDoc {
  title: string
  content: string
  authorId: string // users.id (PostgreSQL)
  authorName: string
  category: string
  tags: string[]
  isPinned: boolean
  isClosed: boolean
  /** Masqué dès le premier signalement, en attente de modération (cahier des charges §4.4). */
  isHidden: boolean
  viewCount: number
  replyCount: number
  reports: ForumReport[]
  lastActivityAt: Date
  createdAt: Date
  updatedAt: Date
}

const reportSchema = new mongoose.Schema<ForumReport>({
  reporterId: { type: String, required: true },
  reason: { type: String, required: true, maxlength: 500 },
  reportedAt: { type: Date, default: Date.now },
}, { _id: false })

const forumThreadSchema = new mongoose.Schema<ForumThreadDoc>({
  title: { type: String, required: true, maxlength: 200 },
  content: { type: String, required: true, maxlength: 10_000 },
  authorId: { type: String, required: true, index: true },
  authorName: { type: String, required: true },
  category: { type: String, required: true, default: 'Général' },
  tags: [{ type: String, maxlength: 30 }],
  isPinned: { type: Boolean, default: false },
  isClosed: { type: Boolean, default: false },
  isHidden: { type: Boolean, default: false },
  viewCount: { type: Number, default: 0 },
  replyCount: { type: Number, default: 0 },
  reports: [reportSchema],
  lastActivityAt: { type: Date, default: Date.now },
}, { timestamps: true })

forumThreadSchema.index({ isHidden: 1, isPinned: -1, lastActivityAt: -1 })
forumThreadSchema.index({ category: 1, lastActivityAt: -1 })

export const ForumThread = (mongoose.models.ForumThread as mongoose.Model<ForumThreadDoc> | undefined)
  ?? mongoose.model<ForumThreadDoc>('ForumThread', forumThreadSchema)
