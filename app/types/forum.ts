/** Message du forum tel que renvoyé par GET /api/forum/threads/:id. */
export interface ForumPostView {
  _id: string
  parentId?: string | null
  content: string
  authorId: string
  authorName: string
  isHidden?: boolean
  createdAt: string
  updatedAt: string
}
