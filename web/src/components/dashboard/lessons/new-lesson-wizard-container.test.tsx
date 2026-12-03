import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ session: {} as unknown, fetchLessonOptions: vi.fn(), scheduleLessons: vi.fn(), checkLessonClashes: vi.fn() }))

vi.mock('@/lib/dashboard-session', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/dashboard-session')>()), useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/lessons-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lessons-api')>()),
  fetchLessonOptions: mocks.fetchLessonOptions,
  scheduleLessons: mocks.scheduleLessons,
  checkLessonClashes: mocks.checkLessonClashes,
}))

import { fixtureCourse } from './lesson-fixtures'
import { NewLessonWizardContainer } from './new-lesson-wizard-container'

const session = (capabilities: Record<string, unknown>, active: 'admin' | 'tutor' = 'admin') => ({ isSuccess: true, isPending: false, data: { user: { id: 't-1' }, capabilities, view: { active } } })
const options = (plan: unknown = null) => ({ courses: [fixtureCourse()], defaults: { timezone: 'Africa/Lagos', duration_minutes: 60, tutor_id: 't-1', independent: false }, plan })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.session = session({ isAdmin: true, isTutor: false, organisationType: 'centre' })
  mocks.fetchLessonOptions.mockImplementation(async (courseId = '') => options(courseId ? { course_id: courseId, status: 'active', topics: [], next: [{ topic_id: 'p-1', title: 'Factorising', student_ids: ['s-1'] }] } : null))
  mocks.checkLessonClashes.mockResolvedValue({ occurrences: 1, clashes: [] })
})
afterEach(cleanup)

function renderContainer(props: Partial<React.ComponentProps<typeof NewLessonWizardContainer>> = {}) {
  const handlers = { onClose: vi.fn(), onCreated: vi.fn() }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><NewLessonWizardContainer open {...handlers} {...props} /></QueryClientProvider>)
  return handlers
}

describe('New lesson wizard container', () => {
  it('reads nothing while closed, and the courses when opened', async () => {
    renderContainer({ open: false })
    expect(mocks.fetchLessonOptions).not.toHaveBeenCalled()
    cleanup()
    renderContainer()
    expect(await screen.findByLabelText('Course')).toBeInTheDocument()
    expect(mocks.fetchLessonOptions).toHaveBeenCalledWith()
  })

  it('asks an agency admin for a tutor, and nobody else', async () => {
    renderContainer()
    fireEvent.change(await screen.findByLabelText('Course'), { target: { value: 'c-1' } })
    expect(screen.getByLabelText('Tutor')).toBeInTheDocument()
    cleanup()
    mocks.session = session({ isAdmin: true, isTutor: true, organisationType: 'independent' })
    renderContainer()
    fireEvent.change(await screen.findByLabelText('Course'), { target: { value: 'c-1' } })
    expect(screen.queryByLabelText('Tutor')).not.toBeInTheDocument()
    cleanup()
    mocks.session = session({ isAdmin: false, isTutor: true, organisationType: 'centre' }, 'tutor')
    renderContainer()
    fireEvent.change(await screen.findByLabelText('Course'), { target: { value: 'c-1' } })
    expect(screen.queryByLabelText('Tutor')).not.toBeInTheDocument()
  })

  it('reads the plan of the chosen course for the topic chips', async () => {
    renderContainer()
    fireEvent.change(await screen.findByLabelText('Course'), { target: { value: 'c-1' } })
    await waitFor(() => expect(mocks.fetchLessonOptions).toHaveBeenCalledWith('c-1'))
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(await screen.findByRole('button', { name: 'Factorising' })).toBeInTheDocument()
  })

  it('locks the course when opened from a course page, and says Create a course to an admin with none', async () => {
    renderContainer({ lockedCourseId: 'c-1' })
    expect(await screen.findByText('Algebra 1')).toBeInTheDocument()
    expect(screen.queryByLabelText('Course')).not.toBeInTheDocument()
    cleanup()
    mocks.fetchLessonOptions.mockResolvedValue({ ...options(), courses: [] })
    renderContainer()
    expect(await screen.findByRole('link', { name: 'Create a course' })).toBeInTheDocument()
  })
})
