import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  search: '',
  replace: vi.fn(),
  session: { isPending: false, isSuccess: true, data: { capabilities: { isAdmin: true, isTutor: false, organisationType: 'independent' } } } as any,
  fetchStudents: vi.fn(),
  fetchCourseOptions: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/students',
  useRouter: () => ({ replace: mocks.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/students-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/students-api')>()),
  fetchStudents: mocks.fetchStudents,
  fetchCourseOptions: mocks.fetchCourseOptions,
}))

import { StudentsClient } from './students-client'

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  mocks.session = { isPending: false, isSuccess: true, data: { capabilities: { isAdmin: true, isTutor: false, organisationType: 'independent' } } }
  mocks.fetchCourseOptions.mockResolvedValue([])
  mocks.fetchStudents.mockResolvedValue({
    rows: [{ id: 's-1', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com', status: 'joined', invited_at: null, courses: [], next_lesson_at: null, recording_consent: false }],
    total: 1, page: 1, pageCount: 1, hasStudents: true,
  })
})

function renderClient() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StudentsClient /></QueryClientProvider>)
}

describe('Students page', () => {
  it('loads the list with the filters from the URL', async () => {
    mocks.search = 'status=invited&q=kel&page=2'
    renderClient()
    expect((await screen.findAllByRole('link', { name: /Casey Davis/ })).length).toBeGreaterThan(0)
    expect(mocks.fetchStudents).toHaveBeenCalledWith({ status: 'invited', q: 'kel', course_id: '', tutor_id: '', page: 2 })
  })

  it('lets an admin add students', async () => {
    renderClient()
    expect(await screen.findAllByRole('button', { name: /Add student/ })).not.toHaveLength(0)
  })

  it('shows an agency tutor the list with no buttons, scoped by the server', async () => {
    mocks.session = { isPending: false, isSuccess: true, data: { capabilities: { isAdmin: false, isTutor: true, organisationType: 'centre' } } }
    renderClient()
    expect(await screen.findByText('The students on your courses.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Add student/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Import a list' })).not.toBeInTheDocument()
  })

  it('opens Add student on Import a list for ?add=import and clears the parameter', async () => {
    mocks.search = 'add=import'
    renderClient()
    expect(await screen.findByRole('button', { name: 'Download the template' })).toBeInTheDocument()
    expect(mocks.replace).toHaveBeenCalledWith('/dashboard/students', { scroll: false })
  })

  it('does not open the dialog for an agency tutor, even with ?add=one', async () => {
    mocks.search = 'add=one'
    mocks.session = { isPending: false, isSuccess: true, data: { capabilities: { isAdmin: false, isTutor: true, organisationType: 'centre' } } }
    renderClient()
    await screen.findByText('The students on your courses.')
    expect(screen.queryByRole('heading', { name: 'Add student' })).not.toBeInTheDocument()
  })

  it('shows the error state when the list cannot load', async () => {
    mocks.fetchStudents.mockRejectedValue(new Error('boom'))
    renderClient()
    await waitFor(() => expect(screen.getByText("We couldn't load your students.")).toBeInTheDocument())
  })
})
