import { describe, expect, it } from 'vitest'
import { renderRobots, renderSitemap } from '~~/server/utils/seo'

describe('robots.txt', () => {
  it('ferme les espaces privés et annonce le sitemap', () => {
    const robots = renderRobots('https://capali.example')
    for (const path of ['/admin', '/dashboard', '/api', '/auth']) expect(robots).toContain(`Disallow: ${path}`)
    expect(robots).toContain('Sitemap: https://capali.example/sitemap.xml')
    expect(robots).not.toMatch(/^Disallow: \/$/m)
  })
})

describe('sitemap.xml', () => {
  it('liste des URL absolues, échappées, avec leur date', () => {
    const xml = renderSitemap('https://capali.example', [
      { path: '/' },
      { path: '/resources/a&b', lastmod: new Date('2026-11-02T10:00:00Z') },
    ])
    expect(xml).toContain('<loc>https://capali.example/</loc>')
    expect(xml).toContain('<loc>https://capali.example/resources/a&amp;b</loc><lastmod>2026-11-02</lastmod>')
    expect(xml.startsWith('<?xml')).toBe(true)
  })
})
