import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AskKaviDraft, KaviSuggestionCardDraft } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  canAskKavi: true,
  stream: {
    phase: 'idle' as 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped',
    requestId: null as string | null,
    items: [] as unknown[],
    expectedItems: null as number | null,
    draftId: 'draft-ask-1' as string | null,
    draft: null as AskKaviDraft | null,
    errorMessage: null as string | null,
    rawError: null as {
      request_id: string
      code: string
      kind: 'not_enough' | 'couldnt_generate' | 'not_available' | 'conflict' | 'rate_limited'
      error: string
      reason_code?: string
      retryable: boolean
    } | null,
    retryable: false,
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('@/lib/kavi/api', () => ({
  submitKaviFeedback: vi.fn(),
  updateKaviDraftStatus: vi.fn(),
}))

vi.mock('@/lib/kavi/hooks', () => ({
  useKaviAvailability: () => ({
    data: {
      configured: true,
      features: { ask_kavi: mocks.canAskKavi },
    },
  }),
  useKaviStream: () => mocks.stream,
}))

import { AskKaviCard } from './ask-kavi-card'
import { KaviStudentSuggestionsCard } from './kavi-student-suggestions-card'

function makeCard(): KaviSuggestionCardDraft {
  return {
    card_key: 'stu-card-1',
    headline: 'Revisit sign errors in simultaneous equations before next week.',
    evidence_label: 'From the summary of 24 Nov',
    based_on: [
      {
        source_type: 'lesson_summary',
        source_id: 'l-10',
        label: 'Summary of 24 Nov',
      },
    ],
    action: {
      kind: 'make_topic_next',
      course_id: 'c-1',
      student_id: 's-1',
      topic_id: 'top-1',
    },
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.canAskKavi = true
  mocks.stream.phase = 'idle'
  mocks.stream.draftId = 'draft-ask-1'
  mocks.stream.draft = null
  mocks.stream.errorMessage = null
  mocks.stream.rawError = null
})

afterEach(cleanup)

describe('AskKaviCard (06 STU-05)', () => {
  it('hides completely when ask_kavi feature is turned off', () => {
    mocks.canAskKavi = false
    const { container } = render(
      <AskKaviCard studentId="s-1" studentFirstName="Casey" primaryCourseId="c-1" />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('submits suggested question chips, shows preparing banner, and renders Based on links + feedback footer when ready', () => {
    const { rerender } = render(
      <AskKaviCard studentId="s-1" studentFirstName="Casey" primaryCourseId="c-1" />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'How is Casey doing?' }))
    expect(mocks.stream.start).toHaveBeenCalledWith({
      student_id: 's-1',
      question: 'How is Casey doing?',
    })

    mocks.stream.phase = 'preparing'
    rerender(<AskKaviCard studentId="s-1" studentFirstName="Casey" primaryCourseId="c-1" />)
    expect(screen.getByText("Kavi is looking through Casey's lessons…")).toBeInTheDocument()

    mocks.stream.phase = 'done'
    mocks.stream.draft = {
      answer: 'Casey sets up linear pairs reliably and only slips on minus signs.',
      based_on: [
        {
          source_type: 'lesson_summary',
          source_id: 'l-10',
          label: 'Summary of 24 Nov',
        },
      ],
      suggestions: [],
    }
    rerender(<AskKaviCard studentId="s-1" studentFirstName="Casey" primaryCourseId="c-1" />)

    expect(
      screen.getByText('Casey sets up linear pairs reliably and only slips on minus signs.'),
    ).toBeInTheDocument()
    const citation = screen.getByRole('link', { name: 'Summary of 24 Nov' })
    expect(citation).toHaveAttribute('href', '/dashboard/lessons/l-10?tab=summary')
    expect(screen.getByText('Drafted by Kavi')).toBeInTheDocument()
  })

  it('shows the calm empty-history note on fewer_than_two_summaries and Try again on other errors', () => {
    mocks.stream.phase = 'error'
    mocks.stream.rawError = {
      request_id: 'req-1',
      code: 'NOT_ENOUGH_CONTEXT',
      kind: 'not_enough',
      error: 'Need 2 summaries',
      reason_code: 'fewer_than_two_summaries',
      retryable: false,
    }

    const { rerender } = render(
      <AskKaviCard studentId="s-1" studentFirstName="Casey" primaryCourseId="c-1" />,
    )

    expect(
      screen.getByText("There isn't enough yet. Ask again after a couple of lesson summaries."),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()

    mocks.stream.phase = 'idle'
    mocks.stream.rawError = null
    rerender(<AskKaviCard studentId="s-1" studentFirstName="Casey" primaryCourseId="c-1" />)

    fireEvent.change(screen.getByRole('textbox', { name: 'Ask Kavi about Casey' }), {
      target: { value: 'How is algebra going?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    expect(mocks.stream.start).toHaveBeenLastCalledWith({
      student_id: 's-1',
      question: 'How is algebra going?',
    })

    mocks.stream.phase = 'error'
    mocks.stream.rawError = {
      request_id: 'req-2',
      code: 'UPSTREAM_ERROR',
      kind: 'couldnt_generate',
      error: 'Timeout',
      retryable: true,
    }
    rerender(<AskKaviCard studentId="s-1" studentFirstName="Casey" primaryCourseId="c-1" />)

    expect(screen.getByText("Kavi couldn't answer right now.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(mocks.stream.start).toHaveBeenCalledTimes(2)
  })
})

describe('KaviStudentSuggestionsCard (06 STU-05)', () => {
  it('hides when empty', () => {
    const { container } = render(
      <KaviStudentSuggestionsCard
        kaviEnabled
        cards={[]}
        onUseCard={vi.fn()}
        onDismissCard={vi.fn()}
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('renders Kavi suggests cards, handles Use this, and submits Why not? feedback on Not now', async () => {
    const card = makeCard()
    const onUseCard = vi.fn().mockResolvedValue(undefined)
    const onDismissCard = vi.fn()

    const { rerender } = render(
      <KaviStudentSuggestionsCard
        kaviEnabled
        cards={[card]}
        draftId="draft-stu-1"
        fallbackCourseId="c-1"
        onUseCard={onUseCard}
        onDismissCard={onDismissCard}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Kavi suggests' })).toBeInTheDocument()
    expect(screen.getByText("Kavi's pick")).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    await waitFor(() => expect(onUseCard).toHaveBeenCalledWith(card))
    expect(screen.queryByText(card.headline)).not.toBeInTheDocument()

    cleanup()
    render(
      <KaviStudentSuggestionsCard
        kaviEnabled
        cards={[card]}
        draftId="draft-stu-1"
        fallbackCourseId="c-1"
        onUseCard={onUseCard}
        onDismissCard={onDismissCard}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    fireEvent.click(screen.getByRole('button', { name: 'Already planned' }))
    expect(onDismissCard).toHaveBeenCalledWith({
      ruleCardKey: undefined,
      draftId: 'draft-stu-1',
      reasonChip: 'already_planned',
    })
  })
})
