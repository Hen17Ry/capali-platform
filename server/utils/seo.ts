import { desc, eq } from 'drizzle-orm'
import { db } from '../db'
import { events, galleries, resources } from '../db/schema'

/** Pages publiques fixes, dans l'ordre d'importance. */
export const STATIC_PUBLIC_PATHS = [
  '/', '/mentors', '/resources', '/events', '/galleries', '/forum', '/orientation',
  '/mentions-legales', '/politique-confidentialite', '/conditions-utilisation',
] as const

/** Espaces privés : jamais indexés (robots.txt + en-tête X-Robots-Tag). */
export const PRIVATE_PATH_PREFIXES = ['/admin', '/dashboard', '/api', '/auth', '/account-deleted', '/unsubscribe', '/donate/success'] as const

export interface SitemapEntry { path: string, lastmod?: Date | null }

/**
 * Contenus éditoriaux publiés (ressources, événements, galeries). Les fiches de mentors et les sujets du forum,
 * rédigés par des membres, ne sont pas poussés vers les moteurs de recherche.
 */
export async function listSitemapEntries(): Promise<SitemapEntry[]> {
  const [resourceRows, eventRows, galleryRows] = await Promise.all([
    db.select({ id: resources.id, updatedAt: resources.updatedAt }).from(resources)
      .where(eq(resources.isDraft, false)).orderBy(desc(resources.updatedAt)).limit(5000),
    db.select({ id: events.id, updatedAt: events.createdAt }).from(events).orderBy(desc(events.eventDate)).limit(5000),
    db.select({ id: galleries.id, updatedAt: galleries.updatedAt }).from(galleries).orderBy(desc(galleries.updatedAt)).limit(5000),
  ])
  return [
    ...STATIC_PUBLIC_PATHS.map(path => ({ path })),
    ...resourceRows.map(row => ({ path: `/resources/${row.id}`, lastmod: row.updatedAt })),
    ...eventRows.map(row => ({ path: `/events/${row.id}`, lastmod: row.updatedAt })),
    ...galleryRows.map(row => ({ path: `/galleries/${row.id}`, lastmod: row.updatedAt })),
  ]
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function renderSitemap(origin: string, entries: SitemapEntry[]): string {
  const urls = entries.map(({ path, lastmod }) =>
    `  <url><loc>${escapeXml(origin + path)}</loc>${lastmod ? `<lastmod>${lastmod.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

export function renderRobots(origin: string): string {
  return [
    'User-agent: *',
    ...PRIVATE_PATH_PREFIXES.map(prefix => `Disallow: ${prefix}`),
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n')
}
