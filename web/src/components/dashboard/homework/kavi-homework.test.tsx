import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HomeworkDetail } from '@/lib/homework-api'
import type { HomeworkFeedbackDraft, HomeworkSuggestionDraft } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  canSuggestHomework: true,
  canDraftFeedback: true,
  setHomework: vi.fn(),
  markHomework: vi.fn(),
  updateKaviDraftStatus: vi.fn(),
  latestFeedbackDraft: null as { id: string; draft: HomeworkFeedbackDraft } | null,
  stream: {
    phase: 'idle' as 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped',
    requestId: null as string | null,
    items: [] as unknown[],
    expectedItems: null as number | null,
    draftId: null as string | null,
    draft: null as HomeworkSuggestionDraft | HomeworkFeedbackDraft | null,
    errorMessage: null as string | null,
    retryable: false,
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('@/config/api', () => ({ getApiUrl: () => 'http://localhost:4000' }))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/authenticated-fetch', () => ({
  authenticatedApiFetch: vi.fn(async () => new Response(JSON.stringify({ data: [] }), { status: 200 })),
}))
vi.mock('@/lib/homework-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/homework-api')>()),
  setHomework: mocks.setHomework,
  markHomework: mocks.markHomework,
}))
vi.mock('@/lib/kavi/api', () => ({
  updateKaviDraftStatus: mocks.updateKaviDraftStatus,
  submitKaviFeedback: vi.fn(),
}))
vi.mock('@/lib/kavi/hooks', () => ({
  useKaviAvailability: () => ({
    data: {
      configured: true,
      features: {
        homework_suggestion: mocks.canSuggestHomework,
        homework_feedback: mocks.canDraftFeedback,
      },
    },
  }),
  useLatestKaviDraft: () => ({
    data: mocks.latestFeedbackDraft ? { draft: mocks.latestFeedbackDraft, in_progress: false } : null,
  }),
  useKaviStream: () => mocks.stream,
}))

import { MarkingSheet } from './marking-sheet'
import { SetHomeworkDialog } from './set-homework-dialog'

function renderWithQuery(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>,
  )
}

const homeworkFixture: HomeworkDetail = {
  id: 'hw-1',
  course_id: 'c-1',
  title: 'Simultaneous equations sheet',
  description: null,
  deadline_at: '2026-12-10T18:00:00Z',
  status: 'open',
  hand_in_mode: 'both',
  marking_mode: 'mark',
  max_mark: 10,
  lesson_id: 'l-1',
  topic_ids: [],
  closed_at: null,
  students: [],
}

const studentFixture: HomeworkDetail['students'][number] = {
  id: 's-1',
  first_name: 'Maya',
  last_name: 'Patel',
  status: 'handed_in',
  is_late: false,
  submitted_at: '2026-12-08T15:00:00Z',
  score: null,
  feedback: null,
  reviewed_at: null,
  redo_asked_at: null,
  submission_id: 'sub-1',
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.canSuggestHomework = true
  mocks.canDraftFeedback = true
  mocks.latestFeedbackDraft = null
  mocks.stream.phase = 'idle'
  mocks.stream.draftId = null
  mocks.stream.draft = null
  mocks.stream.errorMessage = null
  mocks.setHomework.mockResolvedValue({ id: 'hw-created' })
  mocks.markHomework.mockResolvedValue({})
  mocks.updateKaviDraftStatus.mockResolvedValue({})
})

afterEach(() => {
  cleanup()
})

describe('SetHomeworkDialog (10 HW-01)', () => {
  it('shows From Kavi’s suggestion when prefilled and clears the badge once edited', () => {
    renderWithQuery(
      <SetHomeworkDialog
        open
        courseId="c-1"
        courseName="GCSE Maths"
        lessonId="l-1"
        initialTitle="Practice 6 elimination questions"
        initialDescription="Show both substitution and elimination steps."
        fromKaviSuggestion
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    )

    expect(screen.getByText("From Kavi's suggestion")).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Practice 8 equations' } })
    expect(screen.queryByText("From Kavi's suggestion")).not.toBeInTheDocument()
  })

  it('drafts homework with Kavi when requested and marks draft partly_used when edited before submit', async () => {
    mocks.stream.start.mockImplementation(async (_body: unknown, opts?: any) => {
      opts?.onDone?.(
        {
          title: 'Graphing quadratics recap',
          instructions: 'Plot turning points for problems 1-4.',
          estimated_minutes: 20,
        },
        'draft-hw-1',
      )
    })

    const onSuccess = vi.fn()
    renderWithQuery(
      <SetHomeworkDialog
        open
        courseId="c-1"
        courseName="GCSE Maths"
        lessonId="l-1"
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Draft with Kavi' }))

    expect(mocks.stream.start).toHaveBeenCalledWith({ lesson_id: 'l-1' }, expect.any(Object))
    expect(await screen.findByDisplayValue('Graphing quadratics recap')).toBeInTheDocument()
    expect(screen.getByText("From Kavi's suggestion")).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Graphing quadratics (edited)' } })
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2026-12-20T18:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set homework' }))

    await waitFor(() => expect(mocks.setHomework).toHaveBeenCalledTimes(1))
    expect(mocks.updateKaviDraftStatus).toHaveBeenCalledWith('draft-hw-1', 'partly_used')
    expect(onSuccess).toHaveBeenCalledWith('hw-created')
  })

  it('sends the lesson summary draft so the suggestion reads the summary being written', () => {
    renderWithQuery(<SetHomeworkDialog open courseId="c-1" courseName="GCSE Maths" lessonId="l-1" summaryDraftId="sum-draft-1" onClose={vi.fn()} onSuccess={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Draft with Kavi' }))
    expect(mocks.stream.start).toHaveBeenCalledWith({ lesson_id: 'l-1', summary_draft_id: 'sum-draft-1' }, expect.any(Object))
  })

  it('drafts from the course when opened outside a lesson, with the tutor\'s line, and keeps Kavi\'s topics', async () => {
    mocks.stream.start.mockImplementation(async (_body: unknown, opts?: any) => {
      opts?.onDone?.({ title: 'Factorising practice', instructions: 'Questions 1 to 8.', topic_ids: ['t-1'] }, 'draft-hw-2')
    })
    renderWithQuery(<SetHomeworkDialog open courseId="c-1" courseName="GCSE Maths" onClose={vi.fn()} onSuccess={vi.fn()} />)

    expect(screen.getByText(/last lesson summary and its Next and Needs work topics/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(/What should it cover\?/), { target: { value: 'harder factorising' } })
    fireEvent.click(screen.getByRole('button', { name: 'Draft with Kavi' }))
    expect(mocks.stream.start).toHaveBeenCalledWith({ course_id: 'c-1', brief: 'harder factorising' }, expect.any(Object))
    expect(await screen.findByDisplayValue('Factorising practice')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2036-12-20T18:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Set homework' }))
    await waitFor(() => expect(mocks.setHomework).toHaveBeenCalledWith(expect.objectContaining({ course_id: 'c-1', topic_ids: ['t-1'] })))
  })
})

describe('MarkingSheet (10 HW-05)', () => {
  it('only drafts feedback on explicit click, keeps Kavi pick separate until Use this, and never fills mark', async () => {
    mocks.stream.start.mockImplementation(async () => {
      mocks.stream.phase = 'done'
      mocks.stream.draftId = 'draft-fb-1'
      mocks.stream.draft = {
        feedback: 'Clear method on Q1-Q3; double-check sign flips in Q4.',
      }
    })

    const { rerender } = renderWithQuery(
      <MarkingSheet
        homework={homeworkFixture}
        student={studentFixture}
        onClose={vi.fn()}
        onNext={vi.fn()}
      />,
    )

    expect(mocks.stream.start).not.toHaveBeenCalled()
    expect(screen.getByLabelText(/^Mark \(out of/)).toHaveValue(null)
    expect(screen.getByLabelText(/Feedback/)).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'Draft feedback with Kavi' }))
    expect(mocks.stream.start).toHaveBeenCalledWith({ homework_id: 'hw-1', submission_id: 'sub-1' })

    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <MarkingSheet
          homework={homeworkFixture}
          student={studentFixture}
          onClose={vi.fn()}
          onNext={vi.fn()}
        />
      </QueryClientProvider>,
    )

    expect(screen.getByText("Kavi's pick")).toBeInTheDocument()
    expect(screen.getByLabelText(/Feedback/)).toHaveValue('')
    expect(screen.getByLabelText(/^Mark \(out of/)).toHaveValue(null)

    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    expect(screen.getByLabelText(/Feedback/)).toHaveValue('Clear method on Q1-Q3; double-check sign flips in Q4.')
    expect(screen.getByLabelText(/^Mark \(out of/)).toHaveValue(null)

    fireEvent.change(screen.getByLabelText(/^Mark \(out of/), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(mocks.markHomework).toHaveBeenCalledWith('hw-1', 's-1', expect.objectContaining({
      mark: 8,
      feedback: 'Clear method on Q1-Q3; double-check sign flips in Q4.',
    })))
    expect(mocks.updateKaviDraftStatus).toHaveBeenCalledWith('draft-fb-1', 'used')
  })

  it('discards Kavi pick and calls discarded status without touching tutor feedback', async () => {
    mocks.latestFeedbackDraft = {
      id: 'draft-fb-2',
      draft: { feedback: 'Good effort on balancing equations.' },
    }

    renderWithQuery(
      <MarkingSheet
        homework={homeworkFixture}
        student={{ ...studentFixture, feedback: 'Existing tutor note.' }}
        onClose={vi.fn()}
        onNext={vi.fn()}
      />,
    )

    expect(screen.getByText("Kavi's pick")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))

    expect(mocks.updateKaviDraftStatus).toHaveBeenCalledWith('draft-fb-2', 'discarded')
    expect(screen.queryByText("Kavi's pick")).not.toBeInTheDocument()
    expect(screen.getByLabelText(/Feedback/)).toHaveValue('Existing tutor note.')
  })
})
