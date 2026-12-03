import { getRequestURL } from 'h3'
import { requireAdmin } from '~~/server/utils/auth'

/**
 * Protège toutes les routes `/api/admin/**` : session valide, compte actif et rôle administrateur relus en base.
 * Aucun contournement, y compris en développement (utiliser `npm run db:seed` pour créer un administrateur).
 */
export default defineEventHandler(async (event) => {
  const { pathname } = getRequestURL(event)
  if (pathname !== '/api/admin' && !pathname.startsWith('/api/admin/')) return

  const admin = await requireAdmin(event)
  event.context.adminUser = { id: admin.id }
})
