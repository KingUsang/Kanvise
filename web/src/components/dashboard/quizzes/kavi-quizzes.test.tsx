import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { QuizDetail } from '@/lib/quizzes-api'
import type { QuizQuestionDraft, QuizQuestionsDraft, SkippedTopic } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  configured: true,
  canQuizQuestions: true,
  saveQuizDraft: vi.fn(),
  getQuiz: vi.fn(),
  closeQuiz: vi.fn(),
  setTopicStatus: vi.fn(),
  streamKaviFeature: vi.fn(),
  updateKaviDraftStatus: vi.fn(),
  submitKaviFeedback: vi.fn(),
  planTopics: [{ id: 'top-1', title: 'Simultaneous equations', module_title: 'Algebra' }],
  stream: {
    phase: 'idle' as 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped',
    requestId: null as string | null,
    items: [] as Array<QuizQuestionDraft | SkippedTopic>,
    expectedItems: null as number | null,
    draftId: null as string | null,
    draft: null as QuizQuestionsDraft | null,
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
  authenticatedApiFetch: vi.fn(async (url: string) => {
    if (url.includes('/plan-topics')) {
      return new Response(JSON.stringify({ data: mocks.planTopics }), { status: 200 })
    }
    return new Response(JSON.stringify({ data: [] }), { status: 200 })
  }),
}))
vi.mock('@/lib/quizzes-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/quizzes-api')>()),
  saveQuizDraft: mocks.saveQuizDraft,
  getQuiz: mocks.getQuiz,
  closeQuiz: mocks.closeQuiz,
}))
vi.mock('@/lib/course-plan-api', () => ({
  setTopicStatus: mocks.setTopicStatus,
}))
vi.mock('@/lib/kavi/api', () => ({
  streamKaviFeature: mocks.streamKaviFeature,
  updateKaviDraftStatus: mocks.updateKaviDraftStatus,
  submitKaviFeedback: mocks.submitKaviFeedback,
}))
vi.mock('@/lib/kavi/hooks', () => ({
  useKaviAvailability: () => ({
    data: {
      configured: mocks.configured,
      features: { quiz_questions: mocks.canQuizQuestions },
    },
  }),
  useKaviStream: () => mocks.stream,
}))

import { NewQuizDialog } from './new-quiz-dialog'
import { QuizBuilder } from './quiz-builder'
import { QuizPageClient } from './quiz-page-client'

function renderWithQuery(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {ui}
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.configured = true
  mocks.canQuizQuestions = true
  mocks.planTopics = [{ id: 'top-1', title: 'Simultaneous equations', module_title: 'Algebra' }]
  mocks.stream.phase = 'idle'
  mocks.stream.items = []
  mocks.stream.draftId = null
  mocks.stream.draft = null
  mocks.stream.errorMessage = null
  mocks.saveQuizDraft.mockResolvedValue({ id: 'qz-1' })
  mocks.setTopicStatus.mockResolvedValue({})
  mocks.updateKaviDraftStatus.mockResolvedValue({})
  mocks.submitKaviFeedback.mockResolvedValue({})
})

afterEach(() => {
  cleanup()
})

describe('NewQuizDialog (11 QZ-01)', () => {
  it('configures topic, count, and difficulty via Generate with Kavi and launches QuizBuilder', async () => {
    renderWithQuery(
      <NewQuizDialog
        open
        courseId="c-1"
        courseName="GCSE Maths"
        onClose={vi.fn()}
        onCreated={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /Generate with Kavi/i }))

    const topicCheckbox = await screen.findByLabelText(/Simultaneous equations/)
    fireEvent.click(topicCheckbox)
    fireEvent.change(screen.getByLabelText('How many questions?'), { target: { value: '10' } })
    fireEvent.change(screen.getByLabelText('Difficulty'), { target: { value: 'harder' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate quiz' }))

    await waitFor(() => expect(mocks.saveQuizDraft).toHaveBeenCalledWith({
      course_id: 'c-1',
      title: '',
      questions: [],
    }))

    await waitFor(() => expect(mocks.stream.start).toHaveBeenCalledWith(
      {
        course_id: 'c-1',
        topic_ids: ['top-1'],
        count: 10,
        difficulty: 'harder',
      },
      expect.any(Object),
    ))
  })
})

describe('QuizBuilder (11 QZ-02)', () => {
  it('streams Kavi questions, shows skipped topic alert, keeps original question on regenerate failure, and appends 5 more', async () => {
    mocks.stream.start.mockImplementationOnce(async (_body: unknown, opts?: any) => {
      opts?.onDone?.(
        {
          suggested_title: 'Linear Systems Check',
          questions: [
            {
              stem: 'Solve 2x + y = 7 and x - y = 2.',
              options: ['x=3, y=1', 'x=2, y=3', 'x=4, y=-1', 'x=1, y=5'],
              correct_index: 0,
              explanation: 'Add both equations to get 3x = 9.',
              topic_id: 'top-1',
            },
          ],
          skipped_topics: [{ topic_id: 'top-2', topic_title: 'Circle theorems', reason: 'No objectives yet' }],
        },
        'draft-qz-1',
      )
    })

    renderWithQuery(
      <QuizBuilder
        quizId="qz-1"
        courseId="c-1"
        courseName="GCSE Maths"
        initialKaviGenerate={{ topic_ids: ['top-1', 'top-2'], count: 5, difficulty: 'mixed' }}
        onDone={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(await screen.findByText(/Check Kavi's questions before sending/i)).toBeInTheDocument()
    expect(screen.getByText(/Kavi couldn't write a question for .*Circle theorems/)).toBeInTheDocument()
    expect(screen.getAllByText('Kavi').length).toBeGreaterThan(0)

    mocks.streamKaviFeature.mockImplementationOnce(async ({ handlers }: any) => {
      handlers.onError({ code: 'UPSTREAM_ERROR', message: 'Boom', retryable: true })
    })
    fireEvent.click(screen.getByRole('button', { name: 'Regenerate' }))

    expect(await screen.findByText("Couldn't regenerate. The question is unchanged.")).toBeInTheDocument()
    expect(screen.getByDisplayValue('Solve 2x + y = 7 and x - y = 2.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mark checked' }))
    expect(screen.queryByText(/Check Kavi's questions before sending/i)).not.toBeInTheDocument()

    mocks.stream.start.mockImplementationOnce(async (_body: unknown, opts?: any) => {
      opts?.onDone?.(
        {
          suggested_title: 'Linear Systems Check',
          questions: [
            {
              stem: 'Solve x + 2y = 8 and x - y = 2.',
              options: ['x=4, y=2', 'x=3, y=2.5', 'x=2, y=3', 'x=5, y=1.5'],
              correct_index: 0,
              explanation: 'Subtract the second equation from the first.',
              topic_id: 'top-1',
            },
          ],
          skipped_topics: [],
        },
        'draft-qz-2',
      )
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add 5 more with Kavi' }))

    await waitFor(() => expect(screen.getByText(/2\. Solve x \+ 2y = 8 and x - y = 2\./)).toBeInTheDocument())
  })
})

describe('QuizPageClient (11 QZ-06)', () => {
  const quizFixture: QuizDetail = {
    id: 'qz-9',
    course_id: 'c-1',
    title: 'Quadratics check',
    status: 'sent',
    due_at: '2026-12-12T18:00:00Z',
    show_answers: true,
    shuffle_options: false,
    sent_at: '2026-12-01T10:00:00Z',
    closed_at: null,
    questions: [
      {
        id: 'q-1',
        position: 1,
        body: 'Factorise x^2 + 5x + 6',
        topic_id: 'top-weak',
        explanation: '(x+2)(x+3)',
        kavi_drafted: false,
        checked: true,
        options: [
          { id: 'o-1', position: 1, body: '(x+2)(x+3)', is_correct: true },
          { id: 'o-2', position: 2, body: '(x+1)(x+6)', is_correct: false },
        ],
      },
    ],
    students: [
      {
        id: 's-1',
        first_name: 'Sam',
        last_name: 'Lee',
        status: 'done',
        score: 0,
        total: 1,
        is_late: false,
        started_at: '2026-12-01T11:00:00Z',
        finished_at: '2026-12-01T11:05:00Z',
      },
    ],
    summary: { total: 1, done: 1, avg_score: 0 },
    by_topic: [{ topic_id: 'top-weak', title: 'Factorising quadratics', correct: 1, total: 4 }],
  }

  it('offers Make it Next and Not now for weak quiz topics', async () => {
    mocks.getQuiz.mockResolvedValue(quizFixture)

    renderWithQuery(<QuizPageClient quizId="qz-9" />)

    expect(await screen.findByText('Most students missed Factorising quadratics. Make it Next?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Make it Next' }))

    await waitFor(() => expect(mocks.setTopicStatus).toHaveBeenCalledWith('c-1', 'top-weak', {
      student_id: 'everyone',
      status: 'next',
      why: 'Missed on quiz',
    }))
  })

  it('submits not_now feedback and dismisses weak topic suggestion card', async () => {
    mocks.getQuiz.mockResolvedValue(quizFixture)

    renderWithQuery(<QuizPageClient quizId="qz-9" />)

    expect(await screen.findByText('Most students missed Factorising quadratics. Make it Next?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))

    expect(mocks.submitKaviFeedback).toHaveBeenCalledWith({
      rule_card_key: 'quiz_weak_topic:qz-9:top-weak',
      feature: 'suggestion_cards',
      rating: 'not_now',
    })
    expect(screen.queryByText('Most students missed Factorising quadratics. Make it Next?')).not.toBeInTheDocument()
  })
})
