import { findPickers } from '@/test/open-pickers'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const viewer = vi.hoisted(() => ({ zone: 'Africa/Lagos' }))
vi.mock('@/lib/time-zone', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/time-zone')>()), viewerZone: () => viewer.zone, browserZone: () => viewer.zone }))
import { ApiRequestError } from '@/lib/api-request'

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  push: vi.fn(),
  session: {} as unknown,
  fetchLesson: vi.fn(),
  fetchLessonOptions: vi.fn(),
  rescheduleLesson: vi.fn(),
  cancelLesson: vi.fn(),
  restoreLessons: vi.fn(),
  setLessonTopic: vi.fn(),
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
  rescheduleLesson: mocks.rescheduleLesson,
  cancelLesson: mocks.cancelLesson,
  restoreLessons: mocks.restoreLessons,
  setLessonTopic: mocks.setLessonTopic,
  checkLessonClashes: vi.fn().mockResolvedValue({ occurrences: 1, clashes: [] }),
}))

import { fixtureCourse, fixtureDetail } from './lesson-fixtures'
import { LessonPageClient } from './lesson-page-client'

const session = (isAdmin = true) => ({ isPending: false, isSuccess: true, data: { user: { id: 't-1' }, capabilities: { isAdmin, isTutor: !isAdmin, organisationType: 'centre' }, view: { active: isAdmin ? 'admin' : 'tutor' } } })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  mocks.session = session()
  mocks.fetchLesson.mockResolvedValue(fixtureDetail())
  mocks.fetchLessonOptions.mockResolvedValue({ courses: [fixtureCourse()], defaults: { timezone: 'Africa/Lagos', duration_minutes: 60, tutor_id: 't-1', independent: false }, plan: { course_id: 'c-1', status: 'active', topics: [{ id: 'p-1', title: 'Factorising', module_title: '' }], next: [] } })
})
afterEach(cleanup)

function renderClient() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LessonPageClient lessonId="l-1" /></QueryClientProvider>)
}

describe('Lesson page client', () => {
  it('loads the lesson and its course plan', async () => {
    renderClient()
    // First test in the file: it also pays for loading the page's code, so allow more than 1s.
    expect(await screen.findByRole('heading', { level: 1, name: 'Quadratic equations' }, { timeout: 4000 })).toBeInTheDocument()
    expect(mocks.fetchLesson).toHaveBeenCalledWith('l-1')
    await waitFor(() => expect(mocks.fetchLessonOptions).toHaveBeenCalledWith('c-1'))
    expect(await screen.findByLabelText('Link a topic')).toBeInTheDocument()
  })

  it('shows the not-found page for a 404 and the error page for anything else', async () => {
    mocks.fetchLesson.mockRejectedValue(new ApiRequestError(404, 'Lesson not found'))
    renderClient()
    expect(await screen.findByText("We couldn't find this lesson.")).toBeInTheDocument()
    cleanup()
    mocks.fetchLesson.mockRejectedValue(new Error('boom'))
    renderClient()
    expect(await screen.findByText("We couldn't load this lesson.", undefined, { timeout: 4000 })).toBeInTheDocument()
  })

  it('shows a skeleton at once while the session loads', () => {
    mocks.session = { isPending: true, isSuccess: false, data: undefined }
    renderClient()
    expect(screen.getByRole('status', { name: 'Loading lesson' })).toBeInTheDocument()
    expect(mocks.fetchLesson).not.toHaveBeenCalled()
  })

  it('keeps the tab in the URL', async () => {
    renderClient()
    await screen.findByRole('heading', { level: 1, name: 'Quadratic equations' })
    fireEvent.click(screen.getByRole('tab', { name: 'Notes' }))
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/lessons/l-1?tab=notes', { scroll: false })
  })

  it('moves a lesson and offers Undo that moves it back to the old wall time', async () => {
    mocks.rescheduleLesson.mockResolvedValue({ lesson_ids: ['l-1'], lesson: fixtureDetail({ scheduled_at: '2037-03-03T09:00:00.000Z' }) })
    renderClient()
    await screen.findByRole('heading', { level: 1, name: 'Quadratic equations' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Reschedule' })[0])
    const dialog = await screen.findByRole('dialog', { name: 'Reschedule lesson' })
    fireEvent.change(within(dialog).getByLabelText('Starts'), { target: { value: '2037-03-03T16:00' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reschedule' }))
    await waitFor(() => expect(mocks.undo).toHaveBeenCalled())
    expect(mocks.rescheduleLesson).toHaveBeenCalledWith('l-1', { starts_at_local: '2037-03-03T16:00', duration_minutes: 60, scope: 'this' })
    const toast = mocks.undo.mock.calls[0][0]
    expect(toast.text).toBe('Lesson moved to Tue 3 Mar, 10:00 AM.')
    mocks.rescheduleLesson.mockResolvedValue({ lesson_ids: ['l-1'], lesson: fixtureDetail() })
    toast.onUndo()
    await waitFor(() => expect(mocks.rescheduleLesson).toHaveBeenLastCalledWith('l-1', { starts_at_local: '2037-03-02T16:00', duration_minutes: 60, scope: 'this' }))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Lesson moved back'))
  })

  it('cancels a lesson with an Undo toast that restores it', async () => {
    mocks.cancelLesson.mockResolvedValue({ lesson_ids: ['l-1'], cancelled_at: '2037-02-25T10:00:00Z', undo_seconds: 300 })
    mocks.restoreLessons.mockResolvedValue({ lesson_ids: ['l-1'] })
    renderClient()
    await screen.findByRole('heading', { level: 1, name: 'Quadratic equations' })
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Cancel lesson' }))
    const dialog = await screen.findByRole('dialog', { name: 'Cancel this lesson?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel lesson' }))
    await waitFor(() => expect(mocks.undo).toHaveBeenCalled())
    expect(mocks.undo.mock.calls[0][0].text).toBe('Lesson cancelled.')
    mocks.undo.mock.calls[0][0].onUndo()
    await waitFor(() => expect(mocks.restoreLessons).toHaveBeenCalledWith(['l-1']))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Lesson restored'))
  })

  it('marks a Not held lesson as cancelled with no Undo toast', async () => {
    mocks.fetchLesson.mockResolvedValue(fixtureDetail({ status: 'not_held' }))
    mocks.cancelLesson.mockResolvedValue({ lesson_ids: ['l-1'], cancelled_at: '2037-03-03T10:00:00Z', undo_seconds: 0 })
    renderClient()
    await screen.findByRole('heading', { level: 1, name: 'Quadratic equations' })
    fireEvent.click(screen.getByRole('button', { name: 'Mark as cancelled' }))
    const dialog = await screen.findByRole('dialog', { name: 'Mark as cancelled?' })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as cancelled' }))
    await waitFor(() => expect(mocks.cancelLesson).toHaveBeenCalledWith('l-1', { scope: 'this', reason: null }))
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith('Lesson marked as cancelled.'))
    expect(mocks.undo).not.toHaveBeenCalled()
  })

  it('Duplicate opens the wizard on the lesson, one week later, and opens the new lesson after scheduling', async () => {
    mocks.fetchLesson.mockResolvedValue(fixtureDetail({ title: 'Factorising', topic: { id: 'p-1', title: 'Factorising' } }))
    renderClient()
    await screen.findByRole('heading', { level: 1, name: 'Factorising' })
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }))
    const wizard = await screen.findByRole('dialog', { name: 'New lesson' })
    expect(within(wizard).getByLabelText('Lesson topic')).toHaveValue('Factorising')
    expect(within(wizard).getByLabelText('Starts')).toHaveValue('2037-03-09T16:00')
    expect(within(wizard).getByLabelText('Ends')).toHaveValue('2037-03-09T17:00')
    fireEvent.click(within(wizard).getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New lesson' })).not.toBeInTheDocument())
  })

  it('links a plan topic from the Lesson plan tab', async () => {
    mocks.setLessonTopic.mockResolvedValue(fixtureDetail({ topic: { id: 'p-1', title: 'Factorising' }, objectives: [{ id: 'o-1', text: 'Factorise a quadratic' }] }))
    renderClient()
    fireEvent.change(await screen.findByLabelText('Link a topic'), { target: { value: 'p-1' } })
    await waitFor(() => expect(mocks.setLessonTopic).toHaveBeenCalledWith('l-1', { plan_topic_id: 'p-1' }))
    expect(await screen.findByText('Factorise a quadratic')).toBeInTheDocument()
  })

  it('opens Edit students and Change tutor with the course people', async () => {
    renderClient()
    await screen.findByRole('heading', { level: 1, name: 'Quadratic equations' })
    await waitFor(() => expect(mocks.fetchLessonOptions).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Edit students' }))
    expect(await screen.findByRole('dialog', { name: 'Edit students' })).toBeInTheDocument()
    await findPickers()
    expect(await screen.findByRole('checkbox', { name: 'Alex Thompson' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(await screen.findByRole('dialog', { name: 'Change tutor' })).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Sam Lee' })).toBeInTheDocument()
  })
})
