/* eslint-disable no-console */
import 'dotenv/config'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CreateBucketCommand, HeadBucketCommand, S3Client } from '@aws-sdk/client-s3'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import { Pool } from 'pg'

/**
 * Prépare la production avant le démarrage de l'application :
 *   1. applique les migrations Drizzle en attente (server/db/migrations), sous verrou PostgreSQL pour qu'une seule
 *      exécution ait lieu à la fois ;
 *   2. crée le bucket S3 s'il n'existe pas.
 *
 * Image Docker : node ops/migrate.mjs (service « migrate » de docker-compose.prod.yml, lancé à chaque démarrage).
 * Développement : npm run db:migrate (drizzle-kit) reste l'outil habituel.
 */

const MIGRATION_LOCK_ID = 727_001 // identifiant arbitraire et stable du verrou consultatif

function migrationsFolder(): string {
  if (process.env.MIGRATIONS_DIR) return process.env.MIGRATIONS_DIR
  // Image : /app/ops/migrate.mjs → /app/db/migrations ; sources : server/scripts → server/db/migrations.
  const candidate = fileURLToPath(new URL('../db/migrations', import.meta.url))
  if (!existsSync(candidate))
    throw new Error(
      `Dossier des migrations introuvable (${candidate}) : définissez MIGRATIONS_DIR.`
    )
  return candidate
}

async function migrateDatabase(databaseUrl: string) {
  const pool = new Pool({ connectionString: databaseUrl, max: 2 })
  const lock = await pool.connect()
  try {
    await lock.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_ID])
    await migrate(drizzle(pool), { migrationsFolder: migrationsFolder() })
    const { rows } = await pool.query<{ count: string }>(
      'SELECT count(*) FROM drizzle.__drizzle_migrations'
    )
    console.log(
      `PostgreSQL : schéma à jour (${rows[0]?.count ?? '?'} migrations appliquées au total).`
    )
  } finally {
    await lock.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_ID]).catch(() => {})
    lock.release()
    await pool.end()
  }
}

async function ensureBucket() {
  const endpoint = process.env.NUXT_S3_ENDPOINT || process.env.MINIO_ENDPOINT
  const accessKeyId = process.env.NUXT_S3_ACCESS_KEY || process.env.MINIO_ACCESS_KEY
  const secretAccessKey = process.env.NUXT_S3_SECRET_KEY || process.env.MINIO_SECRET_KEY
  const bucket = process.env.NUXT_S3_BUCKET || process.env.MINIO_BUCKET || 'capali'
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    console.log('S3 : non configuré, bucket non vérifié.')
    return
  }
  const s3 = new S3Client({
    endpoint,
    region: process.env.NUXT_S3_REGION || 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  })
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }))
    console.log(`S3 : bucket « ${bucket} » présent.`)
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
    if (status !== 404) throw error
    await s3.send(new CreateBucketCommand({ Bucket: bucket }))
    console.log(`S3 : bucket « ${bucket} » créé.`)
  } finally {
    s3.destroy()
  }
}

async function main() {
  const databaseUrl = process.env.NUXT_DATABASE_URL || process.env.DATABASE_URL
  if (!databaseUrl) throw new Error('NUXT_DATABASE_URL (ou DATABASE_URL) manquant.')
  await migrateDatabase(databaseUrl)
  await ensureBucket()
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Échec de la préparation :', error instanceof Error ? error.message : error)
    process.exit(1)
  })
