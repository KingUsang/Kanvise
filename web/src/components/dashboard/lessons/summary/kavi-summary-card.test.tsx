import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonSummaryDraft } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  canRecording: true,
  canNotes: true,
  recordingResponse: null as any,
  notesDraftResponse: null as any,
  stream: {
    phase: 'idle' as 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped',
    requestId: null as string | null,
    items: [] as any[],
    expectedItems: null as number | null,
    draftId: 'draft-sum-notes-1' as string | null,
    draft: null as LessonSummaryDraft | null,
    errorMessage: null as string | null,
    retryable: false,
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('@/lib/kavi/api', () => ({
  submitKaviFeedback: vi.fn(),
  updateKaviDraftStatus: vi.fn().mockResolvedValue({}),
}))
vi.mock('@/lib/kavi/hooks', () => ({
  useKaviAvailability: () => ({
    data: {
      configured: true,
      features: {
        summary_from_recording: mocks.canRecording,
        summary_from_notes: mocks.canNotes,
      },
    },
  }),
  useLatestKaviDraft: ({ feature }: { feature: string }) => ({
    data: feature === 'summary_from_recording' ? mocks.recordingResponse : mocks.notesDraftResponse,
  }),
  useKaviStream: () => mocks.stream,
}))

import { KaviSummaryCard } from './kavi-summary-card'

const DRAFT: LessonSummaryDraft = {
  covered_topic_picks: [{ topic_id: 'p-1', label: 'Factorising', evidence: 'Solved 3 problems' }],
  what_went_well: 'Clear setup',
  what_to_work_on: 'Watch signs',
  student_work_on_overrides: [],
  homework_suggestion: null,
}

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.canRecording = true
  mocks.canNotes = true
  mocks.recordingResponse = { recording_state: 'none', in_progress: false, active_request_id: null, draft: null }
  mocks.notesDraftResponse = { in_progress: false, active_request_id: null, draft: null }
  mocks.stream.phase = 'idle'
})

describe('KaviSummaryCard (08 SM-01, SM-02)', () => {
  it('shows preparing then ready recording draft with Show it button', () => {
    const onApplyDraft = vi.fn()
    mocks.recordingResponse = { recording_state: 'preparing', in_progress: true, draft: null }

    const { rerender } = render(
      <KaviSummaryCard
        lessonId="l-1"
        lessonNotes=""
        hasShownDraft={false}
        shownDraftId={null}
        shownDraftFeature={null}
        onApplyDraft={onApplyDraft}
        onDiscardDraft={vi.fn()}
        onOpenNotes={vi.fn()}
      />,
    )

    expect(screen.getByText('Kavi is listening back to the lesson…')).toBeInTheDocument()
    expect(onApplyDraft).not.toHaveBeenCalled()

    mocks.recordingResponse = {
      recording_state: 'ready',
      in_progress: false,
      draft: { id: 'draft-rec-1', draft: DRAFT },
    }
    rerender(
      <KaviSummaryCard
        lessonId="l-1"
        lessonNotes=""
        hasShownDraft={false}
        shownDraftId={null}
        shownDraftFeature={null}
        onApplyDraft={onApplyDraft}
        onDiscardDraft={vi.fn()}
        onOpenNotes={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Show it' }))
    expect(onApplyDraft).toHaveBeenCalledWith(DRAFT, 'draft-rec-1', 'summary_from_recording')
  })

  it('falls back to lesson notes when recording was too_short and validates >= 20 note chars', () => {
    mocks.recordingResponse = { recording_state: 'too_short', in_progress: false, draft: null }
    const { rerender } = render(
      <KaviSummaryCard
        lessonId="l-1"
        lessonNotes="Short note."
        hasShownDraft={false}
        shownDraftId={null}
        shownDraftFeature={null}
        onApplyDraft={vi.fn()}
        onDiscardDraft={vi.fn()}
        onOpenNotes={vi.fn()}
      />,
    )

    expect(
      screen.getByText('The recording is under 5 minutes, which is too short for Kavi to draft from.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Draft with Kavi' })).toBeDisabled()

    rerender(
      <KaviSummaryCard
        lessonId="l-1"
        lessonNotes="Covered quadratic factorising and sign errors in brackets."
        hasShownDraft={false}
        shownDraftId={null}
        shownDraftFeature={null}
        onApplyDraft={vi.fn()}
        onDiscardDraft={vi.fn()}
        onOpenNotes={vi.fn()}
      />,
    )

    const btn = screen.getByRole('button', { name: 'Draft with Kavi' })
    expect(btn).toBeEnabled()
    fireEvent.click(btn)
  })
})
