import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SuggestedTopicOrderDraft } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  setTopicStatus: vi.fn(),
  orderNext: vi.fn(),
  updateKaviDraftStatus: vi.fn(),
  success: vi.fn(),
  stream: {
    phase: 'idle' as 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped',
    requestId: null as string | null,
    items: [] as any[],
    expectedItems: null as number | null,
    draftId: 'draft-order-1' as string | null,
    draft: null as SuggestedTopicOrderDraft | null,
    errorMessage: null as string | null,
    retryable: false,
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('@/lib/course-plan-api', () => ({
  setTopicStatus: mocks.setTopicStatus,
  orderNext: mocks.orderNext,
}))
vi.mock('@/lib/kavi/api', () => ({
  updateKaviDraftStatus: mocks.updateKaviDraftStatus,
  submitKaviFeedback: vi.fn(),
}))
vi.mock('@/lib/kavi/hooks', () => ({
  useLatestKaviDraft: () => ({ data: null }),
  useKaviStream: () => mocks.stream,
}))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: vi.fn() } }))

import { KaviSuggestedOrderCard } from './kavi-suggested-order-card'

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.stream.phase = 'idle'
  mocks.stream.draftId = 'draft-order-1'
  mocks.stream.draft = null
  mocks.stream.errorMessage = null
  mocks.setTopicStatus.mockResolvedValue({})
  mocks.orderNext.mockResolvedValue({})
  mocks.updateKaviDraftStatus.mockResolvedValue({})
})

describe('KaviSuggestedOrderCard (04 DIAG-R)', () => {
  it('requests suggested topic order and applies Use this order to the Next strip', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const topicTitleById = new Map([
      ['t-2', 'Factorising'],
      ['t-1', 'Indices'],
    ])

    const { rerender } = render(
      <QueryClientProvider client={qc}>
        <KaviSuggestedOrderCard
          courseId="course-1"
          checkId="check-1"
          attemptId="attempt-1"
          studentId="student-1"
          studentName="Casey Davis"
          topicTitleById={topicTitleById}
          hasActionableTopics
          enabled
        />
      </QueryClientProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Suggest topic order' }))
    expect(mocks.stream.start).toHaveBeenCalledWith({
      starting_check_id: 'check-1',
      attempt_id: 'attempt-1',
    })

    mocks.stream.phase = 'done'
    mocks.stream.draft = {
      ordered_topic_ids: ['t-2', 't-1'],
      summary_line: 'Put Factorising and Indices first?',
      rationale: 'Both build core manipulation fluency.',
    }

    rerender(
      <QueryClientProvider client={qc}>
        <KaviSuggestedOrderCard
          courseId="course-1"
          checkId="check-1"
          attemptId="attempt-1"
          studentId="student-1"
          studentName="Casey Davis"
          topicTitleById={topicTitleById}
          hasActionableTopics
          enabled
        />
      </QueryClientProvider>,
    )

    expect(screen.getByText('Put Factorising and Indices first?')).toBeInTheDocument()
    expect(screen.getByText('Factorising')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Use this order' }))
    await waitFor(() => expect(mocks.orderNext).toHaveBeenCalledWith('course-1', 'student-1', ['t-2', 't-1']))
    expect(mocks.setTopicStatus).toHaveBeenCalledTimes(2)
    expect(mocks.updateKaviDraftStatus).toHaveBeenCalledWith('draft-order-1', 'used')
  })
})
