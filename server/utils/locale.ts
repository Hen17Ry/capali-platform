import { getCookie, type H3Event } from 'h3'

export type AppLocale = 'fr' | 'en'

/** Langue d'interface du visiteur : cookie `i18n_redirected` posé par le sélecteur de langue, français par défaut. */
export function requestLocale(event: H3Event): AppLocale {
  return getCookie(event, 'i18n_redirected') === 'en' ? 'en' : 'fr'
}

/** Chemin de l'interface dans une langue : le français est sans préfixe, l'anglais sous /en. */
export function pathForLocale(locale: AppLocale, path: string): string {
  if (locale !== 'en' || path === '/en' || path.startsWith('/en/')) return path
  return path === '/' ? '/en' : `/en${path}`
}

/** Chemin de l'interface dans la langue du visiteur (retours de paiement, redirections OAuth). */
export function localizedPath(event: H3Event, path: string): string {
  return pathForLocale(requestLocale(event), path)
}
