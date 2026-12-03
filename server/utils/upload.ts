import { getRequestHeader, readMultipartFormData, type H3Event } from 'h3'
import { httpError } from './http'

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

export interface DetectedType {
  extension: string
  contentType: string
}

const startsWith = (data: Uint8Array, bytes: number[], offset = 0) =>
  bytes.every((byte, index) => data[offset + index] === byte)
const ascii = (text: string) => Array.from(text, char => char.charCodeAt(0))

/**
 * Détecte le type réel d'une image à partir de ses premiers octets (« magic bytes »).
 * Seuls JPEG, PNG et WebP sont acceptés (cahier des charges §8.3) : ni SVG (scripts), ni GIF.
 */
export function detectImageType(data: Uint8Array): DetectedType | null {
  if (startsWith(data, [0xFF, 0xD8, 0xFF])) return { extension: 'jpg', contentType: 'image/jpeg' }
  if (startsWith(data, [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return { extension: 'png', contentType: 'image/png' }
  if (startsWith(data, ascii('RIFF')) && startsWith(data, ascii('WEBP'), 8)) return { extension: 'webp', contentType: 'image/webp' }
  return null
}

const OFFICE_TYPES: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

/** Documents acceptés : PDF et fichiers Office (docx, xlsx, pptx), vérifiés par leur contenu. */
export function detectDocumentType(data: Uint8Array, filename: string): DetectedType | null {
  if (startsWith(data, ascii('%PDF-'))) return { extension: 'pdf', contentType: 'application/pdf' }
  const extension = filename.split('.').pop()?.toLowerCase() ?? ''
  if (startsWith(data, [0x50, 0x4B, 0x03, 0x04]) && OFFICE_TYPES[extension]) {
    return { extension, contentType: OFFICE_TYPES[extension]! }
  }
  return null
}

export type UploadKind = 'image' | 'document'

/** Dossiers autorisés et rôle requis. Tout autre dossier est refusé. */
export const UPLOAD_FOLDERS: Record<string, { kinds: UploadKind[], adminOnly: boolean }> = {
  avatars: { kinds: ['image'], adminOnly: false },
  messages: { kinds: ['image'], adminOnly: false },
  covers: { kinds: ['image'], adminOnly: true },
  events: { kinds: ['image'], adminOnly: true },
  galleries: { kinds: ['image'], adminOnly: true },
  resources: { kinds: ['image'], adminOnly: true },
  newsletter: { kinds: ['image', 'document'], adminOnly: true },
  documents: { kinds: ['document'], adminOnly: true },
}

export function resolveUploadFolder(folder: unknown, kind: UploadKind, isAdmin: boolean): string {
  const name = typeof folder === 'string' ? folder : ''
  const policy = Object.prototype.hasOwnProperty.call(UPLOAD_FOLDERS, name) ? UPLOAD_FOLDERS[name] : undefined
  if (!policy || !policy.kinds.includes(kind)) throw httpError(400, 'Dossier de destination non autorisé.')
  if (policy.adminOnly && !isAdmin) throw httpError(403, 'Envoi réservé aux administrateurs.', 'FORBIDDEN')
  return name
}

/** Lit le champ `file` d'un envoi multipart en refusant tout corps plus gros que la limite avant de le lire. */
export async function readUploadedFile(event: H3Event, maxBytes: number) {
  const declared = Number(getRequestHeader(event, 'content-length'))
  if (!Number.isFinite(declared) || declared <= 0) throw httpError(411, 'Taille de l\'envoi inconnue.')
  // Marge pour les en-têtes multipart.
  if (declared > maxBytes + 64 * 1024) {
    throw httpError(413, `Fichier trop volumineux (maximum ${Math.round(maxBytes / 1024 / 1024)} Mo).`, 'PAYLOAD_TOO_LARGE')
  }

  const parts = await readMultipartFormData(event)
  const file = parts?.find(part => part.name === 'file')
  if (!file?.data?.length || !file.filename) throw httpError(400, 'Fichier manquant ou invalide.')
  if (file.data.length > maxBytes) {
    throw httpError(413, `Fichier trop volumineux (maximum ${Math.round(maxBytes / 1024 / 1024)} Mo).`, 'PAYLOAD_TOO_LARGE')
  }
  return { data: Buffer.from(file.data), filename: file.filename }
}
