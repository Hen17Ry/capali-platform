import { requireAdmin } from '~~/server/utils/auth'
import { isAdminApiPath, routedPathname } from '~~/server/utils/security'

/**
 * Protège toutes les routes `/api/admin/**` : session valide, compte actif et rôle administrateur relus en base.
 * Aucun contournement, y compris en développement (utiliser `npm run db:seed` pour créer un administrateur).
 * Le chemin testé est celui du routeur (décodé) : `/api/%61dmin/…` est protégé comme `/api/admin/…`.
 * Chaque route d'administration revérifie aussi les droits elle-même (`defineAdminHandler`).
 */
export default defineEventHandler(async (event) => {
  if (!isAdminApiPath(routedPathname(event))) return

  const admin = await requireAdmin(event)
  event.context.adminUser = { id: admin.id }
})
