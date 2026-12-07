import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'

const mocks = vi.hoisted(() => ({ createStudent: vi.fn(), success: vi.fn() }))
vi.mock('@/lib/students-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/students-api')>()),
  createStudent: mocks.createStudent,
}))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: vi.fn() } }))

import { AddStudentDialog } from './add-student-dialog'

// The import step refreshes the students list when it finishes, so it needs a query client, as under the app's root layout.
const queryClient = new QueryClient()
const withQueries = { wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider> }

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.createStudent.mockResolvedValue({ id: 's-9', invited: true })
})

function setup(props: Partial<Parameters<typeof AddStudentDialog>[0]> = {}) {
  const handlers = { onClose: vi.fn(), onAdded: vi.fn(), onTabChange: vi.fn() }
  render(
    <AddStudentDialog
      open
      tab="one"
      courses={[{ id: 'c-1', name: 'Algebra 1' }]}
      defaultTimezone="Africa/Lagos"
      defaultDialCode="+234"
      independent
      {...handlers}
      {...props}
    />,
    withQueries)
  return handlers
}

const field = (name: RegExp | string) => screen.getByLabelText(name)

describe('Add student: One student (STU-03)', () => {
  it('shows the fields with the spec lines, the timezone and country code filled in, and consent unticked', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Add student' })).toBeInTheDocument()
    expect(screen.getAllByText('Add a student and, if you like, put them on a course.').length).toBeGreaterThan(0)
    expect(field('First name (optional)')).toBeInTheDocument()
    expect(field('Last name (optional)')).toBeInTheDocument()
    expect(screen.getByText(/Leave blank for a student with no email of their own/)).toBeInTheDocument()
    expect(screen.getByText(/Kanvise never messages it on its own/)).toBeInTheDocument()
    expect(field('Phone (optional)')).toHaveValue('+234')
    expect(field('Timezone')).toHaveValue('Africa/Lagos')
    expect(screen.getByText('Lesson times are shown to them in this timezone.')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Put on a course now' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Recording consent already given/ })).not.toBeChecked()
    expect(screen.getByText(/Leave it unticked if they haven't yet/)).toBeInTheDocument()
    expect(screen.queryByText(/Who pays/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Client/)).not.toBeInTheDocument()
  })

  it('has Cancel, Add and add another, and Add student', () => {
    setup()
    for (const name of ['Cancel', 'Add and add another', 'Add student']) expect(screen.getAllByRole('button', { name }).length).toBeGreaterThan(0)
  })

  it('shows the invite line once there is a valid email', () => {
    setup()
    fireEvent.change(field('First name (optional)'), { target: { value: 'Casey' } })
    expect(screen.queryByText(/We'll email Casey/)).not.toBeInTheDocument()
    fireEvent.change(field('Email (optional)'), { target: { value: 'casey@example.com' } })
    expect(screen.getByText("We'll email Casey an invite to set a password and sign in. Lesson emails reach them once they accept.")).toBeInTheDocument()
  })

  it('checks the name, email and phone with the spec wording and sends nothing', async () => {
    setup()
    fireEvent.change(field('Email (optional)'), { target: { value: 'nope' } })
    fireEvent.change(field('Phone (optional)'), { target: { value: '0801' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add student' }).at(-1) as HTMLElement)
    expect(await screen.findByText('Add a first or last name.')).toBeInTheDocument()
    expect(screen.getByText("That email doesn't look right.")).toBeInTheDocument()
    expect(screen.getByText("That phone number doesn't look right. Include the country code.")).toBeInTheDocument()
    expect(mocks.createStudent).not.toHaveBeenCalled()
  })

  it('adds the student, toasts "Student added." and closes', async () => {
    const { onAdded, onClose } = setup()
    fireEvent.change(field('First name (optional)'), { target: { value: 'Casey' } })
    fireEvent.change(field('Email (optional)'), { target: { value: 'casey@example.com' } })
    fireEvent.change(field('Course (optional)'), { target: { value: 'c-1' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add student' }).at(-1) as HTMLElement)
    await waitFor(() => expect(onAdded).toHaveBeenCalledWith('s-9'))
    expect(mocks.createStudent).toHaveBeenCalledWith(expect.objectContaining({ first_name: 'Casey', email: 'casey@example.com', course_id: 'c-1', phone: '', timezone: 'Africa/Lagos', recording_consent: false }))
    expect(mocks.success).toHaveBeenCalledWith('Student added.')
    expect(onClose).toHaveBeenCalled()
  })

  it('Add and add another clears the form, keeps the course and leaves the dialog open', async () => {
    const { onAdded, onClose } = setup()
    fireEvent.change(field('First name (optional)'), { target: { value: 'Casey' } })
    fireEvent.change(field('Course (optional)'), { target: { value: 'c-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add and add another' }))
    await waitFor(() => expect(onAdded).toHaveBeenCalled())
    expect(onClose).not.toHaveBeenCalled()
    expect(field('First name (optional)')).toHaveValue('')
    expect(field('Course (optional)')).toHaveValue('c-1')
  })

  it.each([
    ['a new person', { id: 's-10', invited: true, created: true, invitation_failed: false }],
    ['a person the API treats differently inside', { id: 's-11', invited: true, created: true, invitation_failed: false, needs_acceptance: true }],
  ])('always toasts "Student added." for %s and never says whether they use Kanvise', async (_label, result) => {
    mocks.createStudent.mockResolvedValue(result)
    setup()
    fireEvent.change(field('First name (optional)'), { target: { value: 'Casey' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add student' }).at(-1) as HTMLElement)
    await waitFor(() => expect(mocks.success).toHaveBeenCalledTimes(1))
    expect(mocks.success).toHaveBeenCalledWith('Student added.')
    expect(JSON.stringify(mocks.success.mock.calls)).not.toMatch(/already use|another account/i)
  })

  it('names the duplicate for an independent tutor and links to their page', async () => {
    mocks.createStudent.mockRejectedValue(new ApiRequestError(409, 'dup', { code: 'DUPLICATE_STUDENT', details: { student_id: 's-1', name: 'Casey Davis' } }))
    setup()
    fireEvent.change(field('First name (optional)'), { target: { value: 'Casey' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add student' }).at(-1) as HTMLElement)
    expect(await screen.findByText(/Casey Davis is already one of your students\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open their page' })).toHaveAttribute('href', '/dashboard/students/s-1')
  })

  it('names the duplicate for an agency admin', async () => {
    mocks.createStudent.mockRejectedValue(new ApiRequestError(409, 'dup', { code: 'DUPLICATE_STUDENT', details: { student_id: 's-1', name: 'Casey Davis' } }))
    setup({ independent: false })
    fireEvent.change(field('First name (optional)'), { target: { value: 'Casey' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add student' }).at(-1) as HTMLElement)
    expect(await screen.findByText(/Casey Davis is already a student in your agency\./)).toBeInTheDocument()
  })

  it('shows a server error without losing what was typed', async () => {
    mocks.createStudent.mockRejectedValue(new Error('We could not add this student. Try again.'))
    setup()
    fireEvent.change(field('First name (optional)'), { target: { value: 'Casey' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Add student' }).at(-1) as HTMLElement)
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again')
    expect(field('First name (optional)')).toHaveValue('Casey')
  })

  it('clears the timezone with its clear button', () => {
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Clear timezone' }))
    expect(field('Timezone')).toHaveValue('')
  })
})

describe('Add student: tabs', () => {
  it('has One student and Import a list tabs, and opens the import step on the second', () => {
    const { onTabChange } = setup()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['One student', 'Import a list'])
    fireEvent.click(screen.getByRole('tab', { name: 'Import a list' }))
    expect(onTabChange).toHaveBeenCalledWith('import')
    cleanup()
    setup({ tab: 'import' })
    expect(screen.getByRole('button', { name: 'Download the template' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add and add another' })).not.toBeInTheDocument()
  })
})
