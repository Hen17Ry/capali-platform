/**
 * URL publique du site, pour les liens absolus (partage, balises canoniques, Open Graph).
 * Elle vient de `NUXT_PUBLIC_APP_URL` et non de l'en-tête `Host` : une page mise en cache ne doit jamais
 * contenir un domaine choisi par le visiteur (empoisonnement de cache).
 */
export function useSiteUrl(): string {
  const configured = useRuntimeConfig().public.appUrl as string | undefined
  if (configured) return configured.replace(/\/+$/, '')
  return useRequestURL().origin
}
