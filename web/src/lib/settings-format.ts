import { allTimezones } from '@/lib/student-format'

function shortZoneName(zone: string, at: Date) {
  try {
    const part = new Intl.DateTimeFormat('en-GB', { timeZone: zone, timeZoneName: 'short' }).formatToParts(at).find((item) => item.type === 'timeZoneName')
    return part?.value ?? ''
  } catch {
    return ''
  }
}

function clock(zone: string, at: Date) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' }).format(at)
  } catch {
    return ''
  }
}

/** "Lagos (WAT) · 4:02 PM" rather than "Africa/Lagos" (12 CFG-P Timezone). */
export function timezoneLabel(zone: string, at: Date = new Date()) {
  const city = (zone.split('/').pop() ?? zone).replace(/_/g, ' ')
  const abbreviation = shortZoneName(zone, at)
  const time = clock(zone, at)
  return `${city}${abbreviation ? ` (${abbreviation})` : ''}${time ? ` · ${time}` : ''}`
}

export type TimezoneOption = { value: string; label: string }

export function timezoneOptions(at: Date = new Date(), zones: string[] = allTimezones()): TimezoneOption[] {
  return zones.map((zone) => ({ value: zone, label: timezoneLabel(zone, at) }))
}

/** Options whose city, region or label has every typed word. The chosen zone always stays in the list. */
export function filterTimezones(options: TimezoneOption[], term: string, selected = '', limit = 60) {
  const words = term.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = words.length
    ? options.filter((option) => words.every((word) => `${option.label} ${option.value.replace(/_/g, ' ')}`.toLowerCase().includes(word)))
    : options
  const shown = matches.slice(0, limit)
  const chosen = options.find((option) => option.value === selected)
  return chosen && !shown.some((option) => option.value === selected) ? [chosen, ...shown] : shown
}

/** The browser's own timezone, or '' when it cannot be read. */
export function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

const COUNTRIES: Array<[string, string, string]> = [
  ['NG', 'Nigeria', 'NGN'], ['GH', 'Ghana', 'GHS'], ['KE', 'Kenya', 'KES'], ['ZA', 'South Africa', 'ZAR'],
  ['GB', 'United Kingdom', 'GBP'], ['US', 'United States', 'USD'], ['CA', 'Canada', 'CAD'], ['AE', 'United Arab Emirates', 'AED'],
  ['IE', 'Ireland', 'EUR'], ['IN', 'India', 'INR'], ['AU', 'Australia', 'AUD'],
]

export const COUNTRY_OPTIONS = COUNTRIES.map(([value, label]) => ({ value, label }))
export const CURRENCY_OPTIONS = [...new Set(COUNTRIES.map(([, , currency]) => currency))].map((value) => ({ value, label: value }))

export function currencyForCountry(country: string) {
  return COUNTRIES.find(([code]) => code === country)?.[2] ?? null
}
