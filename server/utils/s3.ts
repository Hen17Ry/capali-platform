import crypto from 'node:crypto'
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getConfig } from './config'
import { logger } from './logger'
import { httpError } from './http'

let s3Client: S3Client | null = null

function getS3Client(): S3Client {
  if (s3Client) return s3Client
  const { endpoint, accessKey, secretKey, region } = getConfig().s3
  if (!endpoint || !accessKey || !secretKey) {
    throw httpError(503, 'Le stockage de fichiers n\'est pas configuré.', 'SERVICE_UNAVAILABLE')
  }
  s3Client = new S3Client({
    region,
    endpoint,
    credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
    forcePathStyle: true, // Requis par MinIO
  })
  return s3Client
}

/** Pour les tests : injecte un client S3 simulé. */
export function setS3Client(client: S3Client | null): void {
  s3Client = client
}

export interface StoredObject {
  folder: string
  extension: string
  contentType: string
  /** Nom proposé au téléchargement : force `Content-Disposition: attachment` (documents). */
  downloadName?: string
}

/** Nom ASCII sûr pour l'en-tête Content-Disposition, plus sa version UTF-8 (RFC 6266). */
export function contentDispositionAttachment(name: string): string {
  const cleaned = name.replace(/[\r\n"\\/]/g, '').slice(0, 150) || 'document'
  const ascii = cleaned.normalize('NFKD').replace(/[^\x20-\x7E]/g, '_')
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(cleaned)}`
}

/**
 * Envoie un fichier dans le bucket. Le nom est généré côté serveur (jamais celui du client) et le type MIME
 * est celui détecté à partir du contenu. Retourne le chemin public servi par `/s3/**`.
 */
export async function uploadFile(buffer: Buffer, object: StoredObject): Promise<string> {
  const { bucket } = getConfig().s3
  const key = `${object.folder}/${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${object.extension}`

  try {
    await getS3Client().send(new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: object.contentType,
      ContentDisposition: object.downloadName ? contentDispositionAttachment(object.downloadName) : undefined,
      CacheControl: 'public, max-age=31536000, immutable',
      ACL: 'public-read',
    }))
  }
  catch (error) {
    logger.error('s3.upload_failed', { error, folder: object.folder })
    throw httpError(503, 'Le stockage des fichiers est momentanément indisponible. Réessayez dans quelques instants.', 'SERVICE_UNAVAILABLE')
  }

  return `/s3/${key}`
}

/** Supprime un fichier à partir de son chemin public (`/s3/<dossier>/<fichier>`). */
export async function deleteFile(fileUrl: string): Promise<void> {
  if (!fileUrl.startsWith('/s3/')) return
  const key = fileUrl.slice('/s3/'.length)
  if (key.includes('..')) return
  await getS3Client().send(new DeleteObjectCommand({ Bucket: getConfig().s3.bucket, Key: key }))
}
