import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DashboardOverview } from '@/lib/dashboard-overview'
import type { KaviSuggestionCardDraft } from '@/lib/kavi/types'
import { DashboardHomeView } from './dashboard-home-view'

const now = new Date('2026-11-27T13:00:00Z')
const days = [
  '2026-11-23',
  '2026-11-24',
  '2026-11-25',
  '2026-11-26',
  '2026-11-27',
  '2026-11-28',
  '2026-11-29',
]

function baseOverview(over: Partial<DashboardOverview> = {}): DashboardOverview {
  return {
    view: 'agency_tutor',
    teaches: true,
    scope: 'own',
    timezone: 'Africa/Lagos',
    classroom_opens_minutes: 15,
    has_any_lesson: true,
    today: [],
    next_lesson: null,
    week: {
      offset: 0,
      today_index: 4,
      days: days.map((date) => ({ date, lesson_count: 0 })),
      lessons: [],
    },
    ...over,
  }
}

function makeCard(index: number, over: Partial<KaviSuggestionCardDraft> = {}): KaviSuggestionCardDraft {
  return {
    card_key: `card-${index}`,
    headline: `Kavi card headline ${index}`,
    evidence_label: `From lesson summary ${index}`,
    based_on: [
      {
        source_type: 'lesson_summary',
        source_id: `l-${index}`,
        label: `Summary ${index}`,
      },
    ],
    action: {
      kind: 'make_topic_next',
      course_id: 'c-1',
      student_id: null,
      topic_id: `top-${index}`,
    },
    ...over,
  }
}

afterEach(cleanup)

describe('Dashboard Kavi suggestions (03 DB-06)', () => {
  it('titles the panel Kavi suggests when enabled and caps combined rule + Kavi cards at 3', () => {
    const ruleSuggestion = {
      kind: 'next_lesson_no_topic' as const,
      lesson_id: 'l-rule',
      lesson_title: 'Monday',
      scheduled_at: '2026-11-30T09:00:00Z',
      course_id: 'c-1',
      course_name: 'Algebra 1 Small Group',
      topic: { id: 'p-1', title: 'Quadratic graphs' },
    }

    render(
      <DashboardHomeView
        overview={baseOverview({ suggestions: [ruleSuggestion] })}
        firstName="Michael"
        now={now}
        mineOnly={false}
        onMineOnlyChange={vi.fn()}
        onWeekChange={vi.fn()}
        kaviSuggestionsEnabled
        kaviDraftId="draft-db-1"
        kaviCards={[makeCard(1), makeCard(2), makeCard(3)]}
      />,
    )

    expect(screen.getByText('Kavi suggests')).toBeInTheDocument()
    expect(screen.getByText(/Monday's lesson has no topic yet/)).toBeInTheDocument()
    expect(screen.getByText('Kavi card headline 1')).toBeInTheDocument()
    expect(screen.getByText('Kavi card headline 2')).toBeInTheDocument()
    expect(screen.queryByText('Kavi card headline 3')).not.toBeInTheDocument()
    expect(screen.getAllByText("Kavi's pick")).toHaveLength(2)
  })

  it('calls onUseKaviCard on Use this and hides the used card', async () => {
    const card1 = makeCard(1)
    const onUseKaviCard = vi.fn().mockResolvedValue(undefined)

    render(
      <DashboardHomeView
        overview={baseOverview({ suggestions: [] })}
        firstName="Michael"
        now={now}
        mineOnly={false}
        onMineOnlyChange={vi.fn()}
        onWeekChange={vi.fn()}
        kaviSuggestionsEnabled
        kaviDraftId="draft-db-1"
        kaviCards={[card1]}
        onUseKaviCard={onUseKaviCard}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Use this' }))
    await waitFor(() => expect(onUseKaviCard).toHaveBeenCalledWith(card1))
    expect(screen.queryByText('Kavi card headline 1')).not.toBeInTheDocument()
  })

  it('shows Why not? chips after Not now and reports the chosen reason', () => {
    const onDismissSuggestion = vi.fn()

    render(
      <DashboardHomeView
        overview={baseOverview({ suggestions: [] })}
        firstName="Michael"
        now={now}
        mineOnly={false}
        onMineOnlyChange={vi.fn()}
        onWeekChange={vi.fn()}
        kaviSuggestionsEnabled
        kaviDraftId="draft-db-2"
        kaviCards={[makeCard(1)]}
        onDismissSuggestion={onDismissSuggestion}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText('Kavi card headline 1')).not.toBeInTheDocument()
    expect(screen.getByText('Why not?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Already planned' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Not accurate' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Not relevant' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Not accurate' }))
    expect(onDismissSuggestion).toHaveBeenCalledWith({
      draftId: 'draft-db-2',
      ruleCardKey: undefined,
      reasonChip: 'not_accurate',
    })
    expect(screen.queryByText('Why not?')).not.toBeInTheDocument()
  })
})
