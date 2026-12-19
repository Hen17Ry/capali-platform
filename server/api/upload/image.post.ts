import { getQuery } from 'h3'
import { requireUser } from '~~/server/utils/auth'
import { httpError } from '~~/server/utils/http'
import { hasAcceptedMentorship } from '~~/server/utils/mentorship'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { uploadFile } from '~~/server/utils/s3'
import { detectImageType, MAX_IMAGE_BYTES, readUploadedFile, resolveUploadFolder } from '~~/server/utils/upload'

/**
 * Envoi d'image (JPEG, PNG, WebP ≤ 5 Mo) par un utilisateur connecté, dans un dossier autorisé.
 * Le bucket est public : la messagerie exige une adresse confirmée et une mise en relation acceptée, la photo de profil
 * une adresse confirmée (décision PD-09 : avant confirmation, avatar par défaut avec les initiales), et les membres ont
 * un quota quotidien (les fichiers jamais utilisés sont repris par ops/storage-gc.mjs).
 */
export default defineEventHandler(async (event) => {
  const folder = getQuery(event).folder
  const user = await requireUser(event, { verified: folder === 'messages' || folder === 'avatars' })
  const destination = resolveUploadFolder(folder, 'image', user.isAdmin)
  if (destination === 'messages' && !user.isAdmin && !(await hasAcceptedMentorship(user.id))) {
    throw httpError(403, 'L\'envoi d\'images est réservé aux conversations de mentorat en cours.', 'FORBIDDEN')
  }
  await checkRateLimit(event, 'upload', { windowSeconds: 600, maxRequests: user.isAdmin ? 200 : 30, key: user.id })
  if (!user.isAdmin) await checkRateLimit(event, 'upload-daily', { windowSeconds: 24 * 3600, maxRequests: 60, key: user.id })

  const file = await readUploadedFile(event, MAX_IMAGE_BYTES)
  const type = detectImageType(file.data)
  if (!type) throw httpError(415, 'Format non accepté. Formats autorisés : JPEG, PNG, WebP.', 'UNSUPPORTED_MEDIA_TYPE')

  const url = await uploadFile(file.data, { folder: destination, ...type })
  return { data: { url } }
})
