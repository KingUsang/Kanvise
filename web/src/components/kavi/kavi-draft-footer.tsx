'use client'

import { useState } from 'react'
import { ThumbsDown, ThumbsUp, Trash2 } from 'lucide-react'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { fieldControlClassName } from '@/components/ui/field'
import { submitKaviFeedback, updateKaviDraftStatus } from '@/lib/kavi/api'
import type { KaviFeature, KaviFeedbackReasonChip } from '@/lib/kavi/types'

const REASON_CHIPS: Array<{ value: KaviFeedbackReasonChip; label: string }> = [
  { value: 'wrong_facts', label: 'Wrong facts' },
  { value: 'not_what_we_did', label: 'Not what we did' },
  { value: 'wrong_level', label: 'Wrong level' },
  { value: 'too_long', label: 'Too long' },
  { value: 'already_planned', label: 'Already planned' },
  { value: 'not_accurate', label: 'Not accurate' },
  { value: 'not_relevant', label: 'Not relevant' },
  { value: 'other', label: 'Other' },
]

export interface KaviDraftFooterProps {
  draftId?: string | null
  ruleCardKey?: string | null
  feature: KaviFeature
  onDiscard?: () => void
  compact?: boolean
  className?: string
}

export function KaviDraftFooter({
  draftId,
  ruleCardKey,
  feature,
  onDiscard,
  compact = false,
  className = '',
}: KaviDraftFooterProps) {
  const [submittedRating, setSubmittedRating] = useState<'up' | 'down' | null>(null)
  const [expandingDown, setExpandingDown] = useState(false)
  const [selectedReason, setSelectedReason] = useState<KaviFeedbackReasonChip | null>(null)
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedbackError, setFeedbackError] = useState<string | null>(null)

  const hasTarget = Boolean(draftId || ruleCardKey)

  const sendFeedback = async (
    rating: 'up' | 'down',
    reasonChip: KaviFeedbackReasonChip | null = null,
    text: string | null = null,
  ) => {
    if (!hasTarget || submitting) return
    setSubmitting(true)
    setFeedbackError(null)
    try {
      await submitKaviFeedback({
        ...(draftId ? { draft_id: draftId } : { rule_card_key: ruleCardKey as string }),
        feature,
        rating,
        ...(reasonChip ? { reason_chip: reasonChip } : {}),
        ...(text && text.trim() ? { text: text.trim() } : {}),
      })
      setSubmittedRating(rating)
      setExpandingDown(false)
    } catch {
      setFeedbackError("Couldn't send feedback right now.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleDiscard = () => {
    if (draftId) {
      void updateKaviDraftStatus(draftId, 'discarded').catch(() => undefined)
    }
    onDiscard?.()
  }

  return (
    <div
      className={`rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface-hover/60 px-3 py-2.5 ${className}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!compact ? <KaviMark /> : null}
          <span className="text-dashboard-small font-medium text-dashboard-muted">
            Drafted by Kavi
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onDiscard ? (
            <button
              type="button"
              onClick={handleDiscard}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-dashboard-control px-3 text-dashboard-small font-medium text-dashboard-muted hover:bg-dashboard-surface hover:text-dashboard-foreground focus-visible:outline-2 focus-visible:outline-dashboard-focus"
            >
              <Trash2 aria-hidden="true" className="size-4" />
              Discard
            </button>
          ) : null}

          {hasTarget ? (
            submittedRating ? (
              <span
                role="status"
                className="px-2 text-dashboard-small font-medium text-dashboard-success"
              >
                Thanks for your feedback.
              </span>
            ) : (
              <>
                <button
                  type="button"
                  aria-label="Helpful draft"
                  disabled={submitting}
                  onClick={() => void sendFeedback('up')}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-dashboard-focus"
                >
                  <ThumbsUp aria-hidden="true" className="size-4" />
                </button>
                <button
                  type="button"
                  aria-label="Needs improvement"
                  aria-expanded={expandingDown}
                  disabled={submitting}
                  onClick={() => {
                    setFeedbackError(null)
                    setExpandingDown((prev) => !prev)
                  }}
                  className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-dashboard-control border bg-dashboard-surface text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-dashboard-focus ${
                    expandingDown
                      ? 'border-dashboard-primary text-dashboard-primary'
                      : 'border-dashboard-outline'
                  }`}
                >
                  <ThumbsDown aria-hidden="true" className="size-4" />
                </button>
              </>
            )
          ) : null}
        </div>
      </div>

      {expandingDown && !submittedRating ? (
        <div className="mt-3 border-t border-dashboard-outline pt-3">
          <p className="text-dashboard-small font-medium text-dashboard-foreground">
            What wasn&apos;t right? (optional)
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {REASON_CHIPS.map((chip) => {
              const selected = selectedReason === chip.value
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    setSelectedReason((prev) => (prev === chip.value ? null : chip.value))
                  }
                  className={`inline-flex min-h-11 items-center rounded-full border px-3 text-dashboard-small font-medium transition-colors focus-visible:outline-2 focus-visible:outline-dashboard-focus ${
                    selected
                      ? 'border-dashboard-primary bg-dashboard-primary/10 text-dashboard-primary'
                      : 'border-dashboard-outline bg-dashboard-surface text-dashboard-muted hover:text-dashboard-foreground'
                  }`}
                >
                  {chip.label}
                </button>
              )
            })}
          </div>
          <div className="mt-2.5 flex flex-col gap-2 sm:flex-row sm:items-end">
            <textarea
              aria-label="Feedback details"
              placeholder="Tell us what would help (optional)"
              maxLength={500}
              rows={2}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              className={`${fieldControlClassName} min-h-[60px] flex-1 py-2`}
            />
            <button
              type="button"
              disabled={submitting}
              onClick={() => void sendFeedback('down', selectedReason, comment)}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-dashboard-control bg-dashboard-primary px-4 text-sm font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-dashboard-focus"
            >
              {submitting ? 'Sending…' : 'Send feedback'}
            </button>
          </div>
          {feedbackError ? (
            <p role="alert" className="mt-2 text-dashboard-small text-dashboard-danger">
              {feedbackError}
            </p>
          ) : null}
        </div>
      ) : null}

      {!expandingDown && feedbackError ? (
        <p role="alert" className="mt-2 text-dashboard-small text-dashboard-danger">
          {feedbackError}
        </p>
      ) : null}
    </div>
  )
}
