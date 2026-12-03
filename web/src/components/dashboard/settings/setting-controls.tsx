'use client'

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Loader2 } from 'lucide-react'
import { fieldControlClassName } from '@/components/ui/field'
import { cardClassName } from '@/components/ui/card'

export type RowStatus = 'idle' | 'saving' | 'saved' | 'error'

export const SAVE_ERROR_COPY = "Couldn't save. Try again."

/**
 * Saves one value as soon as it changes (12 Layout, Saving). The row keeps its
 * old value until the save works; a failed save shows the error line and
 * leaves the old value in place.
 */
export function useRowSave<T>(value: T, save: (next: T) => Promise<unknown>) {
  const [status, setStatus] = useState<RowStatus>('idle')
  const [pending, setPending] = useState<T | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const change = useCallback(async (next: T) => {
    if (timer.current) clearTimeout(timer.current)
    setPending(next)
    setStatus('saving')
    try {
      await save(next)
      setStatus('saved')
      timer.current = setTimeout(() => setStatus('idle'), 2500)
    } catch {
      setStatus('error')
    } finally {
      setPending(null)
    }
  }, [save])
  // While a save is running the control shows the new value; if it fails it goes back.
  return { status, shown: pending ?? value, change }
}

export function RowStatusMark({ status }: { status: RowStatus }) {
  if (status === 'saving') return <span role="status" className="inline-flex items-center gap-1 text-dashboard-small text-dashboard-muted"><Loader2 aria-hidden="true" className="size-3.5 animate-spin" />Saving…</span>
  if (status === 'saved') return <span role="status" className="inline-flex items-center gap-1 text-dashboard-small text-dashboard-success"><Check aria-hidden="true" className="size-3.5" />Saved</span>
  if (status === 'error') return <span role="alert" className="text-dashboard-small text-dashboard-danger">{SAVE_ERROR_COPY}</span>
  return null
}

/** A card with a title and Show details (12 Layout). */
export function SettingsCard({ id, title, details, children }: { id: string; title: string; details?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const detailsId = useId()
  return (
    <section id={`card-${id}`} aria-labelledby={`${detailsId}-title`} className={cardClassName({ padding: 'none', className: 'scroll-mt-24' })}>
      <header className="flex items-start justify-between gap-3 border-b border-dashboard-outline px-5 py-4 sm:px-6">
        <h2 id={`${detailsId}-title`} className="text-dashboard-section-title font-semibold text-dashboard-foreground">{title}</h2>
        {details ? (
          <button type="button" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((value) => !value)} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-dashboard-control px-2 text-dashboard-small font-semibold text-dashboard-primary hover:bg-dashboard-surface-hover">
            {open ? 'Hide details' : 'Show details'}<ChevronDown aria-hidden="true" className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} />
          </button>
        ) : null}
      </header>
      {details && open ? <p id={detailsId} className="border-b border-dashboard-outline bg-dashboard-surface-hover px-5 py-3 text-dashboard-small text-dashboard-muted sm:px-6">{details}</p> : null}
      <div className="divide-y divide-dashboard-outline">{children}</div>
    </section>
  )
}

/** Title, one line and a control on the right (stacked on phones). */
export function SettingRow({ id, title, line, highlight = false, status, children }: { id: string; title: string; line: ReactNode; highlight?: boolean; status?: RowStatus; children?: ReactNode }) {
  return (
    <div id={`row-${id}`} data-highlight={highlight ? 'true' : undefined} className={`flex flex-col gap-3 px-5 py-4 transition-colors sm:flex-row sm:items-center sm:justify-between sm:px-6 ${highlight ? 'bg-dashboard-highlight' : ''}`}>
      <div className="min-w-0 sm:max-w-md">
        <p className="text-sm font-semibold text-dashboard-foreground">{title}</p>
        <p className="mt-0.5 text-dashboard-small text-dashboard-muted">{line}</p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3 sm:justify-end">
        {status ? <RowStatusMark status={status} /> : null}
        {children}
      </div>
    </div>
  )
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (next: boolean) => void; label: string; disabled?: boolean }) {
  return (
    // The button is the 44 px tap target; the track inside is what you see (16 R-09).
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group inline-flex h-11 min-h-11 w-12 min-w-12 shrink-0 items-center justify-center rounded-full disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-dashboard-focus"
    >
      <span aria-hidden="true" className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors motion-reduce:transition-none ${checked ? 'border-dashboard-primary bg-dashboard-primary' : 'border-dashboard-outline-strong bg-dashboard-surface-hover'}`}>
        <span className={`inline-block size-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
      </span>
    </button>
  )
}

export function Choice<T extends string | number>({ value, options, onChange, label, disabled }: {
  value: T
  options: Array<{ value: T; label: string }>
  onChange: (next: T) => void
  label: string
  disabled?: boolean
}) {
  return (
    <select
      aria-label={label}
      value={String(value)}
      disabled={disabled}
      onChange={(event) => {
        const picked = options.find((option) => String(option.value) === event.target.value)
        if (picked) onChange(picked.value)
      }}
      className={`${fieldControlClassName} min-h-11 w-auto min-w-36`}
    >
      {options.map((option) => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
    </select>
  )
}

/** A toggle that saves as it is changed. */
export function AutoToggleRow({ id, title, line, value, save, highlight, disabled }: {
  id: string; title: string; line: ReactNode; value: boolean; save: (next: boolean) => Promise<unknown>; highlight?: boolean; disabled?: boolean
}) {
  const { status, shown, change } = useRowSave(value, save)
  return <SettingRow id={id} title={title} line={line} status={status} highlight={highlight}><Toggle checked={shown} label={title} disabled={disabled || status === 'saving'} onChange={(next) => void change(next)} /></SettingRow>
}

/** A choice that saves as it is changed. */
export function AutoChoiceRow<T extends string | number>({ id, title, line, value, options, save, highlight, disabled }: {
  id: string; title: string; line: ReactNode; value: T; options: Array<{ value: T; label: string }>; save: (next: T) => Promise<unknown>; highlight?: boolean; disabled?: boolean
}) {
  const { status, shown, change } = useRowSave(value, save)
  return <SettingRow id={id} title={title} line={line} status={status} highlight={highlight}><Choice value={shown} label={title} options={options} disabled={disabled || status === 'saving'} onChange={(next) => void change(next)} /></SettingRow>
}

/** A form card's footer: Save changes, disabled until something changes. */
export function SaveFooter({ dirty, saving, error, onSave }: { dirty: boolean; saving: boolean; error: string | null; onSave: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-4 sm:px-6">
      <button type="button" disabled={!dirty || saving} onClick={onSave} className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control bg-dashboard-primary px-5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
        {saving ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}Save changes
      </button>
      {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}
    </div>
  )
}
