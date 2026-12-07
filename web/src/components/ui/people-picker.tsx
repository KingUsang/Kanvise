'use client'

import { Check, ChevronDown, Search } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { fieldControlClassName } from './field'

export type PickerOption = {
  id: string
  name: string
  /** A second line under the name. */
  detail?: ReactNode
  /** A short note at the end of the row, such as No email. */
  tag?: ReactNode
  /** Sits beside the row instead of inside it, for something with its own button. */
  after?: ReactNode
  disabled?: boolean
}

const SEARCH_FROM = 9

/**
 * Choosing several people: a closed box that says who is chosen, and a list that drops down under it.
 * The list pushes the page down rather than floating, so a dialog never cuts it off. Each row is still
 * a checkbox, so keyboards and screen readers behave as they expect.
 */
export function PeoplePicker({ label, noun, options, selected, onChange }: {
  /** Plural, as a heading would say it: Students, Tutors. */
  label: string
  noun: string
  options: PickerOption[]
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [term, setTerm] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    // Escape closes the list only, not the dialog around it. Window capture runs before the dialog's listener.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      event.preventDefault()
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const chosen = options.filter((option) => selected.includes(option.id))
  const summary = chosen.length === 0 ? `Choose ${noun}s` : chosen.length <= 3 ? chosen.map((option) => option.name).join(', ') : `${chosen.length} ${noun}s chosen`
  const wanted = term.trim().toLowerCase()
  const shown = wanted ? options.filter((option) => option.name.toLowerCase().includes(wanted)) : options
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id])

  return (
    <div ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${label}: ${summary}`}
        onClick={() => { setOpen(!open); setTerm('') }}
        className={`${fieldControlClassName} flex cursor-pointer items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-dashboard-focus ${open ? 'border-dashboard-primary' : ''}`}
      >
        <span className={`min-w-0 flex-1 truncate ${chosen.length ? 'text-dashboard-foreground' : 'text-dashboard-muted'}`}>{summary}</span>
        <ChevronDown aria-hidden="true" className={`size-4 shrink-0 text-dashboard-muted transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <div id={panelId} role="group" aria-label={label} className="animate-dashboard-expand-in mt-1 overflow-hidden rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface shadow-dashboard-overlay">
          {options.length >= SEARCH_FROM ? (
            <div className="relative border-b border-dashboard-outline p-2">
              <Search aria-hidden="true" className="pointer-events-none absolute left-5 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
              <input type="search" aria-label={`Search ${noun}s`} placeholder={`Search ${noun}s…`} value={term} onChange={(event) => setTerm(event.target.value)} className={`${fieldControlClassName} pl-9`} />
            </div>
          ) : null}
          <ul className="max-h-60 overflow-y-auto p-1">
            {shown.map((option) => {
              const on = selected.includes(option.id)
              return (
                <li key={option.id} className="flex items-center gap-1">
                  <label className={`flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-dashboard-control px-2 py-1.5 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-dashboard-focus ${option.disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-dashboard-surface-subtle'}`}>
                    <input type="checkbox" className="peer sr-only" checked={on} disabled={option.disabled} onChange={() => toggle(option.id)} />
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-sm ${on ? 'font-medium' : ''} text-dashboard-foreground`}>{option.name}</span>
                      {option.detail ? <span className="block truncate text-dashboard-secondary text-dashboard-muted">{option.detail}</span> : null}
                    </span>
                    {option.tag ? <span className="shrink-0 rounded-full bg-dashboard-surface-subtle px-2.5 py-0.5 text-xs font-medium text-dashboard-muted">{option.tag}</span> : null}
                    <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center">{on ? <Check className="size-5 animate-dashboard-pop text-dashboard-primary" /> : null}</span>
                  </label>
                  {option.after}
                </li>
              )
            })}
            {shown.length === 0 ? <li className="px-2 py-3 text-dashboard-small text-dashboard-muted">No {noun}s match &ldquo;{term}&rdquo;.</li> : null}
          </ul>
          <div className="flex justify-end border-t border-dashboard-outline px-2">
            <button type="button" onClick={() => { setOpen(false); triggerRef.current?.focus() }} className="inline-flex min-h-11 items-center px-3 text-dashboard-small font-medium text-dashboard-primary hover:underline">Done</button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
