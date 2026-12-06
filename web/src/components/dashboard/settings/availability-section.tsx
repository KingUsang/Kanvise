'use client'

import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { fieldControlClassName } from '@/components/ui/field'
import { Skeleton } from '@/components/ui/skeleton'
import { useActiveAccountId } from '@/lib/account-preference'
import { availabilityKeys, fetchAvailability, saveAvailability, type BookingRules, type HoursWindow } from '@/lib/payments-api'
import { toast } from '@/lib/toast'
import { CalendlyCard } from './calendly-card'
import { TimezonePicker } from './timezone-picker'

const DAYS = [
  { weekday: 1, label: 'Monday' }, { weekday: 2, label: 'Tuesday' }, { weekday: 3, label: 'Wednesday' }, { weekday: 4, label: 'Thursday' },
  { weekday: 5, label: 'Friday' }, { weekday: 6, label: 'Saturday' }, { weekday: 0, label: 'Sunday' },
]

const NOTICE = [{ value: 60, label: '1 hour' }, { value: 180, label: '3 hours' }, { value: 360, label: '6 hours' }, { value: 720, label: '12 hours' }, { value: 1440, label: '1 day' }, { value: 2880, label: '2 days' }]
const GAPS = [{ value: 0, label: 'None' }, { value: 15, label: '15 minutes' }, { value: 30, label: '30 minutes' }, { value: 45, label: '45 minutes' }, { value: 60, label: '1 hour' }]
const AHEAD = [{ value: 7, label: '1 week' }, { value: 14, label: '2 weeks' }, { value: 30, label: '30 days' }, { value: 60, label: '60 days' }, { value: 90, label: '90 days' }]
const CANCEL = [{ value: 0, label: 'Any time' }, { value: 6, label: '6 hours before' }, { value: 12, label: '12 hours before' }, { value: 24, label: '24 hours before' }, { value: 48, label: '2 days before' }]

type Draft = { windows: HoursWindow[]; rules: BookingRules }

/** Weekly hours and booking rules (22 PAY-20). Everything is in the tutor's own time zone; the payer sees it in theirs. */
export function AvailabilitySection({ tutorId }: { tutorId?: string }) {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const key = availabilityKeys.mine(accountId, tutorId)
  const query = useQuery({ queryKey: key, queryFn: () => fetchAvailability(tutorId) })
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    if (query.data) setDraft({ windows: query.data.windows, rules: query.data.settings })
  }, [query.data])

  if (query.isError) return <Alert role="alert">We couldn&apos;t load your hours. <button type="button" className="underline" onClick={() => void query.refetch()}>Try again</button></Alert>
  if (!draft) return <Skeleton className="h-64 rounded-dashboard-panel" />

  const forDay = (weekday: number) => draft.windows.map((window, index) => ({ window, index })).filter((item) => item.window.weekday === weekday)
  const setWindows = (windows: HoursWindow[]) => setDraft({ ...draft, windows })
  const patchWindow = (index: number, patch: Partial<HoursWindow>) => setWindows(draft.windows.map((window, at) => at === index ? { ...window, ...patch } : window))
  const addWindow = (weekday: number) => setWindows([...draft.windows, { weekday, start: '09:00', end: '17:00' }])
  const removeWindow = (index: number) => setWindows(draft.windows.filter((_, at) => at !== index))
  const copyToWeekdays = () => {
    const source = forDay(1).map((item) => item.window)
    if (source.length === 0) return
    setWindows([...draft.windows.filter((window) => window.weekday === 0 || window.weekday === 6), ...[1, 2, 3, 4, 5].flatMap((weekday) => source.map((window) => ({ ...window, weekday })))])
  }
  const rule = <K extends keyof BookingRules>(name: K, value: BookingRules[K]) => setDraft({ ...draft, rules: { ...draft.rules, [name]: value } })

  async function save() {
    if (!draft) return
    setSaving(true)
    setFailure(null)
    try {
      const saved = await saveAvailability({ tutor_id: tutorId, windows: draft.windows, settings: draft.rules })
      queryClient.setQueryData(key, saved)
      toast.success('Hours saved.')
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "We couldn't save your hours. Try again.")
    } finally {
      setSaving(false)
    }
  }

  const select = (id: string, label: string, value: number, options: Array<{ value: number; label: string }>, onChange: (value: number) => void) => (
    <div className="space-y-1">
      <label htmlFor={id} className="text-dashboard-small font-medium text-dashboard-foreground">{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(Number(event.target.value))} className={fieldControlClassName}>
        {options.some((option) => option.value === value) ? null : <option value={value}>{value}</option>}
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div>
          <h3 className="text-dashboard-section-title font-medium text-dashboard-foreground">Weekly hours</h3>
          <p className="mt-0.5 text-dashboard-small text-dashboard-muted">People who pay for a lesson can pick a time inside these hours. Your other lessons are left out automatically.</p>
        </div>
        <ul className="divide-y divide-dashboard-outline">
          {DAYS.map((day) => {
            const rows = forDay(day.weekday)
            return (
              <li key={day.weekday} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:gap-4">
                <span className="w-28 shrink-0 pt-2.5 text-sm font-medium text-dashboard-foreground">{day.label}</span>
                <div className="min-w-0 flex-1 space-y-2">
                  {rows.length === 0 ? <p className="pt-2.5 text-dashboard-small text-dashboard-muted">Not available</p> : rows.map(({ window, index }) => (
                    <div key={index} className="flex flex-wrap items-center gap-2">
                      <input type="time" aria-label={`${day.label} from`} value={window.start} onChange={(event) => patchWindow(index, { start: event.target.value })} className={`${fieldControlClassName} w-32`} />
                      <span aria-hidden="true" className="text-dashboard-muted">to</span>
                      <input type="time" aria-label={`${day.label} to`} value={window.end} onChange={(event) => patchWindow(index, { end: event.target.value })} className={`${fieldControlClassName} w-32`} />
                      <button type="button" aria-label={`Remove ${day.label} hours ${window.start} to ${window.end}`} onClick={() => removeWindow(index)} className="inline-flex size-11 items-center justify-center rounded-dashboard-control text-dashboard-muted hover:bg-dashboard-surface-subtle"><X aria-hidden="true" className="size-4" /></button>
                    </div>
                  ))}
                  <button type="button" onClick={() => addWindow(day.weekday)} className="inline-flex min-h-11 items-center gap-1 text-dashboard-small font-medium text-dashboard-primary"><Plus aria-hidden="true" className="size-4" />Add hours<span className="sr-only"> on {day.label}</span></button>
                </div>
              </li>
            )
          })}
        </ul>
        <Button variant="outline" onClick={copyToWeekdays} disabled={forDay(1).length === 0}>Copy Monday to all weekdays</Button>
      </Card>

      <Card className="space-y-4">
        <h3 className="text-dashboard-section-title font-medium text-dashboard-foreground">Booking rules</h3>
        <div className="space-y-1">
          <p className="text-dashboard-small font-medium text-dashboard-foreground">Your time zone</p>
          <TimezonePicker value={draft.rules.timezone} onChange={(zone) => zone && rule('timezone', zone)} label="Booking time zone" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {select('notice', 'Minimum notice', draft.rules.min_notice_minutes, NOTICE, (value) => rule('min_notice_minutes', value))}
          {select('gap', 'Gap between lessons', draft.rules.buffer_minutes, GAPS, (value) => rule('buffer_minutes', value))}
          {select('ahead', 'How far ahead', draft.rules.horizon_days, AHEAD, (value) => rule('horizon_days', value))}
          {select('cancel', 'Payers can cancel or change up to', draft.rules.cancel_notice_hours, CANCEL, (value) => rule('cancel_notice_hours', value))}
        </div>
      </Card>

      {tutorId ? null : <CalendlyCard />}

      {failure ? <Alert role="alert">{failure}</Alert> : null}
      <Button onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save hours'}</Button>
    </div>
  )
}
