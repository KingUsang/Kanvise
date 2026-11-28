'use client'

import { useMemo, useState } from 'react'
import { fieldControlClassName } from '@/components/ui/field'
import { filterTimezones, timezoneLabel, timezoneOptions } from '@/lib/settings-format'

/** Searchable by city, shown as "Lagos (WAT) · 4:02 PM" (12 CFG-P). */
export function TimezonePicker({ value, onChange, label = 'Timezone' }: { value: string; onChange: (zone: string) => void; label?: string }) {
  const [term, setTerm] = useState('')
  const options = useMemo(() => timezoneOptions(new Date()), [])
  const shown = useMemo(() => filterTimezones(options, term, value), [options, term, value])
  return (
    <div className="space-y-2">
      <p className="text-dashboard-small text-dashboard-foreground" aria-live="polite">{value ? timezoneLabel(value) : 'Not set'}</p>
      <input type="search" aria-label={`Search ${label.toLowerCase()} by city`} placeholder="Search by city" value={term} onChange={(event) => setTerm(event.target.value)} className={fieldControlClassName} autoComplete="off" />
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} className={fieldControlClassName}>
        <option value="">Not set</option>
        {shown.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      {term && shown.length === 0 ? <p className="text-dashboard-small text-dashboard-muted">No city matches &quot;{term}&quot;.</p> : null}
    </div>
  )
}
