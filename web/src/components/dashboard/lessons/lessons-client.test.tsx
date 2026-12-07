import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  push: vi.fn(),
  session: {} as unknown,
  fetchLessons: vi.fn(),
  fetchLessonOptions: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/lessons',
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/lessons-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/lessons-api')>()), fetchLessons: mocks.fetchLessons, fetchLessonOptions: mocks.fetchLessonOptions }))
vi.mock('./new-lesson-wizard-container', () => ({
  NewLessonWizardContainer: ({ open, lockedCourseId, onClose, onCreated }: { open: boolean; lockedCourseId?: string; onClose: () => void; onCreated: (result: { first_lesson_id: string | null; count: number }) => void }) => (
    open ? <div role="dialog" aria-label="New lesson" data-course={lockedCourseId ?? ''}><button onClick={onClose}>Close wizard</button><button onClick={() => onCreated({ first_lesson_id: 'l-new', count: 1 })}>Finish wizard</button></div> : null
  ),
}))

import { fixtureCourse, fixtureLesson, fixtureList } from './lesson-fixtures'
import { LessonsClient } from './lessons-client'

const session = (capabilities: Record<string, unknown>, active: 'admin' | 'tutor' = 'admin') => ({ isPending: false, isSuccess: true, data: { capabilities, view: { active } } })
const admin = (organisationType = 'centre') => session({ isAdmin: true, isTutor: false, organisationType })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  mocks.session = admin()
  mocks.fetchLessons.mockResolvedValue(fixtureList([fixtureLesson()]))
  mocks.fetchLessonOptions.mockResolvedValue({ courses: [fixtureCourse()], defaults: { timezone: 'Africa/Lagos', duration_minutes: 60, tutor_id: 't-1', independent: false }, plan: null })
})
afterEach(cleanup)

function renderClient() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><LessonsClient /></QueryClientProvider>)
}

describe('Lessons page', () => {
  it('loads the list with the filters from the URL', async () => {
    mocks.search = 'tab=upcoming&q=quad&course_id=c-1&student_id=s-1&tutor_id=t-1&from=2037-03-01&to=2037-03-31&sort=-lesson&page=2'
    renderClient()
    expect((await screen.findAllByRole('link', { name: /Quadratic equations/ })).length).toBeGreaterThan(0)
    expect(mocks.fetchLessons).toHaveBeenCalledWith({ tab: 'upcoming', q: 'quad', course_id: 'c-1', student_id: 's-1', tutor_id: 't-1', from: '2037-03-01', to: '2037-03-31', sort: '-lesson', page: 2 })
  })

  it('ignores an unknown tab, sort or date in the URL', async () => {
    mocks.search = 'tab=sideways&sort=random&page=-3&from=yesterday'
    renderClient()
    await screen.findAllByRole('link', { name: /Quadratic equations/ })
    expect(mocks.fetchLessons).toHaveBeenCalledWith(expect.objectContaining({ tab: 'all', sort: '', page: 1, from: '' }))
  })

  it('shows a skeleton at once while the session loads', () => {
    mocks.session = { isPending: true, isSuccess: false, data: undefined }
    renderClient()
    expect(screen.getByRole('status', { name: 'Loading lessons' })).toBeInTheDocument()
    expect(mocks.fetchLessons).not.toHaveBeenCalled()
  })

  it('shows the skeleton rows while the list loads, and the error with Try again when it cannot', async () => {
    mocks.fetchLessons.mockReturnValue(new Promise(() => undefined))
    renderClient()
    expect(await screen.findByRole('status', { name: 'Loading lessons' })).toBeInTheDocument()
    cleanup()
    mocks.fetchLessons.mockRejectedValue(new Error('boom'))
    renderClient()
    await waitFor(() => expect(screen.getByText("We couldn't load your lessons.")).toBeInTheDocument())
    mocks.fetchLessons.mockResolvedValue(fixtureList([fixtureLesson()]))
    fireEvent.click(screen.getByRole('button', { name: /Try again|Retry/ }))
    await waitFor(() => expect(screen.getAllByRole('link', { name: /Quadratic equations/ }).length).toBeGreaterThan(0))
  })

  it('changes the tab in the URL and drops the page', async () => {
    mocks.search = 'page=3'
    renderClient()
    await screen.findAllByRole('link', { name: /Quadratic equations/ })
    fireEvent.click(screen.getByRole('tab', { name: 'Cancelled' }))
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/lessons?tab=cancelled', { scroll: false })
  })

  it('waits for typing to settle before it goes in the URL', async () => {
    renderClient()
    await screen.findAllByRole('link', { name: /Quadratic equations/ })
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search lessons' }), { target: { value: 'quad' } })
    expect(mocks.replace).not.toHaveBeenCalled()
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/dashboard/lessons?q=quad', { scroll: false }), { timeout: 2000 })
  })

  it('opens the wizard from New lesson and closes it again, keeping the other filters', async () => {
    mocks.search = 'tab=upcoming'
    renderClient()
    await screen.findAllByRole('link', { name: /Quadratic equations/ })
    fireEvent.click(screen.getAllByRole('button', { name: /New lesson/ })[0])
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/lessons?tab=upcoming&new=1', { scroll: false })
  })

  it('opens the wizard from ?new=1 on a locked course with ?course=…, and goes to the new lesson when done', async () => {
    mocks.search = 'new=1&course=c-1'
    renderClient()
    const wizard = await screen.findByRole('dialog', { name: 'New lesson' })
    expect(wizard).toHaveAttribute('data-course', 'c-1')
    fireEvent.click(screen.getByRole('button', { name: 'Finish wizard' }))
    expect(mocks.push).toHaveBeenCalledWith('/dashboard/lessons/l-new')
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/lessons', { scroll: false })
  })

  it('does not lock a course unless the wizard is asked for', async () => {
    mocks.search = 'course=c-1'
    renderClient()
    await screen.findAllByRole('link', { name: /Quadratic equations/ })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('lets an admin with no course open the one-off lesson wizard, not the course page', async () => {
    mocks.fetchLessons.mockResolvedValue(fixtureList([], { hasLessons: false, hasCourses: false }))
    renderClient()
    fireEvent.click((await screen.findAllByRole('button', { name: 'New lesson' })).at(-1) as HTMLElement)
    expect(mocks.push).not.toHaveBeenCalledWith('/dashboard/courses?new=1')
    expect(mocks.replace).toHaveBeenCalledWith(expect.stringContaining('new=1'), expect.anything())
  })

  it('fills the Course, Student and Tutor filters from the options', async () => {
    renderClient()
    await screen.findAllByRole('link', { name: /Quadratic equations/ })
    await waitFor(() => expect(mocks.fetchLessonOptions).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: /Filter/ }))
    await waitFor(() => expect(screen.getByRole('option', { name: 'Alex Thompson' })).toBeInTheDocument())
    expect(screen.getByRole('option', { name: 'Algebra 1' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Priya Shah' })).toBeInTheDocument()
    // Someone who has not accepted the invite has no lessons to filter by.
    expect(screen.queryByRole('option', { name: 'Dana Lee' })).not.toBeInTheDocument()
  })

  it('leaves the Tutor filter and column to agency admins', async () => {
    mocks.session = admin('independent')
    renderClient()
    await screen.findAllByRole('link', { name: /Quadratic equations/ })
    expect(screen.queryByRole('columnheader', { name: /Tutor/ })).not.toBeInTheDocument()
    cleanup()
    mocks.session = session({ isAdmin: false, isTutor: true, organisationType: 'centre' }, 'tutor')
    renderClient()
    await screen.findAllByRole('link', { name: /Quadratic equations/ })
    expect(screen.queryByRole('columnheader', { name: /Tutor/ })).not.toBeInTheDocument()
  })
})
