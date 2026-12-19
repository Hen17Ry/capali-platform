#!/usr/bin/env node
/* eslint-disable no-console -- outil en ligne de commande */
/**
 * Rapport local de comparaison avant / après (docs/qa/VISUAL_COMPARISON.md), sans dépendance.
 *   node tests/e2e/visual/report.mjs qa-evidence/before qa-evidence/after [qa-evidence/index.html]
 * Lit results.jsonl et shots/ des deux captures (npm run qa:visual), écrit une page HTML statique qui place côte à
 * côte les captures d'un même écran, à la même largeur, avec les mêmes données fictives. Les images restent dans
 * qa-evidence/ (ignoré par Git) : rien n'est ajouté au dépôt.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'

const [beforeDir, afterDir, outFile = 'qa-evidence/index.html'] = process.argv.slice(2)
if (!beforeDir || !afterDir) {
  console.error('Usage : node tests/e2e/visual/report.mjs <capture avant> <capture après> [sortie.html]')
  process.exit(1)
}

/** Dernière mesure par écran et largeur (une reprise remplace la précédente). */
function load(dir) {
  const rows = new Map()
  for (const line of readFileSync(resolve(dir, 'results.jsonl'), 'utf8').split('\n')) {
    if (!line.trim()) continue
    const row = JSON.parse(line)
    rows.set(`${row.role}/${row.name}/${row.lang}/${row.width}`, row)
  }
  return rows
}

function summary(rows) {
  const list = [...rows.values()]
  const overflow = list.filter(row => row.overflow && row.overflow.scrollWidth > row.overflow.width + 1)
  const analysed = list.filter(row => Array.isArray(row.axe))
  const rules = new Map()
  for (const row of analysed) for (const violation of row.axe) rules.set(violation.id, (rules.get(violation.id) ?? 0) + 1)
  return { measures: list.length, overflow: overflow.length, analysed: analysed.length, clean: analysed.filter(row => !row.axe.length).length, rules }
}

const escape = value => String(value).replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char])
const before = load(beforeDir)
const after = load(afterDir)
const outDir = dirname(resolve(outFile))
const image = (dir, shot) => (shot && existsSync(resolve(dir, 'shots', shot)) ? relative(outDir, resolve(dir, 'shots', shot)) : null)

const [sb, sa] = [summary(before), summary(after)]
const ruleIds = [...new Set([...sb.rules.keys(), ...sa.rules.keys()])].sort()

const screens = [...after.values()].filter(row => row.shot).sort((a, b) => `${a.role}${a.name}${a.lang}${a.width}`.localeCompare(`${b.role}${b.name}${b.lang}${b.width}`))
const cards = screens.map((row) => {
  const key = `${row.role}/${row.name}/${row.lang}/${row.width}`
  const old = before.get(key)
  const cell = (dir, data) => {
    if (!data) return '<div class="missing">Écran absent de cette capture</div>'
    const src = image(dir, data.shot)
    const issues = (data.axe ?? []).map(v => `${v.id} (${v.nodes})`).join(', ') || 'aucune violation axe'
    const clipped = data.overflow && data.overflow.scrollWidth > data.overflow.width + 1 ? ` · contenu coupé (${data.overflow.scrollWidth} px)` : ''
    return `<figure>${src ? `<a href="${escape(src)}"><img loading="lazy" src="${escape(src)}" alt=""></a>` : '<div class="missing">Pas de capture</div>'}<figcaption>${escape(issues)}${escape(clipped)}</figcaption></figure>`
  }
  return `<section id="${escape(key)}"><h2>${escape(row.role)} · ${escape(row.name)} · ${escape(row.lang.toUpperCase())} · ${row.width} px</h2><div class="pair"><div><h3>Avant</h3>${cell(beforeDir, old)}</div><div><h3>Après</h3>${cell(afterDir, row)}</div></div></section>`
})

const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>CAP ALI · Comparaison avant / après</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;margin:0;padding:24px;color:#1f2421;background:#f6f7f5}
h1{font-size:24px;margin:0 0 8px}table{border-collapse:collapse;margin:16px 0;background:#fff}
th,td{border:1px solid #d5d9d5;padding:6px 10px;text-align:left}section{background:#fff;border:1px solid #d5d9d5;border-radius:8px;padding:16px;margin:16px 0}
h2{font-size:16px;margin:0 0 12px}h3{font-size:13px;margin:0 0 6px;color:#4b524d}.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}
figure{margin:0}img{width:100%;max-height:900px;object-fit:cover;object-position:top;border:1px solid #d5d9d5}
figcaption{font-size:12px;color:#4b524d;margin-top:4px}.missing{padding:40px;text-align:center;color:#4b524d;border:1px dashed #9aa19c}
</style></head><body>
<h1>Comparaison avant / après (mission 5)</h1>
<p>Mêmes données fictives, mêmes écrans, mêmes largeurs. Captures pleine page à 375 et 1 280 px ; contrôle du contenu coupé à 320, 375, 390, 768, 1 024, 1 280 et 1 440 px.</p>
<table><thead><tr><th scope="col">Mesure</th><th scope="col">Avant</th><th scope="col">Après</th></tr></thead><tbody>
<tr><td>Mesures (écran × largeur)</td><td>${sb.measures}</td><td>${sa.measures}</td></tr>
<tr><td>Contenu coupé à droite</td><td>${sb.overflow}</td><td>${sa.overflow}</td></tr>
<tr><td>Captures analysées par axe-core</td><td>${sb.analysed}</td><td>${sa.analysed}</td></tr>
<tr><td>… sans aucune violation</td><td>${sb.clean}</td><td>${sa.clean}</td></tr>
${ruleIds.map(id => `<tr><td>Règle axe « ${escape(id)} » (captures)</td><td>${sb.rules.get(id) ?? 0}</td><td>${sa.rules.get(id) ?? 0}</td></tr>`).join('\n')}
</tbody></table>
${cards.join('\n')}
</body></html>
`
writeFileSync(outFile, html)
console.log(`Rapport écrit : ${outFile} (${screens.length} écrans)`)
