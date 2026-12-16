import { getConfig } from '~~/server/utils/config'
import { renderRobots } from '~~/server/utils/seo'

export default defineEventHandler((event) => {
  const origin = getConfig().appUrl || getRequestURL(event).origin
  setHeader(event, 'Content-Type', 'text/plain; charset=utf-8')
  setHeader(event, 'Cache-Control', 'public, max-age=86400')
  return renderRobots(origin)
})
