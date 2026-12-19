/**
 * Coordonnées affichées dans le pied de page et les pages légales. Les adresses viennent de la configuration
 * (NUXT_PUBLIC_CONTACT_EMAIL, NUXT_PUBLIC_PRIVACY_EMAIL) ; à défaut, celles déjà publiées par l'association.
 * Directeur de la publication et hébergeur : uniquement depuis la configuration, jamais inventés.
 */
export function useLegalInfo() {
  const config = useRuntimeConfig().public
  const legal = (config.legal ?? {}) as { publicationDirector?: string, hostName?: string, hostAddress?: string, hostUrl?: string }
  return {
    contactEmail: config.contactEmail || 'hello@capali.org',
    privacyEmail: config.privacyEmail || config.contactEmail || 'privacy@capali.org',
    publicationDirector: legal.publicationDirector ?? '',
    host: legal.hostName ? { name: legal.hostName, address: legal.hostAddress ?? '', url: legal.hostUrl ?? '' } : null,
  }
}
