'use client'

import { KaviDraftFooter } from '@/components/kavi/kavi-draft-footer'
import { KaviStreamBanner } from '@/components/kavi/kavi-stream-banner'
import { KaviMark } from '@/components/onboarding/kavi-line'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { LiveRegion } from '@/components/ui/live-region'
import { useKaviAvailability, useKaviStream, useLatestKaviDraft } from '@/lib/kavi/hooks'
import type { LessonSummaryDraft } from '@/lib/kavi/types'

function notesPreview(notes: string): string {
  return notes
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' · ')
}

export function KaviSummaryCard({
  lessonId,
  lessonNotes,
  hasShownDraft,
  shownDraftId,
  shownDraftFeature,
  onApplyDraft,
  onDiscardDraft,
  onOpenNotes,
  onFlushNotes,
}: {
  lessonId: string
  lessonNotes: string
  hasShownDraft: boolean
  shownDraftId: string | null
  shownDraftFeature: 'summary_from_recording' | 'summary_from_notes' | null
  onApplyDraft: (
    draft: LessonSummaryDraft,
    draftId: string,
    feature: 'summary_from_recording' | 'summary_from_notes',
  ) => void
  onDiscardDraft: () => void
  onOpenNotes: () => void
  onFlushNotes?: () => Promise<void>
}) {
  const kavi = useKaviAvailability()
  const canRecording = Boolean(kavi.data?.features.summary_from_recording)
  const canNotes = Boolean(kavi.data?.features.summary_from_notes)

  const recordingQuery = useLatestKaviDraft<LessonSummaryDraft>({
    feature: 'summary_from_recording',
    relatedType: 'lesson',
    relatedId: lessonId,
    enabled: canRecording,
    pollIntervalMs: 4000,
  })
  const notesLatestQuery = useLatestKaviDraft<LessonSummaryDraft>({
    feature: 'summary_from_notes',
    relatedType: 'lesson',
    relatedId: lessonId,
    enabled: canNotes,
  })
  const notesStream = useKaviStream<LessonSummaryDraft>('summary_from_notes')

  if (!canRecording && !canNotes) return null

  const recordingState = recordingQuery.data?.recording_state ?? 'none'
  const recordingDraft = recordingQuery.data?.draft
  const recordingPreparing =
    canRecording && (recordingState === 'preparing' || Boolean(recordingQuery.data?.in_progress))
  const recordingReady =
    canRecording && recordingState === 'ready' && Boolean(recordingDraft)

  const trimmedNotes = lessonNotes.trim()
  const hasNotes = trimmedNotes.length > 0
  const hasEnoughNotes = trimmedNotes.length >= 20
  const previewText = notesPreview(lessonNotes)
  const isStreaming = notesStream.phase === 'preparing' || notesStream.phase === 'retrying'

  const startFromNotes = async () => {
    if (!hasEnoughNotes || isStreaming) return
    await onFlushNotes?.()
    void notesStream.start(
      { lesson_id: lessonId },
      {
        onDone: (completedDraft, completedDraftId) => {
          onApplyDraft(completedDraft, completedDraftId, 'summary_from_notes')
        },
      },
    )
  }

  const recordingReasonLine =
    recordingState === 'too_short'
      ? 'The recording is under 5 minutes, which is too short for Kavi to draft from.'
      : recordingState === 'no_consent'
        ? "Recording AI drafting wasn't used because not every student consented to recording."
        : recordingState === 'failed'
          ? "Kavi couldn't draft from the recording. Nothing you typed was changed."
          : recordingState === 'none'
            ? "This lesson wasn't recorded."
            : null

  return (
    <Card
      aria-labelledby="kavi-summary-heading"
      className="border-dashboard-primary/25 bg-dashboard-surface-hover/50 space-y-3"
    >
      <LiveRegion message={hasShownDraft ? "Kavi's summary draft is ready." : ''} />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <KaviMark />
          <div>
            <h2 id="kavi-summary-heading" className="text-dashboard-body font-semibold text-dashboard-foreground">
              {hasShownDraft
                ? "Check Kavi's draft before completing. It can get things wrong."
                : recordingPreparing
                  ? 'Kavi is listening back to the lesson…'
                  : recordingReady
                    ? "Kavi's draft is ready."
                    : 'Draft with Kavi'}
            </h2>
            {recordingPreparing ? (
              <p className="mt-0.5 text-dashboard-small text-dashboard-muted">
                Kavi drafts from what was said in the lesson.
              </p>
            ) : recordingReady && !hasShownDraft ? (
              <p className="mt-0.5 text-dashboard-small text-dashboard-muted">
                Kavi drafted this from the lesson recording. Show it to review before completing.
              </p>
            ) : !hasShownDraft && recordingReasonLine ? (
              <p className="mt-0.5 text-dashboard-small text-dashboard-muted">{recordingReasonLine}</p>
            ) : null}
          </div>
        </div>

        {recordingReady && !hasShownDraft && recordingDraft ? (
          <Button
            type="button"
            variant="primary"
            onClick={() =>
              onApplyDraft(recordingDraft.draft, recordingDraft.id, 'summary_from_recording')
            }
          >
            Show it
          </Button>
        ) : null}
      </div>

      {!recordingPreparing && !recordingReady && !hasShownDraft && notesLatestQuery.data?.draft ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-dashboard-control border border-dashboard-outline bg-dashboard-surface px-3 py-2">
          <p className="text-dashboard-small text-dashboard-foreground">
            Kavi already drafted this summary from your notes.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              onApplyDraft(
                notesLatestQuery.data!.draft!.draft,
                notesLatestQuery.data!.draft!.id,
                'summary_from_notes',
              )
            }
          >
            Show it
          </Button>
        </div>
      ) : null}

      {!recordingPreparing && !recordingReady && !hasShownDraft && canNotes ? (
        <div className="space-y-2.5 border-t border-dashboard-outline pt-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="primary"
              disabled={!hasEnoughNotes || isStreaming}
              onClick={() => void startFromNotes()}
              className="gap-2"
            >
              <KaviMark />
              Draft with Kavi
            </Button>
            <p className="text-dashboard-small text-dashboard-muted">
              Kavi reads your lesson notes to draft this. Check it before you complete it, because students see the summary.
            </p>
          </div>

          {!hasNotes ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-dashboard-small text-dashboard-muted">
                Add a few lesson notes or record the lesson, and Kavi can draft this for you.
              </p>
              <Button type="button" variant="outline" onClick={onOpenNotes}>
                Add lesson notes
              </Button>
            </div>
          ) : !hasEnoughNotes ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-dashboard-small text-dashboard-muted">
                Kavi needs a bit more to go on. Add a sentence about what you covered to your lesson notes.
              </p>
              <Button type="button" variant="outline" onClick={onOpenNotes}>
                Edit lesson notes
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-dashboard-control bg-dashboard-surface px-3 py-2">
              <p className="min-w-0 flex-1 truncate text-dashboard-small text-dashboard-muted">
                {previewText}
              </p>
              <Button type="button" variant="quiet" onClick={onOpenNotes}>
                Edit lesson notes
              </Button>
            </div>
          )}

          <KaviStreamBanner
            phase={notesStream.phase}
            preparingLabel="Kavi is drafting your summary…"
            itemCount={notesStream.items.length}
            expectedItems={notesStream.expectedItems}
            errorMessage={notesStream.errorMessage}
            retryable={notesStream.retryable}
            onStop={() => void notesStream.stop()}
            onRetry={() => void startFromNotes()}
          />
        </div>
      ) : null}

      {hasShownDraft ? (
        <div className="space-y-3">
          {canNotes && hasEnoughNotes && shownDraftFeature === 'summary_from_notes' ? (
            <div>
              <Button
                type="button"
                variant="outline"
                disabled={isStreaming}
                onClick={() => void startFromNotes()}
              >
                Regenerate
              </Button>
            </div>
          ) : null}
          <KaviDraftFooter
            draftId={shownDraftId}
            feature={shownDraftFeature ?? 'summary_from_notes'}
            compact
            onDiscard={onDiscardDraft}
          />
        </div>
      ) : null}
    </Card>
  )
}
