import { isGoogleAuthEnabled } from '~~/server/utils/googleAuth'

/** Moyens de connexion disponibles : le bouton Google n'est affiché que si le client OAuth est configuré. */
export default defineEventHandler(() => ({ data: { google: isGoogleAuthEnabled() } }))
