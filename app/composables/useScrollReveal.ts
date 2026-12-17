/**
 * Apparition des sections au défilement (classes .reveal et .reveal-stagger).
 *
 * Amélioration progressive : le rendu serveur affiche tout ; le masquage n'est activé (classe .js-reveal sur
 * <html>) qu'une fois la page montée, après avoir rendu visibles les blocs déjà à l'écran pour éviter un
 * clignotement. Rien n'est animé si l'utilisateur a demandé de réduire les animations.
 */
export function useScrollReveal() {
  let observer: IntersectionObserver | null = null

  onMounted(() => {
    if (
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !('IntersectionObserver' in window)
    )
      return

    const elements = Array.from(document.querySelectorAll<HTMLElement>('.reveal, .reveal-stagger'))
    const viewportHeight = window.innerHeight
    for (const element of elements) {
      const { top, bottom } = element.getBoundingClientRect()
      if (top < viewportHeight && bottom > 0) element.classList.add('is-visible')
    }

    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          entry.target.classList.add('is-visible')
          observer?.unobserve(entry.target)
        }
      },
      { threshold: 0.1, rootMargin: '0px 0px -50px 0px' }
    )
    for (const element of elements) {
      if (!element.classList.contains('is-visible')) observer.observe(element)
    }
    document.documentElement.classList.add('js-reveal')
  })

  onUnmounted(() => {
    observer?.disconnect()
    document.documentElement.classList.remove('js-reveal')
  })
}
