import { findPickers, openPickers } from '@/test/open-pickers'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  session: {} as unknown,
  onboarding: { data: undefined as unknown },
  fetchCourseOptionList: vi.fn(),
  createCourse: vi.fn(),
  fetchAllStudents: vi.fn(),
  fetchTutors: vi.fn(),
  fetchCourseChoices: vi.fn(),
  addTutor: vi.fn(),
  success: vi.fn(),
}))

vi.mock('@/lib/dashboard-session', () => ({ useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => true }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: vi.fn() } }))
vi.mock('@/lib/onboarding-api', () => ({ onboardingQueryKeys: { setup: ['setup'] }, useOnboardingState: () => mocks.onboarding }))
vi.mock('@/lib/courses-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/courses-api')>()), fetchCourseOptionList: mocks.fetchCourseOptionList, createCourse: mocks.createCourse }))
vi.mock('@/lib/students-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/students-api')>()), fetchAllStudents: mocks.fetchAllStudents }))
vi.mock('@/lib/team-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/team-api')>()), fetchTutors: mocks.fetchTutors, fetchCourseChoices: mocks.fetchCourseChoices, addTutor: mocks.addTutor }))

import { NewCourseWizardContainer } from './new-course-wizard-container'

const session = (organisationType: string) => ({ data: { capabilities: { isAdmin: true, isTutor: false, organisationType }, account: { name: 'Science Academy' } } })
const student = (id: string, first: string, email: string | null) => ({ id, first_name: first, last_name: 'Lee', email })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.session = session('centre')
  mocks.onboarding = { data: { answers: { subjects: ['Physics'], class_format: 'small_groups' } } }
  mocks.fetchCourseOptionList.mockResolvedValue([{ id: 'c-1', name: 'Algebra 1', subject: 'Mathematics', colour: 'indigo', is_trial: false, tutors: [] }])
  mocks.fetchAllStudents.mockResolvedValue([student('s-1', 'Alex', 'a@example.com'), student('s-2', 'Casey', null)])
  mocks.fetchTutors.mockResolvedValue({ rows: [
    { id: 't-1', kind: 'person', status: 'active', first_name: 'Priya', last_name: 'Shah', email: 'p@example.com' },
    { id: 'i-1', kind: 'invitation', status: 'invited', first_name: 'Waiting', last_name: 'Tutor', email: 'w@example.com' },
    { id: 't-9', kind: 'person', status: 'removed', first_name: 'Gone', last_name: 'Tutor', email: 'g@example.com' },
  ] })
  mocks.fetchCourseChoices.mockResolvedValue([])
  mocks.createCourse.mockResolvedValue({ id: 'new-1', name: 'Algebra 2', enrolled: 1, pending: 0 })
})
afterEach(cleanup)

function renderWizard(open = true) {
  const handlers = { onClose: vi.fn(), onCreated: vi.fn() }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><NewCourseWizardContainer open={open} {...handlers} /></QueryClientProvider>)
  return handlers
}
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

describe('New course wizard wired to the account', () => {
  it('stays closed and asks for nothing until it is opened', () => {
    renderWizard(false)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mocks.fetchAllStudents).not.toHaveBeenCalled()
    expect(mocks.fetchCourseOptionList).not.toHaveBeenCalled()
  })

  it('offers the onboarding subjects first and starts on a colour no course uses', async () => {
    renderWizard()
    const subject = await screen.findByLabelText('Subject')
    expect(within(subject).getAllByRole('option').slice(1, 4).map((option) => option.textContent)).toEqual(['Physics', 'Mathematics', 'English'])
    const checked = screen.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked)
    expect(checked).toHaveLength(1)
    expect(checked[0]).not.toHaveAttribute('aria-label', 'Indigo')
  })

  it('lists the real students and only joined, active tutors, then creates the course with them', async () => {
    const { onCreated } = renderWizard()
    fireEvent.change(await screen.findByLabelText('Course name'), { target: { value: 'Algebra 2' } })
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Mathematics' } })
    next()
    await findPickers()
    expect(await screen.findByRole('checkbox', { name: 'Alex Lee' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Priya Shah' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Waiting Tutor/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: /Gone Tutor/ })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'No email' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alex Lee' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Priya Shah' }))
    next()
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Create course' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'new-1' })))
    expect(mocks.createCourse).toHaveBeenCalledWith(expect.objectContaining({ name: 'Algebra 2', subject: 'Mathematics', student_ids: ['s-1'], tutor_ids: ['t-1'] }))
  })

  it('shows the single-student picker when the owner said one-to-one in onboarding', async () => {
    mocks.onboarding = { data: { answers: { subjects: [], class_format: 'one_to_one' } } }
    renderWizard()
    fireEvent.change(await screen.findByLabelText('Course name'), { target: { value: 'Algebra 2' } })
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'English' } })
    next()
    expect(await screen.findByRole('combobox', { name: 'Student' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Alex Lee' })).not.toBeInTheDocument()
  })

  it('asks an independent tutor for no tutors, and never loads the team', async () => {
    mocks.session = session('independent')
    renderWizard()
    fireEvent.change(await screen.findByLabelText('Course name'), { target: { value: 'Algebra 2' } })
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'English' } })
    next()
    await findPickers()
    await screen.findByRole('checkbox', { name: 'Alex Lee' })
    expect(screen.queryByRole('heading', { name: 'Tutors' })).not.toBeInTheDocument()
    expect(mocks.fetchTutors).not.toHaveBeenCalled()
  })

  it('opens Add tutor over the wizard, and ticks a tutor who can teach at once', async () => {
    mocks.addTutor.mockResolvedValue({ id: 't-5', kind: 'person', invited: false })
    renderWizard()
    fireEvent.change(await screen.findByLabelText('Course name'), { target: { value: 'Algebra 2' } })
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'English' } })
    next()
    fireEvent.click(await screen.findByRole('button', { name: 'Add a tutor' }))
    const add = await screen.findByRole('dialog', { name: 'Add tutor' })
    mocks.fetchTutors.mockResolvedValue({ rows: [
      { id: 't-1', kind: 'person', status: 'active', first_name: 'Priya', last_name: 'Shah', email: 'p@example.com' },
      { id: 't-5', kind: 'person', status: 'active', first_name: 'New', last_name: 'Tutor', email: 'n@example.com' },
    ] })
    fireEvent.change(within(add).getByLabelText('Last name'), { target: { value: 'Tutor' } })
    fireEvent.change(within(add).getByLabelText('Email'), { target: { value: 'n@example.com' } })
    fireEvent.click(within(add).getByRole('button', { name: 'Add tutor' }))
    await waitFor(() => expect(mocks.addTutor).toHaveBeenCalled())
    await findPickers()
    await waitFor(() => expect(screen.getAllByRole('checkbox', { name: 'New Tutor' })[0]).toBeChecked())
    expect(screen.getByRole('dialog', { name: 'People' })).toBeInTheDocument()
  })
})
