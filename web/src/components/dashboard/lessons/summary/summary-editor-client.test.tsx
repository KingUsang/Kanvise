import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'

const mocks = vi.hoisted(() => ({
  online: true,
  push: vi.fn(),
  session: {} as unknown,
  fetchLesson: vi.fn(),
  fetchSummary: vi.fn(),
  saveSummary: vi.fn(),
  completeSummary: vi.fn(),
  closeLessonWithoutSummary: vi.fn(),
  saveLessonNotes: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: vi.fn() }), usePathname: () => '/dashboard/lessons/l-1/summary' }))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info, undo: vi.fn() } }))
vi.mock('@/lib/lessons-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lessons-api')>()),
  fetchLesson: mocks.fetchLesson,
  saveLessonNotes: mocks.saveLessonNotes,
}))
vi.mock('@/lib/lesson-summary-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lesson-summary-api')>()),
  fetchSummary: mocks.fetchSummary,
  saveSummary: mocks.saveSummary,
  completeSummary: mocks.completeSummary,
  closeLessonWithoutSummary: mocks.closeLessonWithoutSummary,
}))

import { takeCompletion, resetCompletionForTests } from '@/lib/lesson-summary-undo'
import { fixtureDetail } from '../lesson-fixtures'
import { fixtureComplete, fixtureSummary } from './summary-fixtures'
import { SummaryEditorClient } from './summary-editor-client'

const session = { isPending: false, isSuccess: true, data: { user: { id: 't-1' } } }
const oneStudent = (over = {}) => fixtureSummary({ students: [{ id: 's-1', first_name: 'Alex', last_name: 'Thompson', joined: true, included: true }], ...over })

beforeEach(() => {
  vi.clearAllMocks()
  resetCompletionForTests()
  mocks.online = true
  mocks.session = session
  mocks.fetchLesson.mockResolvedValue(fixtureDetail({ status: 'awaiting_summary', topic: { id: 'p-1', title: 'Factorising' } }))
  mocks.fetchSummary.mockResolvedValue(oneStudent())
  mocks.saveSummary.mockResolvedValue({ status: 'draft', proposals_added: 0 })
})
afterEach(() => { cleanup(); vi.useRealTimers() })

const renderClient = (delayMs = 20) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><SummaryEditorClient lessonId="l-1" delayMs={delayMs} /></QueryClientProvider>)
const type = async (label: string | RegExp, value: string) => {
  fireEvent.change(await screen.findByRole('textbox', { name: label }), { target: { value } })
}

describe('loading', () => {
  it('shows a skeleton first, then the editor, and asks for both the summary and the lesson', async () => {
    renderClient()
    expect(screen.getByRole('status', { name: 'Loading the summary' })).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'What went well' })).toBeInTheDocument()
    expect(mocks.fetchSummary).toHaveBeenCalledWith('l-1')
    expect(mocks.fetchLesson).toHaveBeenCalledWith('l-1')
  })

  it('says not found for a lesson that is not theirs, and error with Try again for anything else', async () => {
    mocks.fetchSummary.mockRejectedValue(new ApiRequestError(404, 'Lesson not found'))
    renderClient()
    expect(await screen.findByText("We couldn't find this lesson.")).toBeInTheDocument()
    cleanup()
    mocks.fetchSummary.mockRejectedValue(new Error('boom'))
    renderClient()
    expect(await screen.findByText("We couldn't load the summary.", undefined, { timeout: 4000 })).toBeInTheDocument()
  })
})

describe('autosave (08 SM-01)', () => {
  it('saves the whole editor state once typing stops, and shows Saved', async () => {
    renderClient()
    const wentWell = await screen.findByRole('textbox', { name: 'What went well' })
    const workOn = screen.getByRole('textbox', { name: 'What to work on' })
    fireEvent.change(wentWell, { target: { value: 'Set up both equations.' } })
    fireEvent.change(workOn, { target: { value: 'Signs.' } })
    await waitFor(() => expect(mocks.saveSummary).toHaveBeenCalledTimes(1))
    expect(mocks.saveSummary).toHaveBeenCalledWith('l-1', expect.objectContaining({ went_well: 'Set up both equations.', work_on: 'Signs.', topic_ids: [], per_student: false }))
    expect(await screen.findByText(/Saved/)).toBeInTheDocument()
  })

  it('preserves both fields when edits arrive before React renders the first update', async () => {
    renderClient()
    const wentWell = await screen.findByRole('textbox', { name: 'What went well' })
    const workOn = await screen.findByRole('textbox', { name: 'What to work on' })
    act(() => {
      fireEvent.change(wentWell, { target: { value: 'Went well' } })
      fireEvent.change(workOn, { target: { value: 'Signs.' } })
    })
    await waitFor(() => expect(mocks.saveSummary).toHaveBeenCalledTimes(1))
    expect(mocks.saveSummary).toHaveBeenCalledWith('l-1', expect.objectContaining({ went_well: 'Went well', work_on: 'Signs.' }))
  })

  it('starts from the topics ticked in the classroom and saves them with the first edit', async () => {
    mocks.fetchSummary.mockResolvedValue(oneStudent({ ticked_in_lesson_topic_ids: ['p-1'] }))
    renderClient()
    await type('What went well', 'Good')
    await waitFor(() => expect(mocks.saveSummary).toHaveBeenCalled())
    expect(mocks.saveSummary.mock.calls[0][1].topic_ids).toEqual(['p-1'])
  })

  it('says it could not save, with Retry, and keeps what was typed', async () => {
    mocks.saveSummary.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ status: 'draft', proposals_added: 0 })
    renderClient()
    await type('What went well', 'Good')
    await waitFor(() => expect(screen.getAllByText("Couldn't save.").length).toBeGreaterThan(0))
    expect(screen.getByRole('textbox', { name: 'What went well' })).toHaveValue('Good')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(mocks.saveSummary).toHaveBeenCalledTimes(2))
    expect(await screen.findByText(/Saved/)).toBeInTheDocument()
  })

  it('waits while offline, says so, and saves once the connection is back', async () => {
    mocks.online = false
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const tree = () => <QueryClientProvider client={client}><SummaryEditorClient lessonId="l-1" delayMs={20} /></QueryClientProvider>
    const { rerender } = render(tree())
    await type('What went well', 'Typed offline')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)) })
    expect(mocks.saveSummary).not.toHaveBeenCalled()
    expect(screen.getAllByText("Couldn't save.").length).toBeGreaterThan(0)
    expect(screen.getByText(/Keep this page open and it saves when you're back online\./)).toBeInTheDocument()
    mocks.online = true
    rerender(tree())
    await waitFor(() => expect(mocks.saveSummary).toHaveBeenCalledTimes(1))
    expect(mocks.saveSummary.mock.calls[0][1].went_well).toBe('Typed offline')
    expect(await screen.findByText(/Saved/)).toBeInTheDocument()
  })

  it('does not overwrite what is being typed when the summary is fetched again', async () => {
    renderClient()
    await type('What went well', 'My words')
    mocks.fetchSummary.mockResolvedValue(oneStudent({ summary: { status: 'draft', went_well: 'Older text', work_on: '', per_student: false, no_homework: false, extra_covered: [], completed_at: null, edited_at: null } }))
    await waitFor(() => expect(mocks.saveSummary).toHaveBeenCalled())
    expect(screen.getByRole('textbox', { name: 'What went well' })).toHaveValue('My words')
  })
})

describe('Complete (08 SM-04)', () => {
  it('refuses with the message and saves nothing when something is missing', async () => {
    renderClient()
    fireEvent.click((await screen.findAllByRole('button', { name: 'Complete' }))[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('Add what you covered and at least one comment before completing.')
    expect(mocks.completeSummary).not.toHaveBeenCalled()
  })

  it('saves first, completes, and goes to the Summary tab with Review changes when there are changes', async () => {
    mocks.fetchSummary.mockResolvedValue(oneStudent({ ticked_in_lesson_topic_ids: ['p-1'] }))
    mocks.completeSummary.mockResolvedValue({ completed_at: '2037-03-02T17:00:00Z', already: false, proposals_added: 2 })
    renderClient()
    await type('What went well', 'Set up both equations.')
    fireEvent.click(screen.getAllByRole('button', { name: 'Complete' })[0])
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/dashboard/lessons/l-1?tab=summary&review=1'))
    expect(mocks.saveSummary.mock.invocationCallOrder[0]).toBeLessThan(mocks.completeSummary.mock.invocationCallOrder[0])
    expect(takeCompletion('l-1')).toEqual({ lessonId: 'l-1', proposals: 2 })
  })

  it('goes to the Summary tab without the sheet when nothing is proposed', async () => {
    mocks.fetchSummary.mockResolvedValue(oneStudent({ ticked_in_lesson_topic_ids: ['p-1'] }))
    mocks.completeSummary.mockResolvedValue({ completed_at: 'x', already: false, proposals_added: 0 })
    renderClient()
    await type('What to work on', 'Signs')
    fireEvent.click(screen.getAllByRole('button', { name: 'Complete' })[0])
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/dashboard/lessons/l-1?tab=summary'))
  })

  it('does not complete, and says why, when the save fails first', async () => {
    mocks.fetchSummary.mockResolvedValue(oneStudent({ ticked_in_lesson_topic_ids: ['p-1'] }))
    mocks.saveSummary.mockRejectedValue(new Error('boom'))
    renderClient()
    await type('What went well', 'Good')
    fireEvent.click(screen.getAllByRole('button', { name: 'Complete' })[0])
    await waitFor(() => expect(mocks.info).toHaveBeenCalledWith("We couldn't save the summary first. Nothing was completed. Try again."))
    expect(mocks.completeSummary).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it("shows the database's own words when Complete is refused", async () => {
    mocks.fetchSummary.mockResolvedValue(oneStudent({ ticked_in_lesson_topic_ids: ['p-1'] }))
    mocks.completeSummary.mockRejectedValue(new ApiRequestError(409, 'This lesson cannot have a summary written now.'))
    renderClient()
    await type('What went well', 'Good')
    fireEvent.click(screen.getAllByRole('button', { name: 'Complete' })[0])
    await waitFor(() => expect(mocks.info).toHaveBeenCalledWith('This lesson cannot have a summary written now.'))
  })
})

describe('after Complete', () => {
  it('autosaves edits to a complete summary and says when new changes are proposed', async () => {
    mocks.fetchLesson.mockResolvedValue(fixtureDetail({ status: 'complete' }))
    mocks.fetchSummary.mockResolvedValue(fixtureComplete())
    mocks.saveSummary.mockResolvedValue({ status: 'complete', proposals_added: 2 })
    renderClient()
    await type('What to work on', 'Signs when subtracting, and brackets.')
    await waitFor(() => expect(mocks.saveSummary).toHaveBeenCalled())
    await waitFor(() => expect(mocks.info).toHaveBeenCalledWith('2 new course plan changes to review.'))
  })
})

describe('No summary needed', () => {
  it('closes the lesson with the reason and goes to the Summary tab', async () => {
    mocks.closeLessonWithoutSummary.mockResolvedValue({})
    renderClient()
    await screen.findByRole('heading', { name: 'What went well' })
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'No summary needed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cut short' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close lesson' }))
    await waitFor(() => expect(mocks.closeLessonWithoutSummary).toHaveBeenCalledWith('l-1', { reason: 'cut_short', note: null }))
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/dashboard/lessons/l-1?tab=summary'))
    expect(mocks.success).toHaveBeenCalledWith('Lesson closed.')
  })
})
