import { appendFileSync, mkdirSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { horizontalOverflow, loginAs, test, type Account } from '../fixtures'

/**
 * Preuves visuelles (npm run qa:visual) : chaque écran, sept largeurs. Pour chaque largeur, contrôle du défilement
 * horizontal ; à 375 et 1 280 px, capture pleine page et analyse axe-core (WCAG 2.1 A et AA). Résultats dans
 * $CAPALI_CAPTURE_DIR (results.jsonl + images). Ce n'est pas un test bloquant : il mesure.
 */
const OUT = process.env.CAPALI_CAPTURE_DIR ?? ''
/** CAPALI_CAPTURE_MODE=overflow : contrôle des débordements seulement (ni capture ni axe). */
const OVERFLOW_ONLY = process.env.CAPALI_CAPTURE_MODE === 'overflow'
const RESULTS = OVERFLOW_ONLY ? 'overflow.jsonl' : 'results.jsonl'
const WIDTHS = [320, 375, 390, 768, 1024, 1280, 1440]
const SHOTS = new Set([375, 1280])
const EN_WIDTHS = [320, 375, 1280]

type Route = { name: string, path: string, en?: boolean }

function firstId(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstId(item)
      if (found) return found
    }
    return undefined
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.id === 'string') return record.id
    if (typeof record._id === 'string') return record._id
    for (const key of ['data', 'items', 'mentors', 'resources', 'events', 'threads', 'users', 'conversations', 'messages', 'galleries']) {
      if (key in record) {
        const found = firstId(record[key])
        if (found) return found
      }
    }
  }
  return undefined
}

async function idFrom(page: Page, path: string) {
  const response = await page.request.get(path)
  return response.ok() ? firstId(await response.json()) : undefined
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => undefined)
  await page.evaluate(() => document.fonts?.ready)
  // Défilement progressif : charge les images différées (loading="lazy") avant la capture pleine page.
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += Math.round(window.innerHeight * 0.8)) {
      window.scrollTo(0, y)
      await new Promise(resolve => setTimeout(resolve, 60))
    }
    window.scrollTo(0, 0)
  })
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => undefined)
  await page.waitForTimeout(200)
}

async function capture(page: Page, role: string, routes: Route[]) {
  mkdirSync(`${OUT}/shots`, { recursive: true })
  for (const route of routes) {
    for (const lang of route.en ? ['fr', 'en'] : ['fr']) {
      const widths = lang === 'en' ? EN_WIDTHS : WIDTHS
      const url = lang === 'en' ? (route.path === '/' ? '/en' : `/en${route.path}`) : route.path
      for (const width of widths) {
        await page.setViewportSize({ width, height: width < 768 ? 800 : 900 })
        const record: Record<string, unknown> = { role, name: route.name, lang, width, url }
        try {
          const response = await page.goto(url)
          await settle(page)
          record.status = response?.status()
          record.finalPath = new URL(page.url()).pathname
          record.overflow = await horizontalOverflow(page)
          if (SHOTS.has(width) && !OVERFLOW_ONLY) {
            const file = `${role}__${route.name}__${lang}__${width}.jpg`
            await page.screenshot({ path: `${OUT}/shots/${file}`, fullPage: true, type: 'jpeg', quality: 70 })
            record.shot = file
            const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
            record.axe = axe.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ')) }))
          }
        }
        catch (error) {
          record.error = (error as Error).message.split('\n')[0]
        }
        appendFileSync(`${OUT}/${RESULTS}`, JSON.stringify(record) + '\n')
      }
    }
  }
}

test.describe.configure({ mode: 'serial' })
test.use({ reducedMotion: 'reduce' })

test('public', async ({ page }) => {
  test.setTimeout(30 * 60_000)
  const mentor = await idFrom(page, '/api/mentors')
  const resource = await idFrom(page, '/api/resources')
  const event = await idFrom(page, '/api/events')
  const thread = await idFrom(page, '/api/forum/threads')
  await capture(page, 'public', [
    { name: 'home', path: '/', en: true },
    { name: 'mentors', path: '/mentors', en: true },
    { name: 'mentor-detail', path: `/mentors/${mentor}`, en: true },
    { name: 'orientation', path: '/orientation', en: true },
    { name: 'resources', path: '/resources', en: true },
    { name: 'resource-detail', path: `/resources/${resource}` },
    { name: 'events', path: '/events', en: true },
    { name: 'event-detail', path: `/events/${event}`, en: true },
    { name: 'forum', path: '/forum', en: true },
    { name: 'forum-thread', path: `/forum/${thread}` },
    { name: 'galleries', path: '/galleries' },
    { name: 'login', path: '/auth/login', en: true },
    { name: 'register', path: '/auth/register', en: true },
    { name: 'forgot-password', path: '/auth/forgot-password' },
    { name: 'reset-password', path: '/auth/reset-password?token=jeton-invalide' },
    { name: 'verify-email', path: '/auth/verify-email?token=jeton-invalide' },
    { name: 'legal', path: '/mentions-legales' },
    { name: 'privacy', path: '/politique-confidentialite' },
    { name: 'terms', path: '/conditions-utilisation' },
    { name: 'donate-success', path: '/donate/success' },
    { name: 'unsubscribe', path: '/unsubscribe' },
    { name: 'not-found', path: '/page-inexistante', en: true },
  ])
})

const MEMBER_ROUTES = async (page: Page): Promise<Route[]> => {
  const conversation = await idFrom(page, '/api/messages/conversations')
  const mentor = await idFrom(page, '/api/mentors')
  return [
    { name: 'dashboard', path: '/dashboard', en: true },
    { name: 'mentorship', path: '/dashboard/mentorship', en: true },
    { name: 'dash-mentors', path: '/dashboard/mentors' },
    { name: 'dash-mentor-detail', path: `/dashboard/mentors/${mentor}` },
    { name: 'messages', path: '/dashboard/messages' },
    ...(conversation ? [{ name: 'conversation', path: `/dashboard/messages/${conversation}` }] : []),
    { name: 'notifications', path: '/dashboard/notifications' },
    { name: 'profile', path: '/dashboard/profile', en: true },
  ]
}

for (const role of ['member', 'newMember'] as Account[]) {
  test(role, async ({ page }) => {
    test.setTimeout(30 * 60_000)
    await loginAs(page, role)
    await capture(page, role, await MEMBER_ROUTES(page))
  })
}

test('mentor', async ({ page }) => {
  test.setTimeout(30 * 60_000)
  await loginAs(page, 'mentor')
  await capture(page, 'mentor', [
    { name: 'dashboard', path: '/dashboard' },
    { name: 'requests', path: '/dashboard/requests' },
    { name: 'mentorship', path: '/dashboard/mentorship' },
    { name: 'profile', path: '/dashboard/profile' },
  ])
})

test('admin', async ({ page }) => {
  test.setTimeout(40 * 60_000)
  await loginAs(page, 'admin')
  const user = await idFrom(page, '/api/admin/users?search=Yao')
  const event = await idFrom(page, '/api/admin/events')
  const resource = await idFrom(page, '/api/admin/resources')
  const message = await idFrom(page, '/api/admin/messages')
  await capture(page, 'admin', [
    { name: 'dashboard', path: '/admin', en: true },
    { name: 'users', path: '/admin/users', en: true },
    { name: 'user-detail', path: `/admin/users/${user}` },
    { name: 'mentors', path: '/admin/mentors' },
    { name: 'moderation', path: '/admin/moderation' },
    { name: 'resources', path: '/admin/resources' },
    { name: 'resource-new', path: '/admin/resources/new' },
    { name: 'resource-edit', path: `/admin/resources/${resource}/edit` },
    { name: 'events', path: '/admin/events' },
    { name: 'event-new', path: '/admin/events/new' },
    { name: 'event-edit', path: `/admin/events/${event}/edit` },
    { name: 'event-attendees', path: `/admin/events/${event}/attendees` },
    { name: 'galleries', path: '/admin/galleries' },
    { name: 'gallery-new', path: '/admin/galleries/new' },
    { name: 'donations', path: '/admin/donations' },
    { name: 'payments', path: '/admin/payments' },
    { name: 'emails', path: '/admin/emails' },
    { name: 'newsletter', path: '/admin/newsletter' },
    { name: 'messages', path: '/admin/messages' },
    ...(message ? [{ name: 'message-detail', path: `/admin/messages/${message}` }] : []),
    { name: 'audit', path: '/admin/audit' },
  ])
})
