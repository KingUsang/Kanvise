'use client'

import { useState } from 'react'
import { ChevronDown, Copy, Plus, X } from 'lucide-react'
import { TimezonePicker } from '@/components/dashboard/settings/timezone-picker'
import { Alert } from '@/components/ui/alert'
import { Button, IconButton } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fieldControlClassName } from '@/components/ui/field'
import type { BookingRules, HoursWindow } from '@/lib/payments-api'
import { CalendlyBanner } from './calendly-banner'
import { zoneCity } from './format'

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const ORDER = [1, 2, 3, 4, 5, 6, 0]

type Options = Array<{ value: number; label: string }>
const NOTICE: Options = [{ value: 60, label: '1 hour ahead' }, { value: 180, label: '3 hours ahead' }, { value: 720, label: '12 hours ahead' }, { value: 1440, label: '1 day ahead' }, { value: 2880, label: '2 days ahead' }]
const GAPS: Options = [{ value: 0, label: 'None' }, { value: 15, label: '15 minutes' }, { value: 30, label: '30 minutes' }, { value: 60, label: '1 hour' }]
const AHEAD: Options = [{ value: 14, label: '2 weeks ahead' }, { value: 30, label: '30 days ahead' }, { value: 60, label: '60 days ahead' }, { value: 90, label: '90 days ahead' }]
const CANCEL: Options = [{ value: 0, label: 'any time' }, { value: 6, label: 'up to 6 hours before' }, { value: 24, label: 'up to 24 hours before' }, { value: 48, label: 'up to 2 days before' }]

// Phones hide the picker icon so "09:00 AM" is not cut off; tapping the field opens the picker.
const timeInput = `${fieldControlClassName} min-w-0 max-sm:px-2 max-sm:[&::-webkit-calendar-picker-indicator]:hidden sm:w-36`

function Choice({ label, value, options, onChange }: { label: string; value: number; options: Options; onChange: (value: number) => void }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm text-dashboard-foreground">
      {label}
      <select value={value} onChange={(event) => onChange(Number(event.target.value))} className={`${fieldControlClassName} sm:w-40`}>
        {options.some((option) => option.value === value) ? null : <option value={value}>{value}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  )
}

/** Weekly hours: a tick per day, its time ranges, and the rarer rules folded away. */
export function HoursEditor({ initialWindows, initialRules, onSave, onConnectCalendly }: {
  initialWindows: HoursWindow[]
  initialRules: BookingRules
  onSave: (windows: HoursWindow[], rules: BookingRules) => void | Promise<void>
  onConnectCalendly?: () => void
}) {
  const [windows, setWindows] = useState(initialWindows)
  const [rules, setRules] = useState(initialRules)
  const [more, setMore] = useState(false)
  const [choosingZone, setChoosingZone] = useState(false)
  const [saving, setSaving] = useState(false)

  const bad = windows.find((window) => window.end <= window.start)
  const patch = (index: number, change: Partial<HoursWindow>) => setWindows(windows.map((window, at) => (at === index ? { ...window, ...change } : window)))
  const rule = (change: Partial<BookingRules>) => setRules({ ...rules, ...change })
  const onDays = ORDER.filter((weekday) => windows.some((window) => window.weekday === weekday))
  const copyToOthers = (from: number) => {
    const source = windows.filter((window) => window.weekday === from)
    setWindows(onDays.flatMap((weekday) => source.map((window) => ({ ...window, weekday }))))
  }

  async function save() {
    setSaving(true)
    try {
      await onSave(windows, rules)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
    {onConnectCalendly ? <CalendlyBanner onConnect={onConnectCalendly} /> : null}
    <Card className="space-y-4">
      <ul className="divide-y divide-dashboard-outline">
        {ORDER.map((weekday) => {
          const name = DAYS[weekday]
          const rows = windows.map((window, index) => ({ window, index })).filter((item) => item.window.weekday === weekday)
          const on = rows.length > 0
          return (
            <li key={weekday} className={`flex gap-1 py-2 sm:flex-row sm:items-start sm:gap-4 ${on ? 'flex-col' : 'items-center justify-between'}`}>
              <label className="flex min-h-11 w-36 shrink-0 items-center gap-3 text-sm font-medium text-dashboard-foreground">
                <input type="checkbox" className="peer sr-only" checked={on}
                  onChange={(event) => setWindows(event.target.checked ? [...windows, { weekday, start: '09:00', end: '18:00' }] : windows.filter((window) => window.weekday !== weekday))} />
                <span aria-hidden="true" className="relative h-6 w-10 shrink-0 rounded-full bg-dashboard-outline-strong transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-dashboard-surface after:transition-transform peer-checked:bg-dashboard-primary peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-dashboard-focus" />
                {name}
              </label>
              <div className="min-w-0 flex-1 space-y-2">
                {on ? rows.map(({ window, index }, position) => (
                  <div key={index} className="animate-dashboard-chip-in flex items-center gap-1.5">
                    <input type="time" aria-label={`${name} from`} value={window.start} onChange={(event) => patch(index, { start: event.target.value })} className={timeInput} />
                    <span aria-hidden="true" className="text-dashboard-muted">–</span>
                    <input type="time" aria-label={`${name} to`} value={window.end} onChange={(event) => patch(index, { end: event.target.value })} className={timeInput} />
                    {rows.length > 1 ? <IconButton variant="quiet" label={`Remove ${name} ${window.start} to ${window.end}`} onClick={() => setWindows(windows.filter((_, at) => at !== index))}><X aria-hidden="true" className="size-4" /></IconButton> : null}
                    {position === 0 ? (
                      <>
                        <IconButton variant="quiet" label={`Add hours on ${name}`} onClick={() => setWindows([...windows, { weekday, start: '18:00', end: '20:00' }])}><Plus aria-hidden="true" className="size-4" /></IconButton>
                        {onDays.length > 1 ? <IconButton variant="quiet" label={`Use ${name} hours on all ticked days`} onClick={() => copyToOthers(weekday)}><Copy aria-hidden="true" className="size-4" /></IconButton> : null}
                      </>
                    ) : null}
                  </div>
                )) : <p className="flex min-h-11 items-center text-dashboard-small text-dashboard-muted">Unavailable</p>}
              </div>
            </li>
          )
        })}
      </ul>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <p className="text-sm text-dashboard-foreground">
          {zoneCity(rules.timezone)} time <Button variant="outline" icon={false} className="ml-1" onClick={() => setChoosingZone(!choosingZone)}>{choosingZone ? 'Done' : 'Change'}</Button>
        </p>
        <Choice label="Students must book at least" value={rules.min_notice_minutes} options={NOTICE} onChange={(value) => rule({ min_notice_minutes: value })} />
      </div>
      {choosingZone ? <TimezonePicker value={rules.timezone} onChange={(zone) => zone && rule({ timezone: zone })} label="Booking time zone" /> : null}

      <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-dashboard-muted hover:text-dashboard-foreground">
        More options<ChevronDown aria-hidden="true" className={`size-4 transition-transform ${more ? 'rotate-180' : ''}`} />
      </button>
      {more ? (
        <div className="animate-dashboard-chip-in space-y-3">
          <Choice label="Break between lessons" value={rules.buffer_minutes} options={GAPS} onChange={(value) => rule({ buffer_minutes: value })} />
          <Choice label="Students can book up to" value={rules.horizon_days} options={AHEAD} onChange={(value) => rule({ horizon_days: value })} />
          <Choice label="Students can cancel" value={rules.cancel_notice_hours} options={CANCEL} onChange={(value) => rule({ cancel_notice_hours: value })} />
        </div>
      ) : null}

      {bad ? <Alert role="alert">{DAYS[bad.weekday]}: the end time must be after the start time.</Alert> : null}
      <div className="flex justify-end border-t border-dashboard-outline pt-4">
        <Button fullWidthMobile onClick={() => void save()} disabled={Boolean(bad)} pending={saving} pendingLabel="Saving…" icon={false}>Save hours</Button>
      </div>
    </Card>
    </div>
  )
}
