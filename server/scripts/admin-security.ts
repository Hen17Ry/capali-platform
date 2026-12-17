/* eslint-disable no-console */
import 'dotenv/config'
import crypto from 'node:crypto'
import Redis from 'ioredis'
import { Pool } from 'pg'
import bcrypt from 'bcryptjs'

/**
 * Sécurité des comptes administrateurs (exploitation). En production, dans le conteneur de l'application,
 * qui a accès à PostgreSQL et à Redis :
 *
 *   docker compose exec app node ops/admin-security.mjs audit
 *   docker compose exec app node ops/admin-security.mjs check-password            # saisie masquée
 *   docker compose exec app node ops/admin-security.mjs rotate --all-admins
 *   docker compose exec app node ops/admin-security.mjs rotate --email admin@exemple.org
 *   docker compose exec app node ops/admin-security.mjs revoke-sessions --all-admins
 *
 * - audit : administrateurs (adresse confirmée, suspension, sessions ouvertes) et comptes de démonstration.
 * - check-password : lit un mot de passe (saisie masquée, jamais affiché ni journalisé) et liste les comptes
 *   administrateurs (ou tous les comptes avec --all-users) qui l'utilisent encore. Sert à vérifier qu'un mot de
 *   passe publié n'est plus en service, sans l'écrire nulle part.
 * - rotate : nouveau mot de passe aléatoire (affiché une seule fois), liens de réinitialisation annulés,
 *   toutes les sessions fermées (y compris les WebSocket ouverts). L'administrateur choisit ensuite son propre
 *   mot de passe par « Mot de passe oublié ».
 * - revoke-sessions : ferme toutes les sessions, sans changer le mot de passe.
 *
 * Développement : `npm run admin:security -- audit` (lit .env).
 */

const SESSION_PREFIX = 'session:'
const USER_SESSIONS_PREFIX = 'user_sessions:'
const REALTIME_CHANNEL = 'capali:realtime'
const REALTIME_DISCONNECT = '__disconnect__'
const DEMO_DOMAIN = 'demo.capali.invalid'

interface Account {
  id: string
  email: string
  is_admin: boolean
  password_hash: string | null
  email_verified_at: Date | null
  suspended_at: Date | null
  created_at: Date
}

function usage(): never {
  console.error(
    'Usage : admin-security <audit | check-password [--all-users] | rotate (--email <adresse> | --all-admins) | revoke-sessions (--email <adresse> | --all-admins)>'
  )
  process.exit(2)
}

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

/** Lit une ligne sur l'entrée standard ; en terminal, la saisie n'est pas affichée. */
async function readSecret(prompt: string): Promise<string> {
  const stdin = process.stdin
  if (!stdin.isTTY) {
    const chunks: Buffer[] = []
    for await (const chunk of stdin) chunks.push(chunk as Buffer)
    return Buffer.concat(chunks)
      .toString('utf8')
      .replace(/\r?\n$/, '')
  }
  process.stderr.write(prompt)
  stdin.setRawMode(true)
  stdin.resume()
  stdin.setEncoding('utf8')
  return new Promise((resolve, reject) => {
    let value = ''
    const onData = (char: string) => {
      for (const c of char) {
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.off('data', onData)
          process.stderr.write('\n')
          resolve(value)
          return
        }
        if (c === '\u0003') {
          stdin.setRawMode(false)
          reject(new Error('Interrompu.'))
          return
        }
        if (c === '\u007f' || c === '\b') value = [...value].slice(0, -1).join('')
        else value += c
      }
    }
    stdin.on('data', onData)
  })
}

async function sessionsOf(redis: Redis, userId: string): Promise<string[]> {
  const ids = new Set(await redis.smembers(USER_SESSIONS_PREFIX + userId))
  // Sessions ouvertes avant l'index par utilisateur : parcours complet (quelques milliers de clés au plus).
  let cursor = '0'
  do {
    const [next, keys] = await redis.scan(cursor, 'MATCH', `${SESSION_PREFIX}*`, 'COUNT', 500)
    cursor = next
    if (keys.length) {
      const values = await redis.mget(keys)
      keys.forEach((key, index) => {
        const raw = values[index]
        if (!raw) return
        try {
          if ((JSON.parse(raw) as { userId?: string }).userId === userId)
            ids.add(key.slice(SESSION_PREFIX.length))
        } catch {
          // valeur illisible : ignorée
        }
      })
    }
  } while (cursor !== '0')
  const alive: string[] = []
  for (const id of ids) if (await redis.exists(SESSION_PREFIX + id)) alive.push(id)
  return alive
}

async function revokeSessions(redis: Redis, account: Account): Promise<number> {
  const ids = await sessionsOf(redis, account.id)
  const multi = redis.multi()
  for (const id of ids) multi.del(SESSION_PREFIX + id)
  multi.del(USER_SESSIONS_PREFIX + account.id)
  await multi.exec()
  // Les WebSocket ouverts sont fermés par l'application qui écoute ce canal.
  await redis.publish(
    REALTIME_CHANNEL,
    JSON.stringify({ userId: account.id, payload: REALTIME_DISCONNECT, scope: {} })
  )
  return ids.length
}

async function selectAccounts(
  pool: Pool,
  args: string[],
  { allUsers = false } = {}
): Promise<Account[]> {
  const columns = 'id, email, is_admin, password_hash, email_verified_at, suspended_at, created_at'
  const email = option(args, '--email')?.trim().toLowerCase()
  if (email) {
    const { rows } = await pool.query<Account>(
      `SELECT ${columns} FROM users WHERE email = $1 AND deleted_at IS NULL`,
      [email]
    )
    if (!rows.length) throw new Error(`Aucun compte actif pour ${email}.`)
    return rows
  }
  if (allUsers) {
    const { rows } = await pool.query<Account>(
      `SELECT ${columns} FROM users WHERE deleted_at IS NULL ORDER BY is_admin DESC, created_at`
    )
    return rows
  }
  if (args.includes('--all-admins') || args[0] === 'audit' || args[0] === 'check-password') {
    const { rows } = await pool.query<Account>(
      `SELECT ${columns} FROM users WHERE is_admin AND deleted_at IS NULL ORDER BY created_at`
    )
    return rows
  }
  usage()
}

const day = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : '—')

async function main() {
  const args = process.argv.slice(2)
  const command = args[0]
  if (!command || !['audit', 'check-password', 'rotate', 'revoke-sessions'].includes(command))
    usage()

  const databaseUrl = process.env.NUXT_DATABASE_URL || process.env.DATABASE_URL
  const redisUrl = process.env.NUXT_REDIS_URL || process.env.REDIS_URL
  if (!databaseUrl) throw new Error('NUXT_DATABASE_URL (ou DATABASE_URL) manquant.')
  const needsRedis = command !== 'check-password'
  if (needsRedis && !redisUrl) throw new Error('NUXT_REDIS_URL (ou REDIS_URL) manquant.')

  const pool = new Pool({ connectionString: databaseUrl, max: 2 })
  const redis = needsRedis ? new Redis(redisUrl!, { maxRetriesPerRequest: 2 }) : null
  try {
    if (command === 'audit') {
      const admins = await selectAccounts(pool, args)
      console.log(`Administrateurs actifs : ${admins.length}`)
      for (const admin of admins) {
        const sessions = (await sessionsOf(redis!, admin.id)).length
        const flags = [
          admin.email_verified_at ? null : 'adresse non confirmée',
          admin.suspended_at ? 'suspendu' : null,
          admin.password_hash ? null : 'sans mot de passe',
        ].filter(Boolean)
        console.log(
          `- ${admin.email} · créé le ${day(admin.created_at)} · sessions ouvertes : ${sessions}${flags.length ? ` · ${flags.join(', ')}` : ''}`
        )
      }
      const {
        rows: [demo],
      } = await pool.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM users WHERE email LIKE $1 AND deleted_at IS NULL',
        [`%@${DEMO_DOMAIN}`]
      )
      console.log(
        `Comptes de démonstration (@${DEMO_DOMAIN}) : ${demo?.count ?? 0}${demo?.count ? '  ← à supprimer en production' : ''}`
      )
      return
    }

    if (command === 'check-password') {
      const accounts = await selectAccounts(pool, args, { allUsers: args.includes('--all-users') })
      const candidate = await readSecret('Mot de passe à rechercher (non affiché) : ')
      if (!candidate) throw new Error('Mot de passe vide.')
      const matches: Account[] = []
      for (const account of accounts) {
        if (account.password_hash && (await bcrypt.compare(candidate, account.password_hash)))
          matches.push(account)
      }
      console.log(`${accounts.length} compte(s) contrôlé(s).`)
      if (!matches.length) {
        console.log("Aucun compte n'utilise ce mot de passe.")
        return
      }
      console.log(`${matches.length} compte(s) utilisent ce mot de passe :`)
      for (const match of matches)
        console.log(`- ${match.email}${match.is_admin ? ' (administrateur)' : ''}`)
      console.log('Corrigez avec : rotate --email <adresse> (ou --all-admins).')
      process.exitCode = 3
      return
    }

    const accounts = await selectAccounts(pool, args)
    if (!accounts.length) {
      console.log('Aucun compte concerné.')
      return
    }
    for (const account of accounts) {
      if (command === 'rotate') {
        const password = crypto.randomBytes(18).toString('base64url')
        await pool.query(
          'UPDATE users SET password_hash = $1, reset_password_token = NULL, reset_password_expires = NULL WHERE id = $2',
          [await bcrypt.hash(password, 12), account.id]
        )
        const closed = await revokeSessions(redis!, account)
        console.log(
          `${account.email} : nouveau mot de passe temporaire (affiché une seule fois) : ${password}`
        )
        console.log(`  ${closed} session(s) fermée(s), liens de réinitialisation annulés.`)
      } else {
        const closed = await revokeSessions(redis!, account)
        console.log(`${account.email} : ${closed} session(s) fermée(s).`)
      }
    }
    if (command === 'rotate') {
      console.log(
        'Transmettez chaque mot de passe par un canal sûr ; chaque administrateur le remplace ensuite par « Mot de passe oublié ».'
      )
    }
  } finally {
    await pool.end()
    redis?.disconnect()
  }
}

main().catch((error) => {
  console.error('Échec :', error instanceof Error ? error.message : error)
  process.exit(1)
})
