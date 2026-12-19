import { getQuery } from 'h3'
import { requireAdmin } from '~~/server/utils/auth'
import { httpError } from '~~/server/utils/http'
import { uploadFile } from '~~/server/utils/s3'
import { detectDocumentType, MAX_DOCUMENT_BYTES, readUploadedFile, resolveUploadFolder } from '~~/server/utils/upload'

/**
 * Envoi de document (PDF, docx, xlsx, pptx ≤ 10 Mo), réservé aux administrateurs.
 * Les documents sont toujours servis en téléchargement (`Content-Disposition: attachment`), jamais affichés.
 */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const folder = resolveUploadFolder(getQuery(event).folder ?? 'documents', 'document', true)

  const file = await readUploadedFile(event, MAX_DOCUMENT_BYTES)
  const type = detectDocumentType(file.data, file.filename)
  if (!type) throw httpError(415, 'Format non accepté. Formats autorisés : PDF, Word, Excel, PowerPoint.', 'UNSUPPORTED_MEDIA_TYPE')

  const url = await uploadFile(file.data, { folder, ...type, downloadName: file.filename })
  return { data: { url, name: file.filename } }
})
