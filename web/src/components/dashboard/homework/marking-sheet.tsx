'use client'

import { useState } from 'react'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/sheet'
import { fieldControlClassName } from '@/components/ui/field'
import { markHomework, type HomeworkDetail } from '@/lib/homework-api'
import { updateKaviDraftStatus } from '@/lib/kavi/api'
import { useKaviAvailability, useKaviStream, useLatestKaviDraft } from '@/lib/kavi/hooks'
import type { HomeworkFeedbackDraft } from '@/lib/kavi/types'
import { toast } from '@/lib/toast'

/*
 * HW-05 · Marking sheet (10 HW-05). A side sheet (closes with Back or the ✕).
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
  const [usedDraftId, setUsedDraftId] = useState<string | null>(null)
  const [editedAfterUse, setEditedAfterUse] = useState(false)
  const [dismissedDraftId, setDismissedDraftId] = useState<string | null>(null)

  const kavi = useKaviAvailability()
  const canDraftFeedback = Boolean(
    kavi.data?.features.homework_feedback && student.submission_id,
  )
  const latestDraft = useLatestKaviDraft<HomeworkFeedbackDraft>({
    feature: 'homework_feedback',
    relatedType: 'submission',
    relatedId: student.submission_id,
    enabled: canDraftFeedback,
  })
  const kaviStream = useKaviStream<HomeworkFeedbackDraft>('homework_feedback')

  const rawDraftId = kaviStream.draftId ?? latestDraft.data?.draft?.id ?? null
  const rawDraft = kaviStream.draft ?? latestDraft.data?.draft?.draft ?? null
  const activePreview =
    rawDraft && rawDraftId && rawDraftId !== dismissedDraftId && rawDraftId !== usedDraftId
      ? { draftId: rawDraftId, feedback: rawDraft.feedback }
      : null
  const isStreaming = kaviStream.phase === 'preparing' || kaviStream.phase === 'retrying'

  const startFeedbackDraft = () => {
    if (!student.submission_id || isStreaming) return
    setDismissedDraftId(null)
    void kaviStream.start({
      homework_id: homework.id,
      submission_id: student.submission_id,
    })
  }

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
      if (usedDraftId) {
        void updateKaviDraftStatus(usedDraftId, editedAfterUse ? 'partly_used' : 'used').catch(() => undefined)
      }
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
      if (usedDraftId) {
        void updateKaviDraftStatus(usedDraftId, editedAfterUse ? 'partly_used' : 'used').catch(() => undefined)
      }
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

        <div className="space-y-2">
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
            onChange={(e) => {
              setFeedback(e.target.value)
              if (usedDraftId) setEditedAfterUse(true)
            }}
          />

          {canDraftFeedback ? (
            <div className="space-y-2 pt-1">
              {!activePreview && !isStreaming ? (
                <button
                  type="button"
                  onClick={startFeedbackDraft}
                  className="inline-flex min-h-11 items-center gap-2 rounded-dashboard-control px-2 text-dashboard-small font-semibold text-dashboard-primary hover:underline focus-visible:outline-2 focus-visible:outline-dashboard-focus"
                >
                  <KaviMark />
                  Draft feedback with Kavi
                </button>
              ) : null}

              <KaviStreamBanner
                phase={kaviStream.phase}
                preparingLabel={`Kavi is reading ${name}'s work…`}
                errorMessage={kaviStream.errorMessage}
                retryable={kaviStream.retryable}
                onStop={() => void kaviStream.stop()}
                onRetry={startFeedbackDraft}
              />

              {activePreview ? (
                <div className="space-y-3 rounded-dashboard-panel border border-dashboard-primary/30 bg-dashboard-primary/5 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge tone="info">Kavi&apos;s pick</Badge>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setFeedback(activePreview.feedback)
                          setUsedDraftId(activePreview.draftId)
                          setEditedAfterUse(false)
                        }}
                      >
                        Use this
                      </Button>
                      <Button
                        type="button"
                        variant="quiet"
                        onClick={() => {
                          setDismissedDraftId(activePreview.draftId)
                          void updateKaviDraftStatus(activePreview.draftId, 'discarded').catch(() => undefined)
                          kaviStream.reset()
                        }}
                      >
                        Discard
                      </Button>
                    </div>
                  </div>
                  <p className="whitespace-pre-line text-dashboard-small text-dashboard-foreground">
                    {activePreview.feedback}
                  </p>
                  <KaviDraftFooter
                    draftId={activePreview.draftId}
                    feature="homework_feedback"
                    compact
                  />
                </div>
              ) : null}
            </div>
          ) : null}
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
