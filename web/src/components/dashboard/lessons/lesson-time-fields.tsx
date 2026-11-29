'use client'

import { Field, fieldControlClassName } from '@/components/ui/field'
import { durationLabel, endsDayNote } from '@/lib/lessons-format'
import { durationOf } from './lesson-wizard-model'

/**
 * Starts and Ends as two date-time pickers (05 LW-2, LP-03). Both are wall
 * time in the lesson's zone, and Ends can be on a later day: a lesson can start
 * at any hour and run past midnight. Under them: the length, and the day it
 * ends when that is not the start day, or the problem with the times.
 */
export function LessonTimeFields({ start, end, error, onStart, onEnd, autoFocus = false }: {
  start: string
  end: string
  error?: string | null
  onStart: (value: string) => void
  onEnd: (value: string) => void
  autoFocus?: boolean
}) {
  const length = durationOf({ start, end })
  const note = endsDayNote(start, end)
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-3">
        <Field label="Starts">
          <input type="datetime-local" step={300} className={fieldControlClassName} value={start} data-autofocus={autoFocus ? '' : undefined} onChange={(event) => onStart(event.target.value)} />
        </Field>
        <Field label="Ends">
          <input type="datetime-local" step={300} className={fieldControlClassName} value={end} onChange={(event) => onEnd(event.target.value)} />
        </Field>
      </div>
      {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : length > 0 ? (
        <p className="text-dashboard-small text-dashboard-muted">{durationLabel(length)}{note ? ` · ${note}` : ''}</p>
      ) : null}
    </div>
  )
}
