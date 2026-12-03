import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  push: vi.fn(),
  session: {} as unknown,
  fetchLesson: vi.fn(),
  fetchLessonOptions: vi.fn(),
  fetchSummary: vi.fn(),
  reopenSummary: vi.fn(),
  markLessonMissed: vi.fn(),
  closeLessonWithoutSummary: vi.fn(),
  undoCloseWithoutSummary: vi.fn(),
  fetchProposals: vi.fn(),
  acceptProposals: vi.fn(),
  undo: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/lessons/l-1',
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info, undo: mocks.undo } }))
vi.mock('@/lib/lessons-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lessons-api')>()),
  fetchLesson: mocks.fetchLesson,
  fetchLessonOptions: mocks.fetchLessonOptions,
}))
vi.mock('@/lib/lesson-summary-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lesson-summary-api')>()),
  fetchSummary: mocks.fetchSummary,
  reopenSummary: mocks.reopenSummary,
  markLessonMissed: mocks.markLessonMissed,
  closeLessonWithoutSummary: mocks.closeLessonWithoutSummary,
  undoCloseWithoutSummary: mocks.undoCloseWithoutSummary,
}))
vi.mock('@/lib/course-plan-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/course-plan-api')>()),
  fetchProposals: mocks.fetchProposals,
  acceptProposals: mocks.acceptProposals,
}))

import { rememberCompletion, resetCompletionForTests } from '@/lib/lesson-summary-undo'
import { fixtureCourse, fixtureDetail } from './lesson-fixtures'
import { LessonPageClient } from './lesson-page-client'
import { fixtureComplete, fixtureSummary } from './summary/summary-fixtures'

const session = { isPending: false, isSuccess: true, data: { user: { id: 't-1' }, capabilities: { isAdmin: true, isTutor: false, organisationType: 'centre' }, view: { active: 'admin' } } }

const proposal = (id: string, source_id: string | null) => ({
  id, topic_id: 'p-1', topic_title: 'Factorising', module_title: 'Equations', student_id: 's-1', student: { first_name: 'Alex', last_name: 'Thompson' },
  current_status: 'next', proposed_status: 'needs_work', source: 'lesson_summary', source_label: 'Lesson summary', source_id, created_at: '2037-03-02T17:00:00Z',
  replaces_hand_choice: false, replaces_since: null, superseded: false, superseded_by: null,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  resetCompletionForTests()
  mocks.search = ''
  mocks.session = session
  mocks.fetchLessonOptions.mockResolvedValue({ courses: [fixtureCourse()], defaults: { timezone: 'Africa/Lagos', duration_minutes: 60, tutor_id: 't-1', independent: false }, plan: null })
  mocks.fetchProposals.mockResolvedValue({ rows: [proposal('r-1', 'l-1'), proposal('r-2', 'someone-elses-lesson')], pendingCount: 2 })
  mocks.acceptProposals.mockResolvedValue({ accepted: 1, skipped: [] })
  mocks.reopenSummary.mockResolvedValue({ set_back: 2, withdrawn: 3 })
})
afterEach(cleanup)

function renderClient() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LessonPageClient lessonId="l-1" /></QueryClientProvider>)
}
const withLesson = (status: 'awaiting_summary' | 'complete' | 'missed', summary = fixtureSummary()) => {
  mocks.fetchLesson.mockResolvedValue(fixtureDetail({ status, topic: { id: 'p-1', title: 'Factorising' } }))
  mocks.fetchSummary.mockResolvedValue(summary)
}

describe('Awaiting summary on the lesson page', () => {
  it('shows the banner with Write summary and opens on the Summary tab', async () => {
    withLesson('awaiting_summary')
    renderClient()
    expect(await screen.findByText(/Write the summary so Alex and Casey know what to work on\./)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Write summary' })[0]).toHaveAttribute('href', '/dashboard/lessons/l-1/summary')
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true')
    expect(mocks.fetchSummary).toHaveBeenCalledWith('l-1')
  })

  it('does not load a summary for a lesson that is still planned', async () => {
    mocks.fetchLesson.mockResolvedValue(fixtureDetail())
    renderClient()
    await screen.findByRole('heading', { level: 1, name: 'Quadratic equations' })
    expect(mocks.fetchSummary).not.toHaveBeenCalled()
  })

  it('No summary needed closes the lesson and shows Lesson closed. with an Undo that reopens it', async () => {
    withLesson('awaiting_summary')
    mocks.closeLessonWithoutSummary.mockResolvedValue({})
    mocks.undoCloseWithoutSummary.mockResolvedValue({ reopened: true })
    renderClient()
    fireEvent.click(await screen.findByRole('button', { name: 'No summary needed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trial lesson' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close lesson' }))
    await waitFor(() => expect(mocks.closeLessonWithoutSummary).toHaveBeenCalledWith('l-1', { reason: 'trial', note: null }))
    await waitFor(() => expect(mocks.undo).toHaveBeenCalled())
    const toast = mocks.undo.mock.calls[0][0]
    expect(toast.text).toBe('Lesson closed.')
    toast.onUndo()
    await waitFor(() => expect(mocks.undoCloseWithoutSummary).toHaveBeenCalledWith('l-1'))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Lesson reopened.'))
  })

  it('Mark as missed asks about Let know, sends it, and refreshes', async () => {
    withLesson('awaiting_summary', fixtureSummary({ nobody_came: true }))
    mocks.markLessonMissed.mockResolvedValue({ missed: true })
    renderClient()
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as missed' }))
    const dialog = screen.getByRole('dialog', { name: 'Mark this lesson as missed?' })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Let Alex and Casey know' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as missed' }))
    await waitFor(() => expect(mocks.markLessonMissed).toHaveBeenCalledWith('l-1', true))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Lesson marked as missed.'))
  })
})

describe('Complete lesson', () => {
  it('shows the summary and copies the student-facing text', async () => {
    withLesson('complete', fixtureComplete())
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderClient()
    expect(await screen.findByText('3 topics this lesson · 12 of 32 on the plan')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Share/ }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy summary' }))
    await waitFor(() => expect(writeText).toHaveBeenCalled())
    expect(writeText.mock.calls[0][0]).toContain('What to work on\nSigns when subtracting')
    expect(writeText.mock.calls[0][0]).not.toContain('PRIVATE')
    expect(mocks.success).toHaveBeenCalledWith('Summary copied.')
  })

  it('shows Lesson complete. with Undo after the editor sent the tutor here, and Undo says what was set back', async () => {
    withLesson('complete', fixtureComplete())
    rememberCompletion({ lessonId: 'l-1', proposals: 3 })
    renderClient()
    await waitFor(() => expect(mocks.undo).toHaveBeenCalled())
    const toast = mocks.undo.mock.calls[0][0]
    expect(toast.text).toBe('Lesson complete.')
    toast.onUndo()
    await waitFor(() => expect(mocks.reopenSummary).toHaveBeenCalledWith('l-1'))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Lesson reopened. 2 course plan changes were set back.'))
  })

  it('says only Lesson reopened. when nothing had been accepted', async () => {
    withLesson('complete', fixtureComplete())
    mocks.reopenSummary.mockResolvedValue({ set_back: 0, withdrawn: 3 })
    rememberCompletion({ lessonId: 'l-1', proposals: 3 })
    renderClient()
    await waitFor(() => expect(mocks.undo).toHaveBeenCalled())
    mocks.undo.mock.calls[0][0].onUndo()
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Lesson reopened.'))
  })

  it('says so when Undo is too late, and shows the toast only once', async () => {
    withLesson('complete', fixtureComplete())
    mocks.reopenSummary.mockRejectedValue(new Error('It is too late to undo this.'))
    rememberCompletion({ lessonId: 'l-1', proposals: 0 })
    renderClient()
    await waitFor(() => expect(mocks.undo).toHaveBeenCalledTimes(1))
    mocks.undo.mock.calls[0][0].onUndo()
    await waitFor(() => expect(mocks.info).toHaveBeenCalledWith('It is too late to undo this.'))
    cleanup()
    renderClient()
    await screen.findByText('3 topics this lesson · 12 of 32 on the plan')
    expect(mocks.undo).toHaveBeenCalledTimes(1)
  })

  it('opens Review changes with only this summary\'s rows, none ticked, when sent here with ?review=1', async () => {
    mocks.search = 'tab=summary&review=1'
    withLesson('complete', fixtureComplete())
    renderClient()
    const sheet = await screen.findByRole('dialog', { name: 'Review changes to the course plan' })
    await waitFor(() => expect(within(sheet).getAllByRole('checkbox')).toHaveLength(1))
    expect(within(sheet).getByRole('checkbox')).not.toBeChecked()
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/lessons/l-1?tab=summary', { scroll: false })
    fireEvent.click(within(sheet).getByRole('checkbox'))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Accept 1 change' }))
    await waitFor(() => expect(mocks.acceptProposals).toHaveBeenCalledWith('c-1', ['r-1']))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Course plan updated.'))
  })

  it('Not now leaves the changes waiting on the Summary tab, and Review changes opens the sheet again', async () => {
    withLesson('complete', fixtureComplete())
    renderClient()
    fireEvent.click(await screen.findByRole('button', { name: 'Review changes' }))
    const sheet = await screen.findByRole('dialog', { name: 'Review changes to the course plan' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Not now' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Review changes to the course plan' })).not.toBeInTheDocument())
    expect(screen.getByText('1 change to review')).toBeInTheDocument()
    expect(mocks.acceptProposals).not.toHaveBeenCalled()
  })

  it('does not open Review changes for a lesson that is not complete (after Undo)', async () => {
    mocks.search = 'tab=summary&review=1'
    withLesson('awaiting_summary')
    renderClient()
    await screen.findByText(/Write the summary so/)
    expect(screen.queryByRole('dialog', { name: 'Review changes to the course plan' })).not.toBeInTheDocument()
  })

  it('says the summary could not load, with Try again', async () => {
    mocks.fetchLesson.mockResolvedValue(fixtureDetail({ status: 'complete' }))
    mocks.fetchSummary.mockRejectedValue(new Error('boom'))
    renderClient()
    expect(await screen.findByText("We couldn't load the summary.", undefined, { timeout: 4000 })).toBeInTheDocument()
    await act(async () => undefined)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
