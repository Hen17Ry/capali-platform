import mongoose from 'mongoose'

export interface MessageDoc {
  mentorshipId: string // mentorship_requests.id (PostgreSQL)
  senderId: string // users.id (PostgreSQL)
  content?: string
  type: 'text' | 'image'
  mediaUrl?: string
  isRead: boolean
  createdAt: Date
  updatedAt: Date
}

const messageSchema = new mongoose.Schema<MessageDoc>({
  mentorshipId: { type: String, required: true },
  senderId: { type: String, required: true },
  content: { type: String, maxlength: 5000 },
  type: { type: String, enum: ['text', 'image'], default: 'text' },
  mediaUrl: { type: String, maxlength: 500 },
  isRead: { type: Boolean, default: false },
}, { timestamps: true })

messageSchema.index({ mentorshipId: 1, createdAt: 1 })
messageSchema.index({ senderId: 1 })

export const Message = (mongoose.models.Message as mongoose.Model<MessageDoc> | undefined)
  ?? mongoose.model<MessageDoc>('Message', messageSchema)
