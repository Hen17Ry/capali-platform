/** Mise en forme des événements dans les emails (lieu, date en heure de Paris). */
export function formatEventLocation(evt: { type: string, city: string | null, registrationUrl: string | null }): string {
  return evt.type === 'online'
    ? (evt.registrationUrl || 'Lien communiqué avant l\'événement')
    : (evt.city || 'Lieu communiqué avant l\'événement')
}

export function formatEventDate(date: Date | string): string {
  return new Date(date).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full', timeStyle: 'short' })
}
