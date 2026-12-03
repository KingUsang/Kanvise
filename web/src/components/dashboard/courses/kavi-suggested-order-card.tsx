'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useActiveAccountId } from '@/lib/account-preference'
import { orderNext, setTopicStatus } from '@/lib/course-plan-api'
import { coursePlanQueryKeys } from '@/lib/course-plan-query-keys'
import { updateKaviDraftStatus } from '@/lib/kavi/api'
import { useKaviStream, useLatestKaviDraft } from '@/lib/kavi/hooks'
import type { SuggestedTopicOrderDraft } from '@/lib/kavi/types'
import { toast } from '@/lib/toast'

export function KaviSuggestedOrderCard({
  courseId,
  checkId,
  attemptId,
  studentId,
  studentName,
  topicTitleById,
  hasActionableTopics,
  enabled,
}: {
  courseId: string
  checkId: string
  attemptId: string
  studentId: string
  studentName: string
  topicTitleById: Map<string, string>
  hasActionableTopics: boolean
  enabled: boolean
}) {
  const accountId = useActiveAccountId()
  const queryClient = useQueryClient()
  const [dismissedDraftId, setDismissedDraftId] = useState<string | null>(null)
  const [applied, setApplied] = useState(false)
  const [applying, setApplying] = useState(false)
  const [applyError, setApplyError] = useState<string | null>(null)

  const latest = useLatestKaviDraft<SuggestedTopicOrderDraft>({
    feature: 'suggested_topic_order',
    relatedType: 'starting_check',
    relatedId: checkId,
    enabled: enabled && hasActionableTopics,
  })
  const stream = useKaviStream<SuggestedTopicOrderDraft>('suggested_topic_order')

  if (!enabled || !hasActionableTopics) return null

  const draftId = stream.draftId ?? latest.data?.draft?.id ?? null
  const draft = stream.draft ?? latest.data?.draft?.draft ?? null

  if (draftId && dismissedDraftId === draftId) return null

  const suggestOrder = () => {
    setApplyError(null)
    setApplied(false)
    void stream.start({
      starting_check_id: checkId,
      attempt_id: attemptId,
    })
  }

  const handleUseOrder = async () => {
    if (!draft || applying) return
    const topIds = draft.ordered_topic_ids.slice(0, 5)
    if (topIds.length === 0) return

    setApplying(true)
    setApplyError(null)
    try {
      for (const topicId of topIds) {
        await setTopicStatus(courseId, topicId, {
          student_id: studentId,
          status: 'next',
          why: 'Suggested after starting check',
        })
      }
      await orderNext(courseId, studentId, topIds)
      if (draftId) {
        void updateKaviDraftStatus(draftId, 'used').catch(() => undefined)
      }
      await queryClient.invalidateQueries({ queryKey: coursePlanQueryKeys(accountId).course(courseId) })
      setApplied(true)
      toast.success(`Updated Next topics for ${studentName}.`)
    } catch (err) {
      setApplyError(
        err instanceof Error && err.message
          ? err.message
          : "We couldn't update the Next order. Try again.",
      )
    } finally {
      setApplying(false)
    }
  }

  const handleNotNow = () => {
    if (draftId) {
      setDismissedDraftId(draftId)
      void updateKaviDraftStatus(draftId, 'discarded').catch(() => undefined)
    }
    stream.reset()
  }

  const isStreaming = stream.phase === 'preparing' || stream.phase === 'retrying'

  return (
    <Card className="border-dashboard-outline bg-dashboard-surface-hover/40">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <KaviMark />
          <h4 className="text-dashboard-small font-semibold text-dashboard-foreground">
            Suggested order for {studentName}
          </h4>
        </div>
        {!draft && !isStreaming ? (
          <Button type="button" variant="outline" onClick={suggestOrder}>
            Suggest topic order
          </Button>
        ) : null}
      </div>

      <KaviStreamBanner
        phase={stream.phase}
        preparingLabel="Kavi is ordering the next topics…"
        errorMessage={stream.errorMessage}
        retryable={stream.retryable}
        onStop={() => void stream.stop()}
        onRetry={suggestOrder}
        className="mt-3"
      />

      {draft ? (
        <div className="mt-3 space-y-3">
          <p className="text-dashboard-small font-semibold text-dashboard-foreground">
            {draft.summary_line}
          </p>
          <p className="text-dashboard-small text-dashboard-muted">{draft.rationale}</p>
          <ol className="space-y-1 text-dashboard-small text-dashboard-foreground">
            {draft.ordered_topic_ids.map((topicId, idx) => (
              <li key={topicId} className="flex items-center gap-2">
                <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-dashboard-surface text-xs font-semibold text-dashboard-muted">
                  {idx + 1}
                </span>
                <span>{topicTitleById.get(topicId) ?? 'Topic'}</span>
              </li>
            ))}
          </ol>

          {applyError ? (
            <p role="alert" className="text-dashboard-small text-dashboard-danger">
              {applyError}
            </p>
          ) : null}

          {applied ? (
            <p role="status" className="text-dashboard-small font-semibold text-dashboard-success">
              Added to {studentName}&apos;s Next strip.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="primary"
                pending={applying}
                onClick={() => void handleUseOrder()}
              >
                Use this order
              </Button>
              <Button type="button" variant="outline" onClick={handleNotNow} disabled={applying}>
                Not now
              </Button>
            </div>
          )}

          {draftId ? (
            <KaviDraftFooter draftId={draftId} feature="suggested_topic_order" compact />
          ) : null}
        </div>
      ) : null}
    </Card>
  )
}
