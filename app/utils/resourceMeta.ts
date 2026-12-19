/** Valeurs des ressources (mêmes listes que les énumérations du schéma) et pictogrammes associés. */
export const RESOURCE_THEMES = ['logement', 'banque', 'etudes', 'emploi', 'vie_quotidienne', 'sante', 'orientation', 'droits'] as const
export const RESOURCE_TYPES = ['article', 'video', 'webinar'] as const
export const RESOURCE_LEVELS = ['predeparture', 'first_month', 'installed'] as const
export const RESOURCE_COUNTRIES = ['benin', 'france', 'both'] as const

export const RESOURCE_THEME_EMOJIS: Record<string, string> = {
  logement: '🏠', banque: '🏦', etudes: '🎓', emploi: '💼', vie_quotidienne: '🛒', sante: '🏥', orientation: '🧭', droits: '⚖️',
}
