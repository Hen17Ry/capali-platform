import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Configuration de déploiement : les dossiers que la pile de production écrit à côté du code (sauvegardes) ne doivent
 * jamais entrer dans le contexte de build Docker. Sinon `docker compose build` échoue sur un serveur qui a déjà des
 * sauvegardes (dossiers de root illisibles) ou copie les bases dans l'étape de build.
 */
const compose = readFileSync('docker-compose.prod.yml', 'utf8')
const ignored = readFileSync('.dockerignore', 'utf8').split('\n').map(line => line.trim()).filter(line => line && !line.startsWith('#'))

describe('docker-compose.prod.yml et .dockerignore', () => {
  it('chaque dossier local monté en écriture par la pile est exclu du contexte de build', () => {
    const hostDirs = [...compose.matchAll(/^\s+- \.\/([\w./-]+):\/[\w/-]+\s*$/gm)].map(match => match[1]!.replace(/\/$/, ''))
    expect(hostDirs).toContain('backups')
    expect(hostDirs.filter(dir => !ignored.includes(dir))).toEqual([])
  })

  it('journaux des conteneurs dans journald (rétention de 89 jours fixée sur le serveur)', () => {
    expect(compose).toMatch(/x-logging: &logging\n\s+driver: journald/)
    const journald = readFileSync('deploy/journald-capali.conf', 'utf8')
    expect(journald).toMatch(/^MaxRetentionSec=89day$/m)
  })
})
