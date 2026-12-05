import { cleanup, fireEvent, render as rtlRender, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LessonPlanDraft } from '@/lib/kavi/types'

const mocks = vi.hoisted(() => ({
  canLessonPlan: true,
  latestDraft: null as { id: string; draft: LessonPlanDraft } | null,
  updateKaviDraftStatus: vi.fn(),
  success: vi.fn(),
  server: null as any,
  getLessonPlan: vi.fn(),
  saveLessonPlan: vi.fn(),
  clearLessonPlan: vi.fn(),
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
vi.mock('@/lib/lessons-api', () => ({
  getLessonPlan: mocks.getLessonPlan,
  saveLessonPlan: mocks.saveLessonPlan,
  clearLessonPlan: mocks.clearLessonPlan,
}))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: vi.fn() } }))

import { KaviLessonPlanPanel } from './kavi-lesson-plan-panel'

let client: QueryClient
function render(ui: ReactElement) {
  const result = rtlRender(<QueryClientProvider client={client}>{ui}</QueryClientProvider>)
  return { ...result, rerender: (next: ReactElement) => result.rerender(<QueryClientProvider client={client}>{next}</QueryClientProvider>) }
}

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
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mocks.server = null
  mocks.getLessonPlan.mockImplementation(async () => mocks.server)
  mocks.saveLessonPlan.mockImplementation(async (_id: string, input: any) => { mocks.server = { ...input, kavi_draft_id: input.kavi_draft_id ?? null, updated_at: 'now' }; return { updated_at: 'now' } })
  mocks.clearLessonPlan.mockImplementation(async () => { mocks.server = null; return { cleared: true } })
})

describe('KaviLessonPlanPanel (05 LP-01)', () => {
  it('hides Draft button and opens editable manual template via Write my own when Kavi is off', async () => {
    mocks.canLessonPlan = false
    render(<KaviLessonPlanPanel lessonId="l-1" canEdit hasLinkedTopic />)

    fireEvent.click(await screen.findByRole('button', { name: 'Write my own' }))
    expect(screen.queryByRole('button', { name: 'Draft lesson plan' })).not.toBeInTheDocument()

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
    fireEvent.change(await screen.findByLabelText(/Extra context/), {
      target: { value: 'Factoring practice' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Draft lesson plan' }))

    expect(await screen.findByText("Kavi's draft")).toBeInTheDocument()
    expect(screen.getByText('Factorise monic quadratics')).toBeInTheDocument()
    expect(screen.getByText('0–10 min')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copy plan' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Keep this plan' }))
    await waitFor(() => expect(mocks.updateKaviDraftStatus).toHaveBeenCalledWith('draft-lp-1', 'used'))
    await waitFor(() => expect(mocks.saveLessonPlan).toHaveBeenCalledWith('l-1', expect.objectContaining({ source: 'kavi', kavi_draft_id: 'draft-lp-1', edited: false })))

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

  it('saves a written plan to the server on Done and clears it from the server', async () => {
    mocks.canLessonPlan = false
    render(<KaviLessonPlanPanel lessonId="l-1" canEdit hasLinkedTopic />)
    fireEvent.click(await screen.findByRole('button', { name: 'Write my own' }))
    fireEvent.change(screen.getByLabelText('Objectives'), { target: { value: 'Expand two brackets' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(mocks.saveLessonPlan).toHaveBeenCalledWith('l-1', expect.objectContaining({ source: 'manual', plan: expect.objectContaining({ objectives: ['Expand two brackets'] }) })))
    expect(await screen.findByText('Expand two brackets')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Lesson plan actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Clear plan' }))
    await waitFor(() => expect(mocks.clearLessonPlan).toHaveBeenCalledWith('l-1'))
  })

  it('moves a plan kept in this browser before to the server, then forgets it locally', async () => {
    const key = 'kanvise:lesson-plan:acc-1:l-1'
    window.localStorage.setItem(key, JSON.stringify({ plan: { objectives: ['Old local plan'], timed_structure: [], activities: [], check_for_understanding: [] }, source: 'manual', draftId: null, edited: true }))
    render(<KaviLessonPlanPanel lessonId="l-1" canEdit hasLinkedTopic />)
    expect(await screen.findByText('Old local plan')).toBeInTheDocument()
    await waitFor(() => expect(mocks.saveLessonPlan).toHaveBeenCalledWith('l-1', expect.objectContaining({ source: 'manual' })))
    await waitFor(() => expect(window.localStorage.getItem(key)).toBeNull())
  })

  it('shows the plan saved on the server', async () => {
    mocks.server = { plan: { objectives: ['From the server'], timed_structure: [], activities: [], check_for_understanding: [] }, source: 'kavi', kavi_draft_id: 'd-9', edited: false, updated_at: 'x' }
    render(<KaviLessonPlanPanel lessonId="l-1" canEdit hasLinkedTopic />)
    expect(await screen.findByText('From the server')).toBeInTheDocument()
  })
})
