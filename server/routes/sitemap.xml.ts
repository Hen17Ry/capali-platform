import { getConfig } from '~~/server/utils/config'
import { listSitemapEntries, renderSitemap } from '~~/server/utils/seo'

export default defineEventHandler(async (event) => {
  const origin = getConfig().appUrl || getRequestURL(event).origin
  setHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  setHeader(event, 'Cache-Control', 'public, max-age=3600')
  return renderSitemap(origin, await listSitemapEntries())
})
