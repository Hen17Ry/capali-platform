/**
 * Protection des pages selon la session (sessions Redis, cookie HttpOnly) :
 * - /admin/* : membre connecté et administrateur ;
 * - /dashboard/* : membre connecté ;
 * - /auth/* : redirection vers l'espace du membre s'il est déjà connecté (sauf liens reçus par email).
 * Les chemins sont comparés sans le préfixe de langue (/en/…) et les redirections restent dans la langue choisie.
 * Les routes d'API vérifient toujours elles-mêmes les droits : ce middleware ne protège que l'affichage.
 */
const LOCALE_PREFIX = /^\/en(?=\/|$)/

export default defineNuxtRouteMiddleware(async (to) => {
  const auth = useAuth()
  if (auth.isLoading.value) await auth.init()

  const localePath = useLocalePath()
  const path = to.path.replace(LOCALE_PREFIX, '') || '/'
  const isAuth = auth.isAuthenticated.value
  const isAdmin = auth.isAdmin.value
  const toLogin = () => navigateTo(`${localePath('/auth/login')}?redirect=${encodeURIComponent(to.fullPath)}`)

  if (path === '/admin' || path.startsWith('/admin/')) {
    if (!isAuth) return toLogin()
    if (!isAdmin) return navigateTo(localePath('/'))
  }

  if ((path === '/dashboard' || path.startsWith('/dashboard/')) && !isAuth) return toLogin()

  // Exceptions : les liens reçus par email (confirmation d'adresse, réinitialisation) servent aussi une fois connecté.
  const emailLinkPage = path === '/auth/verify-email' || path === '/auth/reset-password'
  if (path.startsWith('/auth/') && isAuth && !emailLinkPage) {
    return navigateTo(localePath(isAdmin ? '/admin' : '/dashboard'))
  }
})
