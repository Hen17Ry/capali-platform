import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import Redis from 'ioredis'
import mongoose from 'mongoose'
import pg from 'pg'
import { TEST_ENV } from '../api/env'
import { startPaymentMock } from '../api/payment-mock'
import { E2E_ENV, E2E_URL, e2eServerEnv } from './env'
import { seedE2e } from './seed'

const root = fileURLToPath(new URL('../..', import.meta.url))
const HINT = 'Démarrez les services de test : docker compose -f docker-compose.test.yml up -d --wait'

async function resetDatabases() {
  const admin = new pg.Pool({ connectionString: E2E_ENV.adminDatabaseUrl, max: 1 })
  try {
    await admin.query('DROP DATABASE IF EXISTS capali_e2e WITH (FORCE)')
    await admin.query('CREATE DATABASE capali_e2e')
  }
  catch (error) {
    throw new Error(`PostgreSQL de test inaccessible (${(error as Error).message}). ${HINT}`)
  }
  finally {
    await admin.end()
  }
  const pool = new pg.Pool({ connectionString: E2E_ENV.databaseUrl, max: 1 })
  try {
    await migrate(drizzle(pool), { migrationsFolder: `${root}server/db/migrations` })
  }
  finally {
    await pool.end()
  }

  const redis = new Redis(E2E_ENV.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 })
  await redis.connect()
  await redis.flushdb()
  redis.disconnect()

  const mongo = mongoose.createConnection(E2E_ENV.mongoUri, { serverSelectionTimeoutMS: 5000 })
  await mongo.asPromise()
  await mongo.dropDatabase()
  await mongo.close()

  const s3 = new S3Client({
    endpoint: TEST_ENV.s3Endpoint, region: 'us-east-1', forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  })
  await s3.send(new CreateBucketCommand({ Bucket: E2E_ENV.s3Bucket })).catch((error: { name?: string }) => {
    if (error.name !== 'BucketAlreadyOwnedByYou' && error.name !== 'BucketAlreadyExists') throw error
  })
  s3.destroy()
}

async function waitForServer(isAlive: () => boolean, logs: string[]) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (!isAlive()) throw new Error(`Le serveur s'est arrêté :\n${logs.join('')}`)
    try {
      if ((await fetch(`${E2E_URL}/api/health`)).ok) return
    }
    catch {
      // pas encore prêt
    }
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  throw new Error(`Le serveur ne répond pas sur ${E2E_URL} :\n${logs.join('')}`)
}

/**
 * Pile des tests d'interface : bases capali_e2e remises à zéro, migrations, données fictives, faux services
 * (paiements, Google, Pwned Passwords) et build de production (.output). Renvoie la fonction d'arrêt.
 */
export async function startE2eStack() {
  if (!existsSync(`${root}.output/server/index.mjs`)) {
    throw new Error('Build introuvable (.output). Lancez « npm run build » avant « npm run test:e2e ».')
  }
  await resetDatabases()
  await seedE2e()

  const mock = await startPaymentMock()
  const logs: string[] = []
  const child = spawn(process.execPath, [`${root}.output/server/index.mjs`], {
    cwd: root,
    env: { PATH: process.env.PATH ?? '', ...e2eServerEnv(mock.url) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const keep = (chunk: Buffer) => {
    logs.push(chunk.toString())
    if (logs.length > 400) logs.shift()
  }
  child.stdout?.on('data', keep)
  child.stderr?.on('data', keep)
  await waitForServer(() => child.exitCode === null, logs)

  mkdirSync(`${root}tests/e2e/.state`, { recursive: true })
  writeFileSync(`${root}tests/e2e/.state/mock.json`, JSON.stringify({ url: mock.url }))

  return async () => {
    child.kill('SIGTERM')
    await mock.close()
    if (process.env.CAPALI_E2E_SERVER_LOGS) writeFileSync(`${root}tests/e2e/.state/server.log`, logs.join(''))
  }
}
