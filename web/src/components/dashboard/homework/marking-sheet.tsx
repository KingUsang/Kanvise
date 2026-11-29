'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { fieldControlClassName } from '@/components/ui/field'
import { markHomework, type HomeworkDetail } from '@/lib/homework-api'
import { toast } from '@/lib/toast'

/*
 * HW-05 · Marking sheet (10 HW-05). A side sheet (closes with Back or the ✕).
 * No Kavi draft: checkpoint C. Topic choices (Got it / Needs more work) are deferred
 * to when the topic status model is fully wired (CRS-08 is checkpoint C for feedback).
 */

type Props = {
  homework: HomeworkDetail
  student: HomeworkDetail['students'][number]
  onClose: () => void
  onNext: () => void
}

export function MarkingSheet({ homework, student, onClose, onNext }: Props) {
  const name = `${student.first_name} ${student.last_name}`.trim() || 'A student'
  const [mark, setMark] = useState('')
  const [feedback, setFeedback] = useState(student.feedback ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSave(next: boolean) {
    setError(null)
    if (homework.marking_mode === 'mark') {
      const markNum = Number(mark)
      if (mark === '' || isNaN(markNum)) { setError(`Add a mark out of ${homework.max_mark}.`); return }
      if (markNum < 0 || markNum > homework.max_mark) { setError(`The mark must be between 0 and ${homework.max_mark}.`); return }
    }
    setBusy(true)
    try {
      await markHomework(homework.id, student.id, {
        mark: homework.marking_mode === 'mark' ? Number(mark) : null,
        feedback: feedback.trim() || null,
        choices: [],
        redo: false,
      })
      toast.success(`${name}'s homework marked.`)
      if (next) onNext()
      else onClose()
    } catch {
      setError('We couldn\'t save the mark. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function handleRedo() {
    setError(null)
    setBusy(true)
    try {
      await markHomework(homework.id, student.id, {
        mark: null,
        feedback: feedback.trim() || null,
        choices: [],
        redo: true,
      })
      toast.success(`Sent back to ${name} for a redo.`)
      onClose()
    } catch {
      setError('We couldn\'t send the redo. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open onClose={onClose} title={`Marking: ${name}`}>
      <div className="space-y-4 p-4">
        <p className="text-dashboard-small text-dashboard-muted">
          Handed in {student.submitted_at ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(student.submitted_at)) : ''}
          {student.is_late ? ' · late' : ''}
        </p>

        {homework.marking_mode === 'mark' ? (
          <div className="space-y-1">
            <label htmlFor="mark-score" className="block text-dashboard-small font-semibold text-dashboard-foreground">
              Mark (out of {homework.max_mark})
            </label>
            <input
              id="mark-score"
              type="number"
              min="0"
              max={homework.max_mark}
              step="0.5"
              className={fieldControlClassName}
              placeholder={`0 to ${homework.max_mark}`}
              value={mark}
              onChange={(e) => setMark(e.target.value)}
            />
          </div>
        ) : null}

        <div className="space-y-1">
          <label htmlFor="mark-feedback" className="block text-dashboard-small font-semibold text-dashboard-foreground">
            Feedback <span className="font-normal text-dashboard-muted">(optional)</span>
          </label>
          <textarea
            id="mark-feedback"
            className={`${fieldControlClassName} min-h-32`}
            rows={5}
            maxLength={5000}
            placeholder="What they did well, and what to fix."
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
        </div>

        {error ? <p role="alert" className="text-dashboard-small text-dashboard-danger">{error}</p> : null}

        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={busy} onClick={() => void handleSave(true)}>Save and next</Button>
          <Button variant="outline" disabled={busy} onClick={() => void handleSave(false)}>Save</Button>
          <Button variant="outline" disabled={busy} onClick={() => void handleRedo()}>Ask to redo</Button>
        </div>
      </div>
    </Sheet>
  )
}
