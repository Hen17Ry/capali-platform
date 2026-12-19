import { createHash } from 'node:crypto'
import { test as base, expect, type Page } from '@playwright/test'
import { ACCOUNTS, E2E_PASSWORD, E2E_URL } from './env'

export { expect }
export type Account = keyof typeof ACCOUNTS

/** Adresse IP simulée, propre à chaque test : les limites de débit restent actives sans que les tests se gênent. */
function ipFor(seed: string) {
  const hash = createHash('sha256').update(seed).digest()
  return `10.${hash[0]}.${hash[1]}.${(hash[2]! % 250) + 1}`
}

export const test = base.extend<{ ip: string }>({
  // eslint-disable-next-line no-empty-pattern -- signature imposée par Playwright (aucune dépendance)
  ip: async ({}, use, testInfo) => {
    await use(ipFor(`${testInfo.testId}:${testInfo.retry}:${testInfo.repeatEachIndex}`))
  },
  extraHTTPHeaders: async ({ ip }, use) => {
    await use({ 'x-forwarded-for': ip })
  },
})

/** Jeton CSRF (double cookie) déposé par le serveur à la première visite d'une page. */
export async function csrfToken(page: Page) {
  let cookie = (await page.context().cookies()).find(c => c.name === 'capali_csrf')
  if (!cookie) {
    await page.request.get('/robots.txt')
    await page.goto('/mentions-legales')
    cookie = (await page.context().cookies()).find(c => c.name === 'capali_csrf')
  }
  return cookie?.value ?? ''
}

/** Appel d'API avec la session du navigateur (mêmes cookies) et la protection CSRF. */
export async function api(page: Page, method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, data?: unknown) {
  const token = await csrfToken(page)
  return page.request.fetch(path, { method, data, headers: { 'x-csrf-token': token, origin: E2E_URL } })
}

/** Connexion par l'API (le parcours de connexion lui-même est testé dans auth.spec.ts). */
export async function loginAs(page: Page, account: Account) {
  const response = await api(page, 'POST', '/api/auth/login', { email: ACCOUNTS[account], password: E2E_PASSWORD })
  expect(response.status(), `connexion de ${account}`).toBe(200)
}

/**
 * Contenu qui dépasse à droite de l'écran (WCAG 1.4.10, cahier des charges §9.4). Le site masque le défilement
 * horizontal (overflow-x: hidden sur html, body et #app) : un débordement n'y crée pas de barre de défilement, il
 * coupe le contenu. On cherche donc les éléments visibles dont le bord droit dépasse la largeur de l'écran, hors
 * conteneurs qui défilent volontairement (tableaux, listes de catégories) et hors éléments masqués.
 */
export async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth
    const roots = new Set<Element | null>([document.documentElement, document.body, document.getElementById('app'), document.getElementById('__nuxt')])
    const offenders: string[] = []
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0 || rect.right <= width + 1) continue
      const style = getComputedStyle(el)
      if (style.position === 'fixed' || style.visibility === 'hidden' || el.closest('[aria-hidden="true"], .sr-only, .skip-link, dialog:not([open])')) continue
      let parent = el.parentElement
      let clipped = false
      while (parent && !roots.has(parent)) {
        const parentStyle = getComputedStyle(parent)
        if (/(auto|scroll|hidden|clip)/.test(parentStyle.overflowX) || parentStyle.position === 'fixed') {
          clipped = true
          break
        }
        parent = parent.parentElement
      }
      if (clipped) continue
      // Un seul signalement par branche : le premier élément fautif suffit.
      if (offenders.some(entry => entry.startsWith('#'))) break
      const name = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''
      offenders.push(`${el.tagName.toLowerCase()}${name} → ${Math.round(rect.right)}px`)
      if (offenders.length >= 5) break
    }
    return { scrollWidth: Math.max(document.documentElement.scrollWidth, ...offenders.map(o => Number(o.split('→ ')[1]?.replace('px', '')) || 0)), width, offenders }
  })
}
