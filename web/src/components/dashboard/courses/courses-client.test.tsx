import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  push: vi.fn(),
  session: {} as unknown,
  fetchCourses: vi.fn(),
  fetchAllStudents: vi.fn(),
  fetchTutors: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/courses',
  useRouter: () => ({ replace: mocks.replace, push: mocks.push }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/courses-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/courses-api')>()), fetchCourses: mocks.fetchCourses }))
vi.mock('@/lib/students-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/students-api')>()), fetchAllStudents: mocks.fetchAllStudents }))
vi.mock('@/lib/team-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/team-api')>()), fetchTutors: mocks.fetchTutors }))
vi.mock('./new-course-wizard-container', () => ({
  NewCourseWizardContainer: ({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (course: { id: string; name: string }) => void }) => (
    open ? <div role="dialog" aria-label="New course"><button onClick={onClose}>Close wizard</button><button onClick={() => onCreated({ id: 'new-1', name: 'Algebra 1' })}>Finish wizard</button></div> : null
  ),
}))

import { CoursesClient } from './courses-client'

const session = (capabilities: Record<string, unknown>, active: 'admin' | 'tutor' = 'admin') => ({ isPending: false, isSuccess: true, data: { capabilities, view: { active } } })
const admin = (organisationType = 'centre') => session({ isAdmin: true, isTutor: false, organisationType })
const row = { id: 'c-1', name: 'Algebra 1', subject: 'Mathematics', level: null, colour: 'rose', description: null, is_trial: false, is_sample: false, status: 'active', archived_at: null, created_at: '2026-11-01T00:00:00Z', tutors: [], students: [], student_count: 0, plan: null, next_lesson: null }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  mocks.session = admin()
  mocks.fetchCourses.mockResolvedValue({ rows: [row], total: 1, page: 1, pageCount: 1, hasCourses: true, subjects: ['Mathematics'], sampleCourseId: null })
  mocks.fetchAllStudents.mockResolvedValue([])
  mocks.fetchTutors.mockResolvedValue({ rows: [] })
})
afterEach(cleanup)

function renderClient() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><CoursesClient /></QueryClientProvider>)
}

describe('Courses page', () => {
  it('loads the list with the filters from the URL', async () => {
    mocks.search = 'status=trial&q=alg&subject=Mathematics&sort=course&page=2&student_id=s-1&tutor_id=t-1'
    renderClient()
    expect((await screen.findAllByRole('link', { name: /Algebra 1/ })).length).toBeGreaterThan(0)
    expect(mocks.fetchCourses).toHaveBeenCalledWith({ q: 'alg', student_id: 's-1', tutor_id: 't-1', subject: 'Mathematics', status: 'trial', sort: 'course', page: 2 })
  })

  it('ignores an unknown status or sort in the URL', async () => {
    mocks.search = 'status=sideways&sort=random&page=-3'
    renderClient()
    await screen.findAllByRole('link', { name: /Algebra 1/ })
    expect(mocks.fetchCourses).toHaveBeenCalledWith(expect.objectContaining({ status: 'all', sort: '', page: 1 }))
  })

  it('shows a skeleton at once while the session loads', () => {
    mocks.session = { isPending: true, isSuccess: false, data: undefined }
    renderClient()
    expect(screen.getByRole('status', { name: 'Loading courses' })).toBeInTheDocument()
    expect(mocks.fetchCourses).not.toHaveBeenCalled()
  })

  it('shows the skeleton rows while the list loads and the error when it cannot', async () => {
    mocks.fetchCourses.mockReturnValue(new Promise(() => undefined))
    renderClient()
    expect(await screen.findByRole('status', { name: 'Loading courses' })).toBeInTheDocument()
    cleanup()
    mocks.fetchCourses.mockRejectedValue(new Error('boom'))
    renderClient()
    await waitFor(() => expect(screen.getByText("We couldn't load your courses.")).toBeInTheDocument())
  })

  it('lets an admin see New course and the Tutor column', async () => {
    renderClient()
    expect((await screen.findAllByRole('button', { name: /New course/ })).length).toBeGreaterThan(0)
    expect(screen.getByRole('columnheader', { name: 'Tutor' })).toBeInTheDocument()
  })

  it('shows an independent owner New course but no Tutor column', async () => {
    mocks.session = admin('independent')
    renderClient()
    expect((await screen.findAllByRole('button', { name: /New course/ })).length).toBeGreaterThan(0)
    expect(screen.queryByRole('columnheader', { name: 'Tutor' })).not.toBeInTheDocument()
  })

  it('shows an agency tutor the list with no New course, scoped by the server', async () => {
    mocks.session = session({ isAdmin: false, isTutor: true, organisationType: 'centre' }, 'tutor')
    renderClient()
    await screen.findAllByRole('link', { name: /Algebra 1/ })
    expect(screen.queryByRole('button', { name: /New course/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Tutor' })).not.toBeInTheDocument()
  })

  it('treats an admin in the tutor view as a tutor: no New course', async () => {
    mocks.session = session({ isAdmin: true, isTutor: true, organisationType: 'centre' }, 'tutor')
    renderClient()
    await screen.findAllByRole('link', { name: /Algebra 1/ })
    expect(screen.queryByRole('button', { name: /New course/ })).not.toBeInTheDocument()
  })

  it('opens the wizard for ?new=1, and New course puts ?new=1 in the URL', async () => {
    mocks.search = 'new=1'
    renderClient()
    expect(await screen.findByRole('dialog', { name: 'New course' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Close wizard' }))
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/courses', { scroll: false })
    cleanup()
    mocks.search = ''
    renderClient()
    fireEvent.click((await screen.findAllByRole('button', { name: /New course/ }))[0])
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/courses?new=1', { scroll: false })
  })

  it('goes to the new course page when the wizard finishes', async () => {
    mocks.search = 'new=1'
    renderClient()
    fireEvent.click(await screen.findByRole('button', { name: 'Finish wizard' }))
    expect(mocks.push).toHaveBeenCalledWith('/dashboard/courses/new-1')
  })

  it('never opens the wizard for an agency tutor, and drops ?new=1', async () => {
    mocks.search = 'new=1'
    mocks.session = session({ isAdmin: false, isTutor: true, organisationType: 'centre' }, 'tutor')
    renderClient()
    await screen.findAllByRole('link', { name: /Algebra 1/ })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/dashboard/courses', { scroll: false }))
  })

  it('loads the filter lists only once there is a course to filter', async () => {
    renderClient()
    await waitFor(() => expect(mocks.fetchAllStudents).toHaveBeenCalled())
    expect(mocks.fetchTutors).toHaveBeenCalledWith({ status: 'active', q: '' })
    cleanup()
    vi.clearAllMocks()
    mocks.fetchCourses.mockResolvedValue({ rows: [], total: 0, page: 1, pageCount: 1, hasCourses: false, subjects: [], sampleCourseId: null })
    renderClient()
    await screen.findByText('No courses yet')
    expect(mocks.fetchAllStudents).not.toHaveBeenCalled()
    expect(mocks.fetchTutors).not.toHaveBeenCalled()
  })

  it('updates the URL when a filter changes, keeping the other filters', async () => {
    mocks.search = 'subject=Mathematics'
    renderClient()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove filter: Subject: Mathematics' }))
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/courses', { scroll: false })
  })
})
