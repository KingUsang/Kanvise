'use client'

import { useMemo, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Globe } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/button'
import { fieldControlClassName } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { allZones, clock, dayKey, keyLabel, monthCells, monthLabel, shiftMonth, zoneCity } from './format'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/**
 * Pick a day on a month calendar, then a time beside it. Tapping a time shows
 * Next next to it. `slots` is null while loading. Shared by the booking pages.
 */
export function TimePicker({ slots, zone, onZoneChange, onNext, today, initialDay, initialSlot }: {
  slots: string[] | null
  zone: string
  onZoneChange: (zone: string) => void
  onNext: (slot: string) => void
  today: Date
  initialDay?: string
  initialSlot?: string
}) {
  const days = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const slot of slots ?? []) {
      const key = dayKey(slot, zone)
      map.set(key, [...(map.get(key) ?? []), slot])
    }
    return map
  }, [slots, zone])
  const keys = [...days.keys()].sort()
  const todayKey = dayKey(today.toISOString(), zone)

  const [picked, setPicked] = useState<string | null>(initialDay ?? null)
  const [shownMonth, setShownMonth] = useState<string | null>(initialDay?.slice(0, 7) ?? null)
  const [slot, setSlot] = useState<string | null>(initialSlot ?? null)
  const [choosingZone, setChoosingZone] = useState(false)
  const [slide, setSlide] = useState('')

  const month = shownMonth ?? (keys[0] ?? todayKey).slice(0, 7)
  const monthKeys = keys.filter((key) => key.startsWith(month))
  const day = picked && days.has(picked) && picked.startsWith(month) ? picked : monthKeys[0] ?? null
  const lastMonth = (keys.at(-1) ?? todayKey).slice(0, 7)
  const go = (by: number) => { setShownMonth(shiftMonth(month, by)); setSlot(null); setSlide(by > 0 ? 'animate-dashboard-step-forward' : 'animate-dashboard-step-back') }

  if (slots === null) {
    return (
      <div role="status" aria-label="Finding free times" className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <Skeleton className="h-80 rounded-dashboard-panel" />
        <div className="space-y-2">{[0, 1, 2, 3].map((row) => <Skeleton key={row} className="h-11 rounded-dashboard-control" />)}</div>
      </div>
    )
  }

  return (
    <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_12rem]">
      <section aria-label="Choose a day" className="min-w-0">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-medium text-dashboard-foreground" aria-live="polite">{monthLabel(month)}</h2>
          <div className="flex gap-1">
            <IconButton variant="quiet" label="Previous month" disabled={month <= todayKey.slice(0, 7)} onClick={() => go(-1)}><ChevronLeft aria-hidden="true" className="size-5" /></IconButton>
            <IconButton variant="quiet" label="Next month" disabled={month >= lastMonth} onClick={() => go(1)}><ChevronRight aria-hidden="true" className="size-5" /></IconButton>
          </div>
        </div>
        <div key={month} className={`grid grid-cols-7 gap-1 text-center ${slide}`}>
          {WEEKDAYS.map((name) => <span key={name} aria-hidden="true" className="pb-1 text-dashboard-small text-dashboard-muted">{name}</span>)}
          {monthCells(month).map((key, at) => {
            if (!key) return <span key={`pad-${at}`} />
            const free = days.has(key)
            const on = key === day
            return (
              <button key={key} type="button" disabled={!free} aria-pressed={on} aria-label={`${keyLabel(key)}${free ? '' : ', no free times'}`}
                onClick={() => { setPicked(key); setShownMonth(month); setSlot(null) }}
                className={`mx-auto flex aspect-square w-full max-w-11 items-center justify-center rounded-full text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-dashboard-focus ${on ? 'bg-dashboard-primary font-medium text-on-primary' : free ? 'bg-dashboard-entity-lesson-tint font-medium text-dashboard-primary hover:border-dashboard-primary' : 'text-dashboard-muted opacity-50'} border transition-[color,background-color,border-color,transform] active:scale-95 ${key === todayKey ? 'border-dashboard-location' : 'border-transparent'}`}>
                {Number(key.slice(-2))}
              </button>
            )
          })}
        </div>
        <div className="mt-4 text-dashboard-small text-dashboard-muted">
          {choosingZone ? (
            <select aria-label="Time zone" autoFocus value={zone} onChange={(event) => { onZoneChange(event.target.value); setSlot(null); setPicked(null); setShownMonth(null); setChoosingZone(false) }} onBlur={() => setChoosingZone(false)} className={fieldControlClassName}>
              {allZones(zone).map((name) => <option key={name} value={name}>{name.replace(/_/g, ' ')}</option>)}
            </select>
          ) : (
            <Button variant="outline" onClick={() => setChoosingZone(true)} icon={<Globe aria-hidden="true" className="size-4" />}>
              {zoneCity(zone)} time<ChevronDown aria-hidden="true" className="size-4 text-dashboard-muted" /><span className="sr-only">, change time zone</span>
            </Button>
          )}
        </div>
      </section>

      <section aria-label="Choose a time" className="min-w-0">
        {day ? (
          <>
            <h3 className="mb-3 flex min-h-11 items-center text-sm font-medium text-dashboard-foreground">{keyLabel(day)}</h3>
            <ul key={day} className="space-y-2 sm:max-h-80 sm:overflow-y-auto sm:overflow-x-hidden sm:pr-1">
              {days.get(day)!.map((time, position) => (
                <li key={time} className="animate-dashboard-chip-in flex gap-2" style={{ animationDelay: `${Math.min(position, 8) * 35}ms` }}>
                  <button type="button" aria-pressed={slot === time} onClick={() => setSlot(time)}
                    className={`dashboard-press min-h-11 flex-1 rounded-dashboard-control border text-sm font-medium tabular-nums focus-visible:outline-2 focus-visible:outline-dashboard-focus transition-colors ${slot === time ? 'border-dashboard-primary bg-dashboard-entity-lesson-tint text-dashboard-primary' : 'border-dashboard-outline bg-dashboard-surface text-dashboard-foreground hover:border-dashboard-primary hover:text-dashboard-primary'}`}>
                    {clock(time, zone)}
                  </button>
                  {slot === time ? <Button className="animate-dashboard-step-forward flex-1" icon={false} onClick={() => onNext(time)}>Next</Button> : null}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <div className="space-y-3 rounded-dashboard-panel border border-dashboard-outline p-4">
            <p className="text-sm text-dashboard-foreground">No free times in {monthLabel(month)}.</p>
            {month < lastMonth ? <Button variant="outline" icon={false} onClick={() => go(1)}>See {monthLabel(shiftMonth(month, 1)).split(' ')[0]}</Button>
              : <p className="text-dashboard-small text-dashboard-muted">Check again later.</p>}
          </div>
        )}
      </section>
    </div>
  )
}
