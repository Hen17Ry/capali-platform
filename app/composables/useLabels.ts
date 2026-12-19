/**
 * Libellés traduits des valeurs stockées (statut d'un membre, sujet d'aide, thème, catégorie du forum). Une valeur
 * inconnue (sujet libre saisi par un mentor, ancienne catégorie) est affichée telle quelle : jamais de clé brute.
 */
export function useLabels() {
  const { t, te } = useI18n()
  const label = (prefix: string, value: string | null | undefined, fallback = '—') => {
    if (!value) return fallback
    const key = `${prefix}.${value}`
    return te(key) ? t(key) : value
  }
  return {
    statusLabel: (value: string | null | undefined) => label('common.status', value),
    topicLabel: (value: string | null | undefined) => label('common.topics', value),
    themeLabel: (value: string | null | undefined) => label('common.themes', value),
    categoryLabel: (value: string | null | undefined) => label('common.themes', value),
    resourceTypeLabel: (value: string | null | undefined) => label('content.resource_meta.types', value),
    resourceLevelLabel: (value: string | null | undefined) => label('content.resource_meta.levels', value),
    resourceCountryLabel: (value: string | null | undefined) => label('content.resource_meta.countries', value),
  }
}
