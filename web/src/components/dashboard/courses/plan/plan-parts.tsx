'use client'

import { ArrowRight, Check, CheckCheck, Circle, Contrast, RotateCcw } from 'lucide-react'
import { Tooltip } from '@/components/ui/tooltip'
import type { ModuleState, PlanStudent, TopicStatus } from '@/lib/course-plan-api'
import { fullNameOf, initialsOf, miniBarFilled, MODULE_STATE_LABEL, segmentCount, segmentFill, statusSpokenLabel, STATUS_LABEL } from './plan-model'

/*
 * Small pieces the Course plan screens share (04 CRS-04): status chips (an
 * icon plus a word, never colour alone, SH-12), the segmented progress bar
 * and the six-segment mini bar.
 */

const iconClass = 'size-3.5 shrink-0'

export function StatusIcon({ status, className = iconClass }: { status: TopicStatus; className?: string }) {
  const props = { 'aria-hidden': true as const, className, strokeWidth: 2.25 }
  if (status === 'next') return <ArrowRight {...props} />
  if (status === 'taught') return <Check {...props} />
  if (status === 'needs_work') return <RotateCcw {...props} />
  if (status === 'knows_it') return <CheckCheck {...props} />
  return null
}

/** Next: indigo outline. Taught: neutral fill. Needs work: amber fill. Knows it: green outline. */
export const STATUS_CHIP_CLASS: Record<TopicStatus, string> = {
  none: 'border border-dashed border-dashboard-outline-strong bg-transparent text-dashboard-muted',
  next: 'border border-dashboard-entity-lesson bg-transparent text-dashboard-entity-lesson',
  taught: 'border border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-foreground',
  needs_work: 'border border-dashboard-warning bg-dashboard-warning-surface text-dashboard-foreground',
  knows_it: 'border border-dashboard-success bg-transparent text-dashboard-success',
}

const chipBase = 'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-dashboard-secondary font-medium'

/** The chip itself: icon and word. */
export function TopicChip({ status, className = '' }: { status: TopicStatus; className?: string }) {
  return (
    <span key={status} data-status={status} className={`${chipBase} ${STATUS_CHIP_CLASS[status]} animate-dashboard-status-in ${className}`.trim()}>
      <StatusIcon status={status} />
      {STATUS_LABEL[status]}
    </span>
  )
}

/** Everyone view: initials and the status icon, with the word in the tooltip and the accessible name. */
export function StudentChip({ student, status }: { student: PlanStudent; status: TopicStatus }) {
  const word = `${fullNameOf(student)}: ${statusSpokenLabel(status)}`
  return (
    <Tooltip content={word} describes={false} side="top">
      <span
        role="img"
        aria-label={word}
        data-status={status}
        key={status}
        className={`inline-flex h-7 min-w-7 items-center justify-center gap-0.5 rounded-full px-1.5 text-xs font-medium animate-dashboard-status-in ${STATUS_CHIP_CLASS[status]}`}
      >
        {initialsOf(student)}
        <StatusIcon status={status} className="size-3" />
      </span>
    </Tooltip>
  )
}

const MODULE_CHIP_CLASS: Record<ModuleState, string> = {
  not_started: 'border border-dashboard-outline bg-transparent text-dashboard-muted',
  in_progress: 'border border-dashboard-outline bg-dashboard-surface text-dashboard-foreground',
  complete: 'border border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-foreground',
}

/** Not started (empty circle), In progress (half-filled circle), Complete (neutral, with a tick). */
export function ModuleStateChip({ state }: { state: ModuleState }) {
  const Icon = state === 'complete' ? Check : state === 'in_progress' ? Contrast : Circle
  return (
    <span key={state} data-state={state} className={`${chipBase} ${MODULE_CHIP_CLASS[state]} animate-dashboard-status-in`}>
      <Icon aria-hidden="true" className={iconClass} strokeWidth={2.25} />
      {MODULE_STATE_LABEL[state]}
    </span>
  )
}

/**
 * The segmented progress bar: one segment per module (at most 12), filled
 * evenly from the left to match `covered` of `total` topics. The numbers are
 * in the progressbar's text value, so the segments only decorate.
 */
export function SegmentedProgress({ covered, total, modules, label = 'Topics covered', valueText }: { covered: number; total: number; modules: number; label?: string; valueText: string }) {
  const segments = segmentCount(modules)
  const filled = segmentFill(covered, total, segments)
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={covered} aria-valuetext={valueText} className="flex h-2 gap-1">
      {Array.from({ length: segments }, (_, index) => {
        const share = Math.max(0, Math.min(1, filled - index))
        return (
          <span key={index} className="h-full min-w-0 flex-1 overflow-hidden rounded-full bg-dashboard-outline">
            <span className="block h-full rounded-full bg-dashboard-primary" style={{ width: `${share * 100}%` }} />
          </span>
        )
      })}
    </div>
  )
}

/** Six segments for one module: "3 of 6" in words, the bar is decoration. */
export function MiniBar({ covered, count }: { covered: number; count: number }) {
  const filled = miniBarFilled(covered, count)
  return (
    <span aria-hidden="true" className="flex h-1.5 w-16 shrink-0 gap-0.5">
      {Array.from({ length: 6 }, (_, index) => (
        <span key={index} className={`h-full flex-1 rounded-full transition-colors duration-500 motion-reduce:transition-none ${index < filled ? 'bg-dashboard-primary' : 'bg-dashboard-outline'}`} />
      ))}
    </span>
  )
}
