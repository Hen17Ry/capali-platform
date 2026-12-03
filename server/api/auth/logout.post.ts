import { clearSessionCookie, deleteSession, getSessionIdFromEvent } from '~~/server/utils/session'

export default defineEventHandler(async (event) => {
  const sessionId = getSessionIdFromEvent(event)
  if (sessionId) await deleteSession(sessionId)
  clearSessionCookie(event)
  return { data: { message: 'Déconnecté avec succès.' } }
})
