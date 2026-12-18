/**
 * Dates, nombres et montants mis en forme dans la langue de l'interface (fr-FR ou en-GB), toujours dans le fuseau
 * de Paris : un événement « à 18 h » l'est pour tout le monde, quel que soit l'appareil.
 */
const TIME_ZONE = 'Europe/Paris'

type DateInput = string | number | Date | null | undefined

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === '') return null
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * Les objets Intl sont coûteux à créer (données de langue chargées à la première construction) : un seul par
 * combinaison langue + options, réutilisé par toutes les pages.
 */
const formatters = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat | Intl.RelativeTimeFormat>()

function cached<T extends Intl.DateTimeFormat | Intl.NumberFormat | Intl.RelativeTimeFormat>(key: string, create: () => T): T {
  let formatter = formatters.get(key) as T | undefined
  if (!formatter) {
    formatter = create()
    formatters.set(key, formatter)
  }
  return formatter
}

export function useLocaleFormat() {
  const { locale } = useI18n()
  const tag = computed(() => (locale.value === 'en' ? 'en-GB' : 'fr-FR'))

  const format = (value: DateInput, options: Intl.DateTimeFormatOptions) => {
    const date = toDate(value)
    if (!date) return ''
    return cached(`date|${tag.value}|${JSON.stringify(options)}`, () => new Intl.DateTimeFormat(tag.value, { timeZone: TIME_ZONE, ...options })).format(date)
  }

  return {
    /** 18 décembre 2026 / 18 December 2026 */
    date: (value: DateInput) => format(value, { day: 'numeric', month: 'long', year: 'numeric' }),
    /** 18 déc. 2026 / 18 Dec 2026 */
    shortDate: (value: DateInput) => format(value, { day: 'numeric', month: 'short', year: 'numeric' }),
    /** vendredi 18 décembre 2026 */
    longDate: (value: DateInput) => format(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    /** 18 déc. 2026, 14:30 */
    dateTime: (value: DateInput) => format(value, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
    /** 14:30 */
    time: (value: DateInput) => format(value, { hour: '2-digit', minute: '2-digit' }),
    /** déc. / Dec */
    monthShort: (value: DateInput) => format(value, { month: 'short' }),
    /** 18 */
    day: (value: DateInput) => format(value, { day: 'numeric' }),
    /** décembre 2026 */
    monthYear: (value: DateInput) => format(value, { month: 'long', year: 'numeric' }),
    /** « il y a 3 jours » / « 3 days ago » */
    relative: (value: DateInput, now = Date.now()) => {
      const date = toDate(value)
      if (!date) return ''
      const seconds = Math.round((date.getTime() - now) / 1000)
      const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3600], ['minute', 60]]
      const rtf = cached(`relative|${tag.value}`, () => new Intl.RelativeTimeFormat(tag.value, { numeric: 'auto' }))
      for (const [unit, size] of units) {
        if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit)
      }
      // Moins d'une minute : « maintenant » / « now » (et non « cette minute-ci »).
      return rtf.format(0, 'second')
    },
    number: (value: number) => cached(`number|${tag.value}`, () => new Intl.NumberFormat(tag.value)).format(value),
    /** Montant en unités (12.5 → 12,50 €) dans la devise indiquée (EUR, XOF…). */
    money: (amount: number, currency = 'EUR') => cached(`money|${tag.value}|${currency}`, () => new Intl.NumberFormat(tag.value, {
      style: 'currency',
      currency,
      maximumFractionDigits: currency === 'XOF' ? 0 : 2,
    })).format(amount),
    tag,
  }
}
