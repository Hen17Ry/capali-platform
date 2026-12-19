declare module '#app' {
  interface PageMeta {
    /** Titre affiché par les mises en page (texte fixe, ancien usage). */
    title?: string
    /** Clé i18n du titre affiché par les mises en page (espace membre, administration). */
    titleKey?: string
  }
}

export {}
