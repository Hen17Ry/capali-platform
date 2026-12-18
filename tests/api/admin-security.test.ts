import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { ApiClient } from './client'
import { createUser, db, schema, signedIn, uniqueEmail } from './db'
import { BASE_URL, TEST_ENV } from './env'
import { mockPwned } from './payments-helpers'
import { hashToken } from './tokens'

/**
 * Mission 3, point 1 : mot de passe administrateur compromis.
 * Les outils d'exploitation sont lancés comme en production (processus séparé), contre la base et le Redis de test.
 */
const root = fileURLToPath(new URL('../..', import.meta.url))
const tsx = `${root}node_modules/.bin/tsx`

function runScript(
  script: string,
  args: string[],
  options: { input?: string; env?: Record<string, string> } = {}
) {
  const result = spawnSync(tsx, [`${root}server/scripts/${script}`, ...args], {
    // Dossier neutre : le .env local du développeur n'est pas lu.
    cwd: tmpdir(),
    input: options.input ?? '',
    encoding: 'utf8',
    timeout: 60_000,
    env: {
      PATH: process.env.PATH ?? '',
      NUXT_DATABASE_URL: TEST_ENV.databaseUrl,
      NUXT_REDIS_URL: TEST_ENV.redisUrl,
      ...options.env,
    },
  })
  return { code: result.status, out: `${result.stdout}${result.stderr}` }
}

async function openSocket(client: ApiClient): Promise<WebSocket> {
  const socket = new WebSocket(`${BASE_URL.replace(/^http/, 'ws')}/ws`, {
    headers: { cookie: `capali_session=${client.cookie('capali_session')}`, origin: BASE_URL },
  } as unknown as string[])
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve()
    socket.onerror = () => reject(new Error('WebSocket refusé'))
  })
  return socket
}

function closed(socket: WebSocket, timeoutMs = 5000): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs)
    socket.onclose = () => {
      clearTimeout(timer)
      resolve(true)
    }
  })
}

/** Administrateur dont le mot de passe est celui d'un ancien script (simulé : valeur de test, pas le vrai). */
const LEAKED = 'ancien-mot-de-passe-publie-2026'

async function leakedAdmin() {
  const admin = await createUser({
    isAdmin: true,
    status: 'installed',
    name: 'Admin Ancien',
    passwordHash: bcrypt.hashSync(LEAKED, 4),
  })
  const client = new ApiClient()
  expect(
    (await client.post('/api/auth/login', { email: admin.email, password: LEAKED })).status
  ).toBe(200)
  return { admin, client }
}

// Chaque test lance l'outil en ligne de commande (jusqu'à 60 s accordées par runScript) : délai du test aligné.
describe("outil admin-security : retrouver un mot de passe publié sans l'écrire nulle part", { timeout: 90_000 }, () => {
  it("check-password lit le mot de passe sur l'entrée standard et liste les administrateurs concernés", async () => {
    const { admin } = await leakedAdmin()
    const result = runScript('admin-security.ts', ['check-password'], { input: `${LEAKED}\n` })
    expect(result.code).toBe(3)
    expect(result.out).toContain(admin.email)
    expect(result.out).not.toContain(LEAKED)

    const none = runScript('admin-security.ts', ['check-password'], {
      input: 'un-tout-autre-mot-de-passe\n',
    })
    expect(none.code).toBe(0)
    expect(none.out).toContain("Aucun compte n'utilise ce mot de passe.")
  })

  it("rotate : l'ancien mot de passe ne marche plus, sessions et WebSocket fermés, lien de réinitialisation annulé", async () => {
    const { admin, client } = await leakedAdmin()
    const socket = await openSocket(client)
    const socketClosed = closed(socket)
    await db
      .update(schema.users)
      .set({
        resetPasswordToken: hashToken('jeton-en-cours-0123456789abcdef'),
        resetPasswordExpires: new Date(Date.now() + 3600_000),
      })
      .where(eq(schema.users.id, admin.id))

    const result = runScript('admin-security.ts', ['rotate', '--email', admin.email])
    expect(result.code).toBe(0)
    expect(result.out).toMatch(/1 session\(s\) fermée\(s\)/)

    expect(await socketClosed).toBe(true)
    expect((await client.get('/api/admin/stats')).status).toBe(401)
    expect(
      (await new ApiClient().post('/api/auth/login', { email: admin.email, password: LEAKED }))
        .status
    ).toBe(401)
    const temporary = result.out.match(/affiché une seule fois\) : (\S+)/)?.[1]
    expect(temporary).toBeTruthy()
    expect(
      (await new ApiClient().post('/api/auth/login', { email: admin.email, password: temporary }))
        .status
    ).toBe(200)

    const [row] = await db.select().from(schema.users).where(eq(schema.users.id, admin.id))
    expect(row!.resetPasswordToken).toBeNull()
  })

  it('revoke-sessions --all-admins ferme les sessions de tous les administrateurs, pas celles des membres', async () => {
    const { client: adminClient } = await leakedAdmin()
    const { client: memberClient } = await signedIn()
    const result = runScript('admin-security.ts', ['revoke-sessions', '--all-admins'])
    expect(result.code).toBe(0)
    expect((await adminClient.get('/api/admin/stats')).status).toBe(401)
    expect((await memberClient.get('/api/auth/me')).status).toBe(200)
  })

  it('audit signale les comptes de démonstration', async () => {
    await createUser({ email: `demo-${Date.now()}@demo.capali.invalid` })
    const result = runScript('admin-security.ts', ['audit'])
    expect(result.code).toBe(0)
    expect(result.out).toMatch(/Administrateurs actifs : \d+/)
    expect(result.out).toMatch(
      /Comptes de démonstration \(@demo\.capali\.invalid\) : [1-9]\d*\s+← à supprimer en production/
    )
  })
})

describe("création d'administrateur et données de démonstration", () => {
  it('seed-admin refuse un mot de passe dérivé du nom du site ou trop court, avant tout accès à la base', () => {
    for (const password of ['Capali-2026-admin!', 'court-11car']) {
      const result = runScript('seed-admin.ts', [], {
        env: { ADMIN_EMAIL: uniqueEmail('admin'), ADMIN_PASSWORD: password },
      })
      expect(result.code).toBe(1)
      expect(result.out).toContain('ADMIN_PASSWORD refusé')
    }
  })

  it("seed-demo refuse une base qui n'est pas locale", () => {
    const result = runScript('seed-demo.ts', [], {
      env: { NUXT_DATABASE_URL: 'postgres://u:p@db.production.invalid:5432/capali' },
    })
    expect(result.code).toBe(1)
    expect(result.out).toMatch(/non locale : données de démonstration refusées/)
  })
})

describe("nouveaux mots de passe : règles appliquées par l'API", () => {
  const register = (password: string, email = uniqueEmail('inscription')) =>
    new ApiClient().post('/api/auth/register', {
      name: 'Nouveau Membre',
      email,
      password,
      status: 'newcomer',
      acceptTerms: true,
    })

  it("refuse moins de 12 caractères, plus de 72 octets, le nom du site, l'adresse email", async () => {
    expect((await register('onze-caract')).status).toBe(400)
    expect((await register('é'.repeat(40))).body.message).toMatch(/72 octets/)
    expect((await register('Capali pour toujours')).body.message).toMatch(/nom du site/)
    expect(
      (await register('sylvie.martin-2026', 'sylvie.martin@example.com')).body.message
    ).toMatch(/adresse email/)
  })

  it("refuse un mot de passe publié dans une fuite ; accepte s'il n'y est pas", async () => {
    await mockPwned({ passwords: ['soleil-levant-1999'] })
    const refused = await register('soleil-levant-1999')
    expect(refused.status).toBe(400)
    expect(refused.body.message).toMatch(/fuites de données publiques/)
    expect((await register('une autre phrase solide')).status).toBe(200)
  })

  it("service de contrôle indisponible : l'inscription n'est pas bloquée", async () => {
    await mockPwned({ passwords: ['pluie-sur-nantes-1999'], down: true })
    try {
      expect((await register('pluie-sur-nantes-1999')).status).toBe(200)
    } finally {
      await mockPwned({ down: false })
    }
  })

  it('réinitialisation : règle refusée sans consommer le lien, puis acceptée', async () => {
    const user = await createUser({ email: uniqueEmail('lucie.bernard') })
    const token = 'jeton-reinitialisation-0123456789'
    await db
      .update(schema.users)
      .set({
        resetPasswordToken: hashToken(token),
        resetPasswordExpires: new Date(Date.now() + 3600_000),
      })
      .where(eq(schema.users.id, user.id))
    const client = new ApiClient()
    const local = user.email.split('@')[0]!
    expect(
      (await client.post('/api/auth/reset-password', { token, newPassword: `${local}-2026` }))
        .status
    ).toBe(400)
    expect(
      (
        await client.post('/api/auth/reset-password', {
          token,
          newPassword: 'une phrase toute neuve',
        })
      ).status
    ).toBe(200)
  })

  it('comptes existants : un ancien mot de passe de 8 caractères permet toujours de se connecter', async () => {
    const user = await createUser({ passwordHash: bcrypt.hashSync('ancien08', 4) })
    expect(
      (await new ApiClient().post('/api/auth/login', { email: user.email, password: 'ancien08' }))
        .status
    ).toBe(200)
  })
})
