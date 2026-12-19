import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { baseCompile } from '@intlify/message-compiler'
import { describe, expect, it } from 'vitest'
import { I18N_NAMESPACES } from '~~/i18n/namespaces'
import SERVER_MESSAGES_EN from '~~/i18n/server-messages.en.json'

/**
 * Cohérence des traductions (mission 4 §14) : mêmes clés en français et en anglais, aucune valeur vide, mêmes
 * paramètres et mêmes formes plurielles, aucune clé utilisée par l'interface qui n'existe pas, et une traduction
 * anglaise pour chaque message d'erreur écrit en dur dans le serveur.
 */
type Tree = { [key: string]: string | Tree }

const load = (locale: string, ns: string): Tree => JSON.parse(readFileSync(`i18n/locales/${locale}/${ns}.json`, 'utf8'))

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') out.set(path, value)
    else for (const [k, v] of flatten(value, path)) out.set(k, v)
  }
  return out
}

const fr = new Map<string, string>()
const en = new Map<string, string>()
for (const ns of I18N_NAMESPACES) {
  for (const [k, v] of flatten(load('fr', ns))) fr.set(k, v)
  for (const [k, v] of flatten(load('en', ns))) en.set(k, v)
}

const params = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort()
const plurals = (text: string) => text.split(' | ').length

function files(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? files(path, ext) : ext.test(name) ? [path] : []
  })
}

describe('fichiers de traduction', () => {
  it('chaque domaine a les mêmes clés en français et en anglais', () => {
    expect([...en.keys()].filter(key => !fr.has(key))).toEqual([])
    expect([...fr.keys()].filter(key => !en.has(key))).toEqual([])
  })

  it('aucune traduction vide', () => {
    expect([...fr].filter(([, v]) => !v.trim()).map(([k]) => `fr:${k}`)).toEqual([])
    expect([...en].filter(([, v]) => !v.trim()).map(([k]) => `en:${k}`)).toEqual([])
  })

  it('mêmes paramètres et mêmes formes plurielles dans les deux langues', () => {
    const mismatched = [...fr].filter(([key, value]) => {
      const other = en.get(key)
      return other !== undefined && (params(value).join() !== params(other).join() || plurals(value) !== plurals(other))
    }).map(([key]) => key)
    expect(mismatched).toEqual([])
  })

  it('chaque message se compile avec vue-i18n (caractères réservés @ { } | échappés)', () => {
    // Le compilateur est celui qu'utilise l'application à l'exécution : un « @ » non échappé (adresse email, mention)
    // fait échouer le rendu de la page entière (erreur 500), ce que les autres contrôles ne voient pas.
    const broken: string[] = []
    for (const [locale, messages] of [['fr', fr], ['en', en]] as const) {
      for (const [key, text] of messages) {
        const errors: string[] = []
        baseCompile(text, { onError: error => errors.push(error.message) })
        if (errors.length) broken.push(`${locale} ${key} : ${errors[0]}`)
      }
    }
    expect(broken).toEqual([])
  })

  it("toute clé écrite en clair dans l'interface existe", () => {
    const missing: string[] = []
    for (const file of files('app', /\.(vue|ts)$/)) {
      const source = readFileSync(file, 'utf8')
      // $t('a.b'), t('a.b'), te('a.b') : clés littérales uniquement (les clés construites sont vérifiées par leurs tests).
      for (const match of source.matchAll(/(?<![\w.])\$?te?\(\s*'([a-z_]+(?:\.[\w-]+)+)'/g)) {
        const key = match[1]!
        if (!fr.has(key) && ![...fr.keys()].some(existing => existing.startsWith(`${key}.`))) missing.push(`${file}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })
})

describe('messages du serveur en anglais', () => {
  it("chaque message d'erreur écrit en dur dans le serveur a sa traduction", () => {
    const dictionary = SERVER_MESSAGES_EN as Record<string, string>
    const missing: string[] = []
    for (const file of files('server', /\.ts$/)) {
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(/httpError\(\s*\d+\s*,\s*'((?:\\'|[^'])*)'/g)) {
        const message = match[1]!.replace(/\\'/g, '\'')
        if (!dictionary[message]) missing.push(`${file}: ${message}`)
      }
    }
    expect(missing).toEqual([])
  })

  it('aucune traduction vide ni identique au français pour une phrase', () => {
    const suspicious = Object.entries(SERVER_MESSAGES_EN as Record<string, string>)
      .filter(([source, target]) => !target.trim() || (source === target && source.includes(' ')))
    expect(suspicious).toEqual([])
  })
})
