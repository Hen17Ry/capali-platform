/**
 * Sujets sur lesquels un mentor propose son aide. Les valeurs sont celles proposées à l'inscription ; un mentor
 * peut aussi saisir des sujets libres depuis son profil, affichés tels quels.
 */
export const MENTOR_TOPICS = [
  { value: 'logement', label: 'Logement', icon: '🏠' },
  { value: 'etudes', label: 'Études', icon: '📚' },
  { value: 'emploi', label: 'Emploi', icon: '💼' },
  { value: 'administratif', label: 'Démarches administratives', icon: '📋' },
  { value: 'vie_quotidienne', label: 'Vie quotidienne', icon: '🛒' },
  { value: 'sante', label: 'Santé', icon: '🏥' },
  { value: 'integration', label: 'Intégration sociale', icon: '🤝' },
  { value: 'orientation', label: 'Orientation', icon: '🧭' },
] as const

const LABELS = new Map<string, string>(MENTOR_TOPICS.map((topic) => [topic.value, topic.label]))

/** Libellé lisible d'un sujet : « vie_quotidienne » → « Vie quotidienne » ; un sujet libre est rendu tel quel. */
export function mentorTopicLabel(value: string): string {
  return LABELS.get(value) ?? value
}

/** Modes d'accompagnement d'un mentor, en texte (jamais par la seule couleur). */
export function mentorModesLabel(mentor: {
  acceptsRemote?: boolean | null
  acceptsInperson?: boolean | null
}): string {
  if (mentor.acceptsRemote && mentor.acceptsInperson) return 'À distance ou en présentiel'
  if (mentor.acceptsInperson) return 'En présentiel'
  return 'À distance'
}
