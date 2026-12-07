import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StudentQuizDetail } from '@/lib/quizzes-api'

const getStudentQuiz = vi.fn()

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
vi.mock('@/lib/quizzes-api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/quizzes-api')>('@/lib/quizzes-api')
  return {
    ...actual,
    getStudentQuiz: (...args: unknown[]) => getStudentQuiz(...args),
  }
})

import { StudentQuizClient } from './student-quiz-client'

function renderQuiz(quizId = 'quiz-1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <StudentQuizClient quizId={quizId} />
    </QueryClientProvider>,
  )
}

const finishedQuiz: StudentQuizDetail = {
  id: 'quiz-1',
  course_id: 'course-1',
  title: 'Fractions check-in',
  status: 'sent',
  due_at: null,
  question_count: 2,
  show_answers: true,
  attempt: {
    id: 'att-1',
    started_at: '2026-12-01T10:00:00Z',
    finished_at: '2026-12-01T10:05:00Z',
    score: 1,
    total: 2,
  },
  review_questions: [
    {
      id: 'q1',
      body: 'What is 1/2 + 1/2?',
      chosen_option_id: 'o1',
      correct_option_id: 'o1',
      correct_option_body: '1',
      is_correct: true,
      explanation: 'Two halves make one whole.',
      options: [
        { id: 'o1', body: '1', is_correct: true },
        { id: 'o2', body: '2', is_correct: false },
      ],
    },
    {
      id: 'q2',
      body: 'What is 1/4 + 1/4?',
      chosen_option_id: 'o3',
      correct_option_id: 'o4',
      correct_option_body: '1/2',
      is_correct: false,
      explanation: '2/4 simplifies to 1/2.',
      options: [
        { id: 'o3', body: '1/8', is_correct: false },
        { id: 'o4', body: '1/2', is_correct: true },
      ],
    },
  ],
}

describe('StudentQuizClient revisit review (H-07)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows persisted question-by-question answers and explanations when revisiting a finished quiz with show_answers enabled', async () => {
    getStudentQuiz.mockResolvedValue(finishedQuiz)
    renderQuiz()

    expect(await screen.findByText('You got 1 out of 2')).toBeInTheDocument()
    expect(screen.getByText('1. What is 1/2 + 1/2?')).toBeInTheDocument()
    expect(screen.getByText('Two halves make one whole.')).toBeInTheDocument()
    expect(screen.getByText('2. What is 1/4 + 1/4?')).toBeInTheDocument()
    expect(screen.getByText('1/8')).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()
    expect(screen.getByText('2/4 simplifies to 1/2.')).toBeInTheDocument()
  })

  it('hides score and question breakdown when show_answers is false', async () => {
    getStudentQuiz.mockResolvedValue({ ...finishedQuiz, show_answers: false, review_questions: undefined })
    renderQuiz()

    expect(await screen.findByText('Quiz handed in. Your tutor will review your answers.')).toBeInTheDocument()
    expect(screen.queryByText('1. What is 1/2 + 1/2?')).not.toBeInTheDocument()
  })
})
