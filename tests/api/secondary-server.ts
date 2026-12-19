import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { inject } from 'vitest'
import { serverEnv } from './env'

/**
 * Deuxième instance du serveur de test (même build, mêmes bases) : pour tuer un serveur en plein traitement
 * ou lire ses journaux. Le serveur principal (global-setup) n'est pas touché.
 */
export interface SecondaryServer {
  url: string
  logs: string[]
  process: ChildProcess
  stop: (signal?: NodeJS.Signals) => Promise<void>
}

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createServer()
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

export async function startSecondaryServer(extraEnv: Record<string, string> = {}): Promise<SecondaryServer> {
  const port = await freePort()
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const child = spawn(process.execPath, [`${root}.output/server/index.mjs`], {
    cwd: root,
    env: { PATH: process.env.PATH ?? '', ...serverEnv(inject('paymentMockUrl')), PORT: String(port), ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const logs: string[] = []
  child.stdout?.on('data', (chunk: Buffer) => logs.push(chunk.toString()))
  child.stderr?.on('data', (chunk: Buffer) => logs.push(chunk.toString()))
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; i < 150; i++) {
    if (child.exitCode !== null) throw new Error(`serveur secondaire arrêté :\n${logs.join('')}`)
    const ok = await fetch(`${url}/api/health`).then(response => response.ok, () => false)
    if (ok) break
    await new Promise(resolve => setTimeout(resolve, 200))
  }
  return {
    url,
    logs,
    process: child,
    stop: async (signal: NodeJS.Signals = 'SIGTERM') => {
      if (child.exitCode !== null || child.signalCode !== null) return
      const exited = new Promise(resolve => child.once('exit', resolve))
      child.kill(signal)
      await exited
    },
  }
}
