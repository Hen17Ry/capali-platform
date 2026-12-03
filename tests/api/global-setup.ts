import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import Redis from 'ioredis'
import mongoose from 'mongoose'
import pg from 'pg'
import type { TestProject } from 'vitest/node'
import { BASE_URL, serverEnv, TEST_ENV } from './env'
import { startPaymentMock } from './payment-mock'

const root = fileURLToPath(new URL('../..', import.meta.url))
const serverEntry = `${root}.output/server/index.mjs`

declare module 'vitest' {
  export interface ProvidedContext {
    paymentMockUrl: string
  }
}

const HINT = 'Démarrez les services de test : docker compose -f docker-compose.test.yml up -d --wait'

async function resetPostgres() {
  const pool = new pg.Pool({ connectionString: TEST_ENV.databaseUrl, max: 1 })
  try {
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;')
    await migrate(drizzle(pool), { migrationsFolder: `${root}server/db/migrations` })
  }
  catch (error) {
    throw new Error(`PostgreSQL de test inaccessible (${(error as Error).message}). ${HINT}`)
  }
  finally {
    await pool.end()
  }
}

async function resetRedis() {
  const redis = new Redis(TEST_ENV.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1 })
  try {
    await redis.connect()
    await redis.flushdb()
  }
  catch (error) {
    throw new Error(`Redis de test inaccessible (${(error as Error).message}). ${HINT}`)
  }
  finally {
    redis.disconnect()
  }
}

async function resetMongo() {
  const connection = mongoose.createConnection(TEST_ENV.mongoUri, { serverSelectionTimeoutMS: 5000 })
  try {
    await connection.asPromise()
    await connection.dropDatabase()
  }
  catch (error) {
    throw new Error(`MongoDB de test inaccessible (${(error as Error).message}). ${HINT}`)
  }
  finally {
    await connection.close()
  }
}

async function ensureBucket() {
  const s3 = new S3Client({
    endpoint: TEST_ENV.s3Endpoint,
    region: 'us-east-1',
    forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  })
  try {
    await s3.send(new CreateBucketCommand({ Bucket: TEST_ENV.s3Bucket }))
  }
  catch (error) {
    const name = (error as { name?: string }).name
    if (name !== 'BucketAlreadyOwnedByYou' && name !== 'BucketAlreadyExists') {
      throw new Error(`Stockage S3 de test inaccessible (${(error as Error).message}). ${HINT}`)
    }
  }
  finally {
    s3.destroy()
  }
}

async function waitForServer(child: ChildProcess, logs: string[]) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Le serveur de test s'est arrêté (code ${child.exitCode}) :\n${logs.join('')}`)
    try {
      const response = await fetch(`${BASE_URL}/api/health`)
      if (response.ok) return
    }
    catch {
      // pas encore prêt
    }
    await new Promise(resolve => setTimeout(resolve, 300))
  }
  throw new Error(`Le serveur de test ne répond pas sur ${BASE_URL} :\n${logs.join('')}`)
}

export default async function setup(project: TestProject) {
  if (!existsSync(serverEntry)) {
    throw new Error('Build introuvable (.output). Lancez « npm run build » avant « npm run test:api ».')
  }

  await Promise.all([resetPostgres(), resetRedis(), resetMongo(), ensureBucket()])

  const mock = await startPaymentMock()
  const logs: string[] = []
  const child = spawn(process.execPath, [serverEntry], {
    cwd: root,
    env: { PATH: process.env.PATH ?? '', ...serverEnv(mock.url) },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const keep = (chunk: Buffer) => {
    logs.push(chunk.toString())
    if (logs.length > 400) logs.shift()
  }
  child.stdout?.on('data', keep)
  child.stderr?.on('data', keep)

  await waitForServer(child, logs)
  project.provide('paymentMockUrl', mock.url)

  return async () => {
    child.kill('SIGTERM')
    await mock.close()
    // eslint-disable-next-line no-console -- journal du serveur à la demande (débogage des tests)
    if (process.env.CAPALI_TEST_SERVER_LOGS) console.log(logs.join(''))
  }
}
