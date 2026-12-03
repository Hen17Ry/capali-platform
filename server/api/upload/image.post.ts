import { getQuery } from 'h3'
import { requireUser } from '~~/server/utils/auth'
import { httpError } from '~~/server/utils/http'
import { checkRateLimit } from '~~/server/utils/rateLimit'
import { uploadFile } from '~~/server/utils/s3'
import { detectImageType, MAX_IMAGE_BYTES, readUploadedFile, resolveUploadFolder } from '~~/server/utils/upload'

/** Envoi d'image (JPEG, PNG, WebP ≤ 5 Mo) par un utilisateur connecté, dans un dossier autorisé. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const folder = resolveUploadFolder(getQuery(event).folder, 'image', user.isAdmin)
  await checkRateLimit(event, 'upload', { windowSeconds: 600, maxRequests: user.isAdmin ? 200 : 30, key: user.id })

  const file = await readUploadedFile(event, MAX_IMAGE_BYTES)
  const type = detectImageType(file.data)
  if (!type) throw httpError(415, 'Format non accepté. Formats autorisés : JPEG, PNG, WebP.', 'UNSUPPORTED_MEDIA_TYPE')

  const url = await uploadFile(file.data, { folder, ...type })
  return { data: { url } }
})
