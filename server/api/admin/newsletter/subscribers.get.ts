import { newsletterAudience } from '~~/server/utils/newsletter'
import { defineAdminHandler } from '~~/server/utils/auth'

// Accès réservé aux administrateurs (defineAdminHandler et server/middleware/admin.ts).
export default defineAdminHandler(() => newsletterAudience())
