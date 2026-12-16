/**
 * URL absolue d'une image ou d'une page (Open Graph, partage) : les chemins internes (/s3/…) sont préfixés par
 * l'URL publique du site. À appeler dans le setup ; la fonction renvoyée peut l'être ensuite n'importe où.
 * Elle renvoie undefined si la valeur est vide, pour garder la valeur par défaut d'app.vue.
 */
export function useAbsoluteUrl() {
  const origin = (useRuntimeConfig().public.appUrl || useRequestURL().origin).replace(/\/$/, '')
  return (path: string | null | undefined): string | undefined => {
    if (!path) return undefined
    if (/^https?:\/\//i.test(path)) return path
    return origin + (path.startsWith('/') ? path : `/${path}`)
  }
}
