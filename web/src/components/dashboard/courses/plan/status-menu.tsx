'use client'

import { useEffect, useId, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useAnchoredPosition } from '@/components/ui/anchored-position'
import { fieldControlClassName } from '@/components/ui/field'
import { Tooltip } from '@/components/ui/tooltip'
import { PLAN_VIEW_EVERYONE, type PlanStudent, type TopicStatus } from '@/lib/course-plan-api'
import { fullNameOf, STATUS_CHOICES, STATUS_LABEL } from './plan-model'
import { STATUS_CHIP_CLASS, StatusIcon } from './plan-parts'

/*
 * The chip menu (04 CRS-04, "Changing a status by hand"): the five choices
 * and an optional "Why?" line. In the Everyone view it also asks "For whom?".
 * A choice is saved when it is pressed; the "Why?" line is saved with it.
 *
 * It is a small panel under the chip, not a modal. Escape closes it and
 * returns focus to the chip, so it is also safe for a keyboard.
 */

export const WHY_LIMIT = 200

const subscribeNothing = () => () => {}

export function StatusMenu({ topicTitle, triggerLabel, hint, trigger, triggerClassName, students, everyone, studentId, statusOf, offlineReason, onChoose }: {
  topicTitle: string
  /** The accessible name of the chip button. */
  triggerLabel: string
  /** The last change, shown on hover and focus: "Needs work · from the starting check · 26 Nov". */
  hint?: string | null
  trigger: ReactNode
  triggerClassName: string
  /** Everyone view: the students to choose from. */
  students: PlanStudent[]
  everyone: boolean
  /** The viewed student in a single-student view. */
  studentId: string | null
  /** What a student's status is now, to mark the current choice. */
  statusOf: (studentId: string) => TopicStatus
  /** Set while offline: the choices are shown but cannot be pressed, with this as text. */
  offlineReason?: string
  onChoose: (input: { studentId: string; status: TopicStatus; why: string | null }) => Promise<void>
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState<string>(everyone ? PLAN_VIEW_EVERYONE : (studentId ?? PLAN_VIEW_EVERYONE))
  const [why, setWhy] = useState('')
  const [pending, setPending] = useState<TopicStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const root = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  // Rendered in a portal so no table or scroll area clips it. On phones it is a fixed bottom panel.
  const canPortal = useSyncExternalStore(subscribeNothing, () => true, () => false)
  const position = useAnchoredPosition(open, button, panel, 'bottom-end')

  const close = (returnFocus: boolean) => {
    setOpen(false)
    setError(null)
    if (returnFocus) button.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    const choices = panel.current?.querySelectorAll<HTMLButtonElement>('[data-choice]')
    const current = panel.current?.querySelector<HTMLButtonElement>('[data-choice][aria-pressed="true"]')
    ;(current ?? choices?.[0])?.focus({ preventScroll: true })
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!root.current?.contains(target) && !panel.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
    // Focus only when the panel opens, not on every choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const currentFor = (value: string): TopicStatus | null => (value === PLAN_VIEW_EVERYONE ? null : statusOf(value))
  const current = currentFor(target)

  async function choose(status: TopicStatus) {
    if (offlineReason || pending) return
    setPending(status)
    setError(null)
    try {
      await onChoose({ studentId: target, status, why: why.trim() || null })
      setWhy('')
      setOpen(false)
      button.current?.focus()
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "We couldn't save this status. Try again.")
    } finally {
      setPending(null)
    }
  }

  function onPanelKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(true)
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const choices = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>('[data-choice]') ?? [])
    const index = choices.indexOf(document.activeElement as HTMLButtonElement)
    if (index < 0) return
    event.preventDefault()
    choices[(index + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length]?.focus()
  }

  const chipButton = (
    <button
            ref={button}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-controls={open ? `${id}-panel` : undefined}
            aria-label={triggerLabel}
            onClick={() => setOpen((value) => !value)}
            className={triggerClassName}
          >
            {trigger}
          </button>
  )

  return (
    <span ref={root} className="relative inline-flex">
      {hint ? <Tooltip content={hint}>{chipButton}</Tooltip> : chipButton}
      {open && canPortal ? createPortal(
        <div
          ref={panel}
          id={`${id}-panel`}
          role="dialog"
          aria-label={`Set status: ${topicTitle}`}
          onKeyDown={onPanelKeyDown}
          style={{ '--panel-top': `${position?.top ?? 0}px`, '--panel-left': `${position?.left ?? 0}px`, '--panel-max': `${position?.maxHeight ?? 0}px` } as CSSProperties}
          className="animate-dashboard-menu-in fixed z-50 w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-3 shadow-dashboard-overlay max-sm:inset-x-4 max-sm:bottom-4 max-sm:max-h-[calc(100dvh-2rem)] max-sm:w-auto max-sm:max-w-none sm:left-[var(--panel-left)] sm:top-[var(--panel-top)] sm:max-h-[var(--panel-max)]"
        >
          {everyone ? (
            <label className="mb-3 block space-y-1">
              <span className="block text-sm font-semibold text-dashboard-foreground">For whom?</span>
              <select value={target} onChange={(event) => setTarget(event.target.value)} className={fieldControlClassName}>
                <option value={PLAN_VIEW_EVERYONE}>Everyone</option>
                {students.map((student) => <option key={student.id} value={student.id}>{fullNameOf(student)}</option>)}
              </select>
            </label>
          ) : null}
          <label className="mb-3 block space-y-1">
            <span className="block text-sm font-semibold text-dashboard-foreground">Why? <span className="font-normal text-dashboard-muted">(optional)</span></span>
            <input value={why} maxLength={WHY_LIMIT} onChange={(event) => setWhy(event.target.value)} className={fieldControlClassName} />
          </label>
          <div role="group" aria-label="Status" className="space-y-1">
            {STATUS_CHOICES.map((status) => (
              <button
                key={status}
                type="button"
                data-choice=""
                aria-pressed={current === status}
                aria-disabled={offlineReason ? true : undefined}
                disabled={pending !== null && pending !== status}
                onClick={() => void choose(status)}
                className="flex min-h-11 w-full items-center gap-2 rounded-dashboard-control px-2 text-left text-dashboard-small font-medium text-dashboard-foreground outline-none hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-dashboard-focus aria-disabled:cursor-not-allowed aria-disabled:opacity-60 aria-pressed:bg-dashboard-surface-subtle"
              >
                <span className={`inline-flex min-w-24 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-dashboard-secondary font-semibold ${STATUS_CHIP_CLASS[status]}`}>
                  <StatusIcon status={status} />
                  {STATUS_LABEL[status]}
                </span>
                {current === status ? <span className="text-dashboard-secondary text-dashboard-muted">Now</span> : null}
              </button>
            ))}
          </div>
          {offlineReason ? <p className="mt-2 text-dashboard-secondary text-dashboard-muted">{offlineReason}</p> : null}
          {error ? <p role="alert" className="mt-2 text-xs text-dashboard-danger">{error}</p> : null}
        </div>,
        document.body,
      ) : null}
    </span>
  )
}
