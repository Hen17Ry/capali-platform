import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = fileURLToPath(new URL('../..', import.meta.url))
const appDir = join(root, 'app')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(vue|ts)$/.test(name) ? [path] : []
  })
}

/** Code sans commentaires (la documentation peut citer « window.confirm » qu'elle remplace). */
function withoutComments(source: string) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
}

/** Appel d'une fonction globale : ni méthode (`.confirm(`) ni partie d'un autre nom (`onConfirm(`). */
const call = (name: string) => new RegExp(`(?<![\\w.$])${name}\\s*\\(`, 'g')

/**
 * Mission 5 : les fenêtres natives alert, confirm et prompt sont remplacées par useConfirm et useToast
 * (fenêtre <dialog> accessible, traduite, cohérente). Une réintroduction fait échouer ce test.
 */
describe('fenêtres natives du navigateur', () => {
  const files = sourceFiles(appDir).map(path => ({ path, name: relative(root, path), source: withoutComments(readFileSync(path, 'utf8')) }))

  it('le dossier app est analysé', () => {
    expect(files.length).toBeGreaterThan(50)
  })

  it.each(files.map(file => [file.name, file]))('%s n’utilise ni alert ni prompt', (_name, file) => {
    expect(file.source).not.toMatch(/window\.(alert|confirm|prompt)\b/)
    expect(file.source.match(call('alert')) ?? []).toEqual([])
    expect(file.source.match(call('prompt')) ?? []).toEqual([])
  })

  it.each(files.filter(file => call('confirm').test(file.source)).map(file => [file.name, file]))(
    '%s : confirm() vient de useConfirm',
    (_name, file) => {
      expect(file.source).toMatch(/const\s+(confirm|\{\s*confirm\s*\})\s*=\s*useConfirm\(\)|function confirm\(/)
    },
  )
})
