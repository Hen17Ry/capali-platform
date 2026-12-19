const PARIS_WEEKDAY = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Paris', weekday: 'short' })

/** Jour de la semaine à Paris (`Mon` … `Sun`). */
export function parisWeekday(date: Date): string {
  return PARIS_WEEKDAY.format(date)
}

/** Ajoute des jours ouvrés (lundi à vendredi, heure de Paris) ; les jours fériés ne sont pas décomptés. */
export function addBusinessDays(from: Date, days: number): Date {
  const result = new Date(from)
  let added = 0
  while (added < days) {
    result.setTime(result.getTime() + 24 * 60 * 60 * 1000)
    const weekday = parisWeekday(result)
    if (weekday !== 'Sat' && weekday !== 'Sun') added++
  }
  return result
}
