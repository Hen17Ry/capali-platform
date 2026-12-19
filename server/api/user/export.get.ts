import { exportUserData } from '~~/server/utils/account'
import { requireUser } from '~~/server/utils/auth'
import { checkRateLimit } from '~~/server/utils/rateLimit'

/** Téléchargement de toutes les données personnelles du membre, au format JSON (RGPD, portabilité). */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await checkRateLimit(event, 'export-data', { windowSeconds: 3600, maxRequests: 5, key: user.id })

  const data = await exportUserData(user.id)
  const date = new Date().toISOString().slice(0, 10)
  setResponseHeaders(event, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="capali-mes-donnees-${date}.json"`,
    'Cache-Control': 'no-store',
  })
  return JSON.stringify(data, null, 2)
})
