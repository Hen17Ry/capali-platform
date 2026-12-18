import { defineAdminHandler } from '~~/server/utils/auth'
import { outboxOverview } from '~~/server/utils/emailOutbox'

/** Diagnostic de la file d'envoi : volumes par état, retard, derniers échecs (adresses masquées). */
export default defineAdminHandler(async () => outboxOverview())
