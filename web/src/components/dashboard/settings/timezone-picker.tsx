'use client'

import { useMemo, useState } from 'react'
import { fieldControlClassName } from '@/components/ui/field'
import { browserTimezone, filterTimezones, timezoneLabel, timezoneOptions } from '@/lib/settings-format'

/** Searchable by city, shown as "Lagos (WAT) · 4:02 PM" (12 CFG-P). */
export function TimezonePicker({ value, onChange, label = 'Timezone' }: { value: string; onChange: (zone: string) => void; label?: string }) {
  const [term, setTerm] = useState('')
  const options = useMemo(() => timezoneOptions(new Date()), [])
  const trimmed = term.trim()
  const matches = useMemo(
    () => filterTimezones(options, trimmed, '', trimmed ? 60 : options.length),
    [options, trimmed],
  )
  const shown = useMemo(
    () => filterTimezones(options, trimmed, value, trimmed ? 60 : options.length),
    [options, trimmed, value],
  )
  const deviceZone = useMemo(() => browserTimezone(), [])
  const canUseDevice = Boolean(deviceZone && deviceZone !== value)

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-dashboard-small text-dashboard-foreground" aria-live="polite">{value ? timezoneLabel(value) : 'Not set'}</p>
        {canUseDevice ? (
          <button
            type="button"
            onClick={() => { onChange(deviceZone); setTerm('') }}
            className="inline-flex min-h-9 items-center text-dashboard-secondary font-medium text-dashboard-primary underline-offset-2 hover:underline"
          >
            Use device timezone
          </button>
        ) : null}
      </div>
      <input type="search" aria-label={`Search ${label.toLowerCase()} by city`} placeholder="Search by city" value={term} onChange={(event) => setTerm(event.target.value)} className={fieldControlClassName} autoComplete="off" />
      {trimmed ? (
        matches.length === 0 ? (
          <p role="status" className="text-dashboard-small text-dashboard-muted">No city matches &quot;{trimmed}&quot;. Try a nearby major city.</p>
        ) : (
          <p role="status" className="text-dashboard-secondary text-dashboard-muted">
            {matches.length} {matches.length === 1 ? 'match' : 'matches'} — choose below:
          </p>
        )
      ) : null}
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className={fieldControlClassName}>
        <option value="">Not set</option>
        {shown.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}
