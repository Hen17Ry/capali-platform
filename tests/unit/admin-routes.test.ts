import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../..', import.meta.url))
const adminDir = join(root, 'server/api/admin')

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? routeFiles(path) : path.endsWith('.ts') ? [path] : []
  })
}

/**
 * Contre-audit CA-01 : le middleware d'administration a déjà été contourné (chemin encodé). Chaque route
 * d'administration doit donc vérifier les droits elle-même ; une nouvelle route oubliée fait échouer ce test.
 */
describe("routes d'administration", () => {
  const files = routeFiles(adminDir)

  it('existent', () => {
    expect(files.length).toBeGreaterThan(20)
  })

  it.each(files.map((file) => [relative(root, file), file]))(
    '%s vérifie les droits administrateur elle-même',
    (_name, file) => {
      const source = readFileSync(file, 'utf8')
      expect(source).toMatch(/export default defineAdminHandler\(/)
      expect(source).not.toMatch(/defineEventHandler\(/)
    }
  )
})
