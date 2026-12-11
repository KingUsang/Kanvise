'use client'

import { useId, type ComponentType, type SVGProps } from 'react'
import { Loader2 } from 'lucide-react'

/**
 * A full-width row for adding someone or something without leaving the form: an icon, a plain label and
 * a line on what happens next. It reads as a place to tap, where a bare text link was easy to miss.
 * The label alone is the button's name, so "New student" stays "New student" to screen readers and tests;
 * the hint is read as its description.
 */
export function AddRow({ icon: Icon, label, hint, onClick, pending = false, pendingLabel, emphasis = 'default', disabled = false }: {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  label: string
  hint?: string
  onClick: () => void
  pending?: boolean
  pendingLabel?: string
  /** "primary" fills the row lightly, for the step most people take next. */
  emphasis?: 'default' | 'primary'
  disabled?: boolean
}) {
  const hintId = useId()
  const shown = pending && pendingLabel ? pendingLabel : label
  const tone = emphasis === 'primary'
    ? 'border-dashboard-primary/40 bg-dashboard-primary/5 hover:border-dashboard-primary hover:bg-dashboard-primary/10'
    : 'border-dashed border-dashboard-outline-strong bg-dashboard-surface hover:border-dashboard-primary hover:bg-dashboard-primary/5'
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || pending}
      aria-label={shown}
      aria-describedby={hint ? hintId : undefined}
      aria-busy={pending || undefined}
      className={`group flex min-h-14 w-full items-center gap-3 rounded-dashboard-control border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus disabled:cursor-not-allowed disabled:opacity-60 ${tone}`}
    >
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-dashboard-primary/10 text-dashboard-primary transition-colors group-hover:bg-dashboard-primary group-hover:text-on-primary">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Icon className="size-4" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-dashboard-primary">{shown}</span>
        {hint ? <span id={hintId} className="block text-dashboard-small text-dashboard-muted">{hint}</span> : null}
      </span>
    </button>
  )
}
