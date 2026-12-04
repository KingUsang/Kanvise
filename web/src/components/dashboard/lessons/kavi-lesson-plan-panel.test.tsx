import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonPlanDraft } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  canLessonPlan: true,
  latestDraft: null as { id: string; draft: LessonPlanDraft } | null,
  updateKaviDraftStatus: vi.fn(),
  success: vi.fn(),
  stream: {
    phase: 'idle' as 'idle' | 'preparing' | 'retrying' | 'done' | 'error' | 'stopped',
    requestId: null as string | null,
    items: [] as any[],
    expectedItems: null as number | null,
    draftId: 'draft-lp-1' as string | null,
    draft: null as LessonPlanDraft | null,
    errorMessage: null as string | null,
    retryable: false,
    start: vi.fn(),
    stop: vi.fn(),
    reset: vi.fn(),
  },
}))

vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'acc-1' }))
vi.mock('@/lib/kavi/api', () => ({
  updateKaviDraftStatus: mocks.updateKaviDraftStatus,
  submitKaviFeedback: vi.fn(),
}))
vi.mock('@/lib/kavi/hooks', () => ({
  useKaviAvailability: () => ({
    data: { configured: true, features: { lesson_plan: mocks.canLessonPlan } },
  }),
  useLatestKaviDraft: () => ({ data: mocks.latestDraft ? { draft: mocks.latestDraft, in_progress: false } : null }),
  useKaviStream: () => mocks.stream,
}))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: vi.fn() } }))

import { KaviLessonPlanPanel } from './kavi-lesson-plan-panel'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})
beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  mocks.canLessonPlan = true
  mocks.latestDraft = null
  mocks.stream.phase = 'idle'
  mocks.stream.draftId = 'draft-lp-1'
  mocks.stream.draft = null
  mocks.stream.errorMessage = null
  mocks.updateKaviDraftStatus.mockResolvedValue({})
})

describe('KaviLessonPlanPanel (05 LP-01)', () => {
  it('hides Draft button and opens editable manual template via Write my own when Kavi is off', () => {
    mocks.canLessonPlan = false
    render(<KaviLessonPlanPanel lessonId="l-1" canEdit hasLinkedTopic />)

    expect(screen.queryByRole('button', { name: 'Draft lesson plan' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Write my own' }))

    expect(screen.getByLabelText('Objectives')).toBeInTheDocument()
    expect(screen.getByLabelText('Activities')).toBeInTheDocument()
    expect(screen.getByLabelText('Check for understanding')).toBeInTheDocument()
  })

  it('drafts with Kavi, lets tutor Keep this plan, and keeps existing plan intact when Regenerate fails', async () => {
    mocks.stream.start.mockImplementation(async (_body: unknown, opts?: any) => {
      opts?.onDone?.(
        {
          objectives: ['Factorise monic quadratics'],
          timed_structure: [{ title: 'Warm-up', minutes: 10, details: 'Review factors' }],
          activities: ['Pair matching'],
          check_for_understanding: ['Factorise x^2 + 5x + 6'],
        },
        'draft-lp-1',
      )
    })

    const { rerender } = render(<KaviLessonPlanPanel lessonId="l-1" canEdit hasLinkedTopic={false} />)
    fireEvent.change(screen.getByLabelText(/Extra context/), {
      target: { value: 'Factoring practice' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Draft lesson plan' }))

    expect(await screen.findByText("Kavi's draft")).toBeInTheDocument()
    expect(screen.getByText('Factorise monic quadratics')).toBeInTheDocument()
    expect(screen.getByText('0–10 min')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy plan' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Keep this plan' }))
    await waitFor(() => expect(mocks.updateKaviDraftStatus).toHaveBeenCalledWith('draft-lp-1', 'used'))

    // Simulate failed regenerate
    mocks.stream.phase = 'error'
    mocks.stream.errorMessage = 'Failed'
    rerender(<KaviLessonPlanPanel lessonId="l-1" canEdit hasLinkedTopic={false} />)

    expect(screen.getByText("Couldn't regenerate. Your plan is unchanged.")).toBeInTheDocument()
    expect(screen.getByText('Factorise monic quadratics')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Lesson plan actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(screen.getByLabelText('Objectives')).toHaveValue('Factorise monic quadratics')
  })
})
