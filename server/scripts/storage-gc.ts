/* eslint-disable no-console */
import 'dotenv/config'
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  S3Client,
  type _Object,
} from '@aws-sdk/client-s3'
import mongoose from 'mongoose'
import { Pool } from 'pg'

/**
 * Fichiers orphelins du stockage S3 (exploitation). Dans le conteneur de l'application, qui a accès à
 * PostgreSQL, MongoDB et au stockage :
 *
 *   docker compose exec app node ops/storage-gc.mjs scan                       # simulation, rien n'est modifié
 *   docker compose exec app node ops/storage-gc.mjs scan --list                # liste des candidats
 *   docker compose exec app node ops/storage-gc.mjs quarantine --expect 12     # mise à la corbeille (trash/<date>/)
 *   docker compose exec app node ops/storage-gc.mjs restore --day 2027-01-15   # remise en place depuis la corbeille
 *   docker compose exec app node ops/storage-gc.mjs purge-trash --older-than-days 90 --expect 12
 *
 * Un fichier est « référencé » si son nom apparaît n'importe où dans PostgreSQL (toutes les colonnes texte et
 * JSON de toutes les tables) ou dans MongoDB (tous les documents de toutes les collections) : pages riches,
 * newsletters, messages et adresses absolues compris. En cas de doute, il est gardé :
 * - seuls les fichiers plus anciens que --min-age-days (30 jours par défaut) sont candidats (un envoi en cours
 *   de saisie n'est pas encore enregistré) ;
 * - si une base est injoignable, l'outil s'arrête sans rien modifier ;
 * - « quarantine » exige le nombre de candidats annoncé par la simulation (--expect) et refait l'analyse ;
 * - rien n'est supprimé directement : les fichiers vont dans trash/<date>/, d'où « restore » les remet en place ;
 *   « purge-trash » ne supprime que des corbeilles d'au moins 30 jours.
 *
 * Variables : NUXT_DATABASE_URL, NUXT_MONGODB_URI, NUXT_S3_ENDPOINT, NUXT_S3_BUCKET, NUXT_S3_ACCESS_KEY,
 * NUXT_S3_SECRET_KEY, NUXT_S3_REGION (celles de l'application).
 * Développement : `npm run storage:gc -- scan` (lit .env).
 */

const TRASH = 'trash/'
const MIN_PURGE_DAYS = 30
// Noms de fichiers (avec extension) tels qu'ils apparaissent dans un texte, une URL ou un document JSON.
const FILE_TOKEN = /[\w~%.-]+\.[a-z0-9]{2,5}/gi
const FILE_TOKEN_SQL = '[A-Za-z0-9_~%.-]+\\.[A-Za-z0-9]{2,5}'

function usage(): never {
  console.error(
    'Usage : storage-gc <scan [--list] [--json] | quarantine --expect <n> | restore --day <AAAA-MM-JJ> [--key <clé>] | purge-trash --older-than-days <n> --expect <n>> [--min-age-days <n>] [--prefix <dossier/>]'
  )
  process.exit(2)
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

function integerOption(args: string[], name: string, fallback?: number): number {
  const raw = option(args, name)
  if (raw === undefined) {
    if (fallback === undefined) usage()
    return fallback
  }
  const value = Number(raw)
  if (!Number.isInteger(value) || value < 0) usage()
  return value
}

const env = (...names: string[]) => names.map(name => process.env[name]?.trim()).find(Boolean) ?? ''

function settings() {
  const values = {
    databaseUrl: env('NUXT_DATABASE_URL', 'DATABASE_URL'),
    mongodbUri: env('NUXT_MONGODB_URI', 'MONGODB_URI'),
    endpoint: env('NUXT_S3_ENDPOINT', 'MINIO_ENDPOINT'),
    bucket: env('NUXT_S3_BUCKET', 'MINIO_BUCKET') || 'capali',
    accessKey: env('NUXT_S3_ACCESS_KEY', 'MINIO_ACCESS_KEY'),
    secretKey: env('NUXT_S3_SECRET_KEY', 'MINIO_SECRET_KEY'),
    region: env('NUXT_S3_REGION') || 'us-east-1',
  }
  const missing = Object.entries(values).filter(([, value]) => !value).map(([name]) => name)
  if (missing.length) throw new Error(`configuration incomplète (${missing.join(', ')}) : rien n'a été modifié.`)
  return values
}

/** Variantes sous lesquelles un nom de fichier peut apparaître (encodé, suivi d'une ponctuation). */
function addToken(tokens: Set<string>, raw: string) {
  const trimmed = raw.replace(/[.~-]+$/, '')
  tokens.add(raw)
  tokens.add(trimmed)
  try {
    tokens.add(decodeURIComponent(trimmed))
  }
  catch {
    // encodage invalide : la forme brute suffit
  }
}

/** Tous les noms de fichiers cités dans PostgreSQL (toutes les colonnes texte, tableaux et JSON). */
async function postgresTokens(pool: Pool, tokens: Set<string>) {
  const { rows: columns } = await pool.query<{ table_name: string, column_name: string }>(`
    SELECT c.table_name, c.column_name
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND (c.data_type IN ('text', 'character varying', 'json', 'jsonb') OR c.udt_name IN ('_text', '_varchar'))
    ORDER BY c.table_name, c.column_name`)
  for (const { table_name: table, column_name: column } of columns) {
    const quoted = `"${table.replace(/"/g, '""')}"."${column.replace(/"/g, '""')}"`
    const from = `"${table.replace(/"/g, '""')}"`
    const { rows } = await pool.query<{ token: string }>(
      `SELECT DISTINCT (regexp_matches(${quoted}::text, $1, 'g'))[1] AS token FROM ${from} WHERE ${quoted}::text ~ $1`,
      [`(${FILE_TOKEN_SQL})`]
    )
    for (const { token } of rows) addToken(tokens, token)
  }
  return columns.length
}

/** Tous les noms de fichiers cités dans MongoDB (forum, messagerie…), document par document. */
async function mongoTokens(uri: string, tokens: Set<string>) {
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 10_000 }).asPromise()
  try {
    const database = connection.db
    if (!database) throw new Error('MongoDB : base introuvable')
    const collections = await database.listCollections({}, { nameOnly: true }).toArray()
    let documents = 0
    for (const { name } of collections) {
      if (name.startsWith('system.')) continue
      for await (const document of database.collection(name).find({})) {
        documents++
        for (const match of JSON.stringify(document).matchAll(FILE_TOKEN)) addToken(tokens, match[0])
      }
    }
    return { collections: collections.length, documents }
  }
  finally {
    await connection.close()
  }
}

async function listObjects(s3: S3Client, bucket: string, prefix: string): Promise<_Object[]> {
  const objects: _Object[] = []
  let token: string | undefined
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix || undefined, ContinuationToken: token }))
    objects.push(...(page.Contents ?? []))
    token = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (token)
  return objects
}

const basename = (key: string) => key.slice(key.lastIndexOf('/') + 1)
const copySource = (bucket: string, key: string) => `${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`

interface Analysis {
  total: number
  referenced: number
  recent: number
  candidates: _Object[]
  sources: { postgresColumns: number, mongoCollections: number, mongoDocuments: number }
}

async function analyse(config: ReturnType<typeof settings>, s3: S3Client, prefix: string, minAgeDays: number): Promise<Analysis> {
  // Références d'abord : un fichier envoyé pendant l'analyse est plus récent que la liste, donc jamais candidat.
  const tokens = new Set<string>()
  const pool = new Pool({ connectionString: config.databaseUrl, max: 2 })
  let postgresColumns: number
  try {
    postgresColumns = await postgresTokens(pool, tokens)
  }
  finally {
    await pool.end()
  }
  const mongo = await mongoTokens(config.mongodbUri, tokens)

  const objects = (await listObjects(s3, config.bucket, prefix)).filter(object => object.Key && !object.Key.startsWith(TRASH))
  const cutoff = Date.now() - minAgeDays * 24 * 3600_000
  let referenced = 0
  let recent = 0
  const candidates: _Object[] = []
  for (const object of objects) {
    const name = basename(object.Key!)
    if (tokens.has(name) || tokens.has(encodeURIComponent(name))) referenced++
    else if (!object.LastModified || object.LastModified.getTime() > cutoff) recent++
    else candidates.push(object)
  }
  return { total: objects.length, referenced, recent, candidates, sources: { postgresColumns, mongoCollections: mongo.collections, mongoDocuments: mongo.documents } }
}

function report(analysis: Analysis, minAgeDays: number, list: boolean) {
  const bytes = analysis.candidates.reduce((sum, object) => sum + (object.Size ?? 0), 0)
  console.log(`Sources analysées : ${analysis.sources.postgresColumns} colonnes PostgreSQL, ${analysis.sources.mongoCollections} collections MongoDB (${analysis.sources.mongoDocuments} documents).`)
  console.log(`Fichiers : ${analysis.total} ; référencés : ${analysis.referenced} ; récents (moins de ${minAgeDays} jours, gardés) : ${analysis.recent}.`)
  console.log(`Orphelins candidats : ${analysis.candidates.length} (${(bytes / 1024 / 1024).toFixed(1)} Mo).`)
  const byFolder = new Map<string, number>()
  for (const object of analysis.candidates) {
    const folder = object.Key!.includes('/') ? object.Key!.slice(0, object.Key!.indexOf('/')) : '(racine)'
    byFolder.set(folder, (byFolder.get(folder) ?? 0) + 1)
  }
  for (const [folder, count] of [...byFolder].sort()) console.log(`  ${folder} : ${count}`)
  if (list) for (const object of analysis.candidates) console.log(`  - ${object.Key} (${object.Size ?? 0} octets, ${object.LastModified?.toISOString() ?? '?'})`)
}

async function moveObject(s3: S3Client, bucket: string, from: string, to: string, acl?: 'private') {
  await s3.send(new CopyObjectCommand({ Bucket: bucket, Key: to, CopySource: copySource(bucket, from), ACL: acl }))
  await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: from }))
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  if (!command || !['scan', 'quarantine', 'restore', 'purge-trash'].includes(command)) usage()
  const config = settings()
  const s3 = new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: { accessKeyId: config.accessKey, secretAccessKey: config.secretKey },
    forcePathStyle: true,
  })
  const prefix = option(args, '--prefix') ?? ''
  if (prefix.startsWith(TRASH)) usage()
  const minAgeDays = integerOption(args, '--min-age-days', 30)

  if (command === 'scan' || command === 'quarantine') {
    const analysis = await analyse(config, s3, prefix, minAgeDays)
    if (command === 'scan' && args.includes('--json')) {
      console.log(JSON.stringify({ ...analysis, candidates: analysis.candidates.map(object => ({ key: object.Key, size: object.Size, lastModified: object.LastModified })) }))
      return
    }
    report(analysis, minAgeDays, command === 'scan' && args.includes('--list'))
    if (command === 'scan') {
      console.log('Simulation : rien n\'a été modifié.')
      return
    }
    const expected = integerOption(args, '--expect')
    if (expected !== analysis.candidates.length) {
      throw new Error(`${analysis.candidates.length} candidats trouvés, ${expected} attendus : relancez « scan » et vérifiez la liste. Rien n'a été modifié.`)
    }
    const day = new Date().toISOString().slice(0, 10)
    for (const object of analysis.candidates) {
      await moveObject(s3, config.bucket, object.Key!, `${TRASH}${day}/${object.Key}`, 'private')
      console.log(`  corbeille : ${object.Key}`)
    }
    console.log(`${analysis.candidates.length} fichier(s) placé(s) dans ${TRASH}${day}/ ; « restore --day ${day} » les remet en place.`)
    return
  }

  if (command === 'restore') {
    const day = option(args, '--day')
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) usage()
    const key = option(args, '--key')
    const objects = (await listObjects(s3, config.bucket, `${TRASH}${day}/${key ?? ''}`))
      .filter(object => !key || object.Key === `${TRASH}${day}/${key}`)
    for (const object of objects) {
      const original = object.Key!.slice(`${TRASH}${day}/`.length)
      await moveObject(s3, config.bucket, object.Key!, original)
      console.log(`  restauré : ${original}`)
    }
    console.log(`${objects.length} fichier(s) restauré(s).`)
    return
  }

  // purge-trash : seules les corbeilles datées d'au moins MIN_PURGE_DAYS jours sont supprimées.
  const olderThan = integerOption(args, '--older-than-days')
  if (olderThan < MIN_PURGE_DAYS) throw new Error(`--older-than-days doit valoir au moins ${MIN_PURGE_DAYS}. Rien n'a été supprimé.`)
  const limit = new Date(Date.now() - olderThan * 24 * 3600_000).toISOString().slice(0, 10)
  const expired = (await listObjects(s3, config.bucket, TRASH)).filter((object) => {
    const day = object.Key!.slice(TRASH.length, TRASH.length + 10)
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && day < limit
  })
  const expected = integerOption(args, '--expect')
  if (expected !== expired.length) {
    throw new Error(`${expired.length} fichier(s) en corbeille depuis plus de ${olderThan} jours, ${expected} attendu(s). Rien n'a été supprimé.`)
  }
  for (const object of expired) await s3.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: object.Key! }))
  console.log(`${expired.length} fichier(s) supprimé(s) définitivement de la corbeille.`)
}

main().catch((error) => {
  console.error('Échec :', error instanceof Error ? error.message : error)
  process.exit(1)
})
