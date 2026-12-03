import { newsletterAudience } from '~~/server/utils/newsletter'

// Accès réservé aux administrateurs (server/middleware/admin.ts).
export default defineEventHandler(() => newsletterAudience())
