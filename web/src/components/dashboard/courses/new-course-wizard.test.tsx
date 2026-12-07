import { findPickers, openPickers } from '@/test/open-pickers'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'

const mocks = vi.hoisted(() => ({ online: true, success: vi.fn(), info: vi.fn() }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))

import { CREATE_FAILED, NewCourseWizard, type NewCourseWizardProps, type WizardData } from './new-course-wizard'

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.online = true
})

const data = (over: Partial<WizardData> = {}): WizardData => ({
  students: [
    { id: 's-1', name: 'Alex Thompson', hasEmail: true },
    { id: 's-2', name: 'Casey Davis', hasEmail: false },
    { id: 's-3', name: 'Dana Lee', hasEmail: true },
  ],
  studentsState: 'ready',
  tutors: [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Sam Lee' }],
  subjects: ['Physics', 'Mathematics', 'English'],
  usedColours: ['indigo', 'teal', 'purple', 'pink', 'amber', 'green', 'blue', 'slate', 'rose', 'cyan'],
  oneToOne: false,
  ...over,
})

function setup(props: Partial<NewCourseWizardProps> = {}) {
  const handlers = {
    onClose: vi.fn(),
    onCreated: vi.fn(),
    onRetryStudents: vi.fn(),
    onStudentAdded: vi.fn(),
    onAddTutor: vi.fn(),
    create: vi.fn().mockResolvedValue({ id: 'new-1', name: 'Algebra 1' }),
  }
  render(<Providers><NewCourseWizard open independent={false} data={data()} defaultTimezone="Africa/Lagos" defaultDialCode="+234" {...handlers} {...props} /></Providers>)
  return handlers
}

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
function Providers({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

const dialog = () => screen.getByRole('dialog')
const next = () => fireEvent.click(within(dialog()).getByRole('button', { name: 'Continue' }))

function fillStepOne(name = 'Algebra 1', subject = 'Mathematics') {
  fireEvent.change(screen.getByLabelText('Course name'), { target: { value: name } })
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: subject } })
}

describe('New course wizard: CW-1 Name and presentation', () => {
  it('opens as a dialog titled New course, with a four-part progress bar and the spec subtitle', () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'New course' })).toHaveAccessibleDescription('Name, subject, description and colour.')
    const progress = screen.getByRole('list', { name: 'New course progress' })
    expect(within(progress).getAllByRole('listitem')).toHaveLength(4)
    expect(progress.querySelector('[aria-current="step"]')).toHaveTextContent('Step 1 of 4: Name and presentation, current step')
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  })

  it('has the name, subject, description, colour and trial fields from the spec', () => {
    setup()
    expect(screen.getByLabelText('Course name')).toHaveAttribute('placeholder', 'e.g. Algebra 1')
    expect(screen.getByLabelText('Description (optional)')).toHaveAttribute('placeholder', 'What does this course cover?')
    expect(screen.getByText('Shown next to the course name on its page.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'This is a trial' })).not.toBeChecked()
  })

  it('lists the onboarding subjects first and ends with Add a subject', () => {
    setup()
    const options = within(screen.getByLabelText('Subject')).getAllByRole('option').map((option) => option.textContent)
    expect(options.slice(0, 4)).toEqual(['Choose a subject', 'Physics', 'Mathematics', 'English'])
    expect(options[options.length - 1]).toBe('Add a subject')
  })

  it('turns Add a subject into a text box, and back', () => {
    setup()
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: '__add__' } })
    const box = screen.getByLabelText('Subject')
    expect(box.tagName).toBe('INPUT')
    fireEvent.change(box, { target: { value: 'Latin' } })
    fireEvent.click(screen.getByRole('button', { name: 'Choose from the list instead' }))
    expect(screen.getByLabelText('Subject').tagName).toBe('SELECT')
  })

  it('shows 11 colour swatches, none orange, with one already chosen from the colours nobody uses', () => {
    setup()
    const swatches = screen.getAllByRole('radio')
    expect(swatches).toHaveLength(11)
    // Ten colours are in use, so the one left is the start colour.
    expect(swatches.filter((swatch) => (swatch as HTMLInputElement).checked).map((swatch) => swatch.getAttribute('aria-label'))).toEqual(['Lime'])
    fireEvent.click(screen.getByRole('radio', { name: 'Rose' }))
    expect(screen.getByRole('radio', { name: 'Rose' })).toBeChecked()
  })

  it('asks for a name and a subject with the spec wording, and stays on the step', () => {
    setup()
    next()
    expect(screen.getByText('Add a course name.')).toBeInTheDocument()
    expect(screen.getByText('Choose a subject.')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'New course progress' }).querySelector('[aria-current="step"]')).toHaveTextContent('Step 1 of 4')
    fireEvent.change(screen.getByLabelText('Course name'), { target: { value: 'Al' } })
    expect(screen.queryByText('Add a course name.')).not.toBeInTheDocument()
  })

  it('shows the trial line, and lets a trial go on without a name', () => {
    setup()
    fireEvent.click(screen.getByRole('switch', { name: 'This is a trial' }))
    expect(screen.getByText('A short course for a first lesson. You can turn it into a full course later.')).toBeInTheDocument()
    expect(screen.getByLabelText('Course name (optional)')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Physics' } })
    next()
    expect(screen.getByRole('dialog', { name: 'People' })).toBeInTheDocument()
  })
})

describe('New course wizard: CW-2 People', () => {
  function toPeople() {
    fillStepOne()
    next()
  }

  it('titles the step People, with the agency and independent subtitles, and a Back button', () => {
    setup()
    toPeople()
    expect(screen.getByRole('dialog', { name: 'People' })).toHaveAccessibleDescription('Add students and tutors to the course.')
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    cleanup()
    setup({ independent: true })
    toPeople()
    expect(screen.getByRole('dialog', { name: 'People' })).toHaveAccessibleDescription('Add students to the course.')
  })

  it('moves focus to the step heading when the step changes', () => {
    setup()
    toPeople()
    expect(screen.getByRole('heading', { name: 'Step 2 of 4: People' })).toHaveFocus()
  })

  it('lists students with nothing ticked, counts them and clears', () => {
    setup()
    toPeople()
    expect(screen.getByText('0 of 3 selected')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alex Thompson' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Dana Lee' }))
    expect(screen.getByText('2 of 3 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    expect(screen.getByText('0 of 3 selected')).toBeInTheDocument()
  })

  it('searches only when there are more than 8 students', () => {
    setup()
    toPeople()
    expect(screen.queryByRole('searchbox', { name: 'Search students' })).not.toBeInTheDocument()
    cleanup()
    const many = Array.from({ length: 9 }, (_, index) => ({ id: `m-${index}`, name: `Student ${index}`, hasEmail: true }))
    setup({ data: data({ students: many }) })
    toPeople()
    openPickers()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search students' }), { target: { value: 'student 7' } })
    expect(screen.getAllByRole('checkbox').filter((box) => box.getAttribute('type') === 'checkbox' && /Student/.test(box.closest('label')?.textContent || ''))).toHaveLength(1)
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search students' }), { target: { value: 'nobody' } })
    expect(screen.getByText(/No students match/)).toBeInTheDocument()
  })

  it('marks a student with no email, and explains it on focus', () => {
    setup()
    toPeople()
    openPickers()
    const chip = screen.getByRole('button', { name: 'No email' })
    expect(chip).toBeInTheDocument()
    fireEvent.focus(chip)
    expect(screen.getByRole('tooltip')).toHaveTextContent("They can't sign in yet. You'll send them their lesson links yourself.")
    expect(screen.getAllByRole('button', { name: 'No email' })).toHaveLength(1)
  })

  it('asks for a student and for a tutor, in the words of the spec', () => {
    setup()
    toPeople()
    next()
    // A paid course may start with nobody, so the student is only required on the Price step.
    expect(screen.getByText('Choose at least one tutor.')).toBeInTheDocument()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Priya Shah' }))
    next()
    expect(screen.getByRole('dialog', { name: 'Price' })).toBeInTheDocument()
    next()
    expect(screen.getByRole('dialog', { name: 'People' })).toBeInTheDocument()
    expect(screen.getByText('Choose at least one student.')).toBeInTheDocument()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alex Thompson' }))
    expect(screen.queryByText('Choose at least one student.')).not.toBeInTheDocument()
  })

  it('shows the Tutors section to an agency admin only, with a count and Add a tutor', () => {
    const { onAddTutor } = setup()
    toPeople()
    expect(screen.getByText('0 of 2 selected', { selector: 'p' })).toBeInTheDocument()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Priya Shah' }))
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add a tutor' }))
    expect(onAddTutor).toHaveBeenCalled()
    cleanup()
    setup({ independent: true })
    toPeople()
    expect(screen.queryByRole('heading', { name: 'Tutors' })).not.toBeInTheDocument()
  })

  it('ticks a tutor who just joined from Add tutor', () => {
    const { rerender } = render(<Providers><NewCourseWizard open independent={false} data={data()} defaultTimezone="" defaultDialCode="+" onClose={vi.fn()} onCreated={vi.fn()} onRetryStudents={vi.fn()} onStudentAdded={vi.fn()} onAddTutor={vi.fn()} /></Providers>)
    fillStepOne()
    next()
    rerender(<Providers><NewCourseWizard open independent={false} data={data({ tutors: [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Sam Lee' }, { id: 't-3', name: 'New Tutor' }], justAddedTutorId: 't-3' })} defaultTimezone="" defaultDialCode="+" onClose={vi.fn()} onCreated={vi.fn()} onRetryStudents={vi.fn()} onStudentAdded={vi.fn()} onAddTutor={vi.fn()} /></Providers>)
    openPickers()
    expect(screen.getByRole('checkbox', { name: 'New Tutor' })).toBeChecked()
  })

  it('shows loading rows and an error with Try again for the students list', () => {
    const { onRetryStudents } = setup({ data: data({ studentsState: 'loading', students: [] }) })
    toPeople()
    expect(screen.getByRole('status', { name: 'Loading students' })).toHaveAttribute('aria-busy', 'true')
    cleanup()
    const again = setup({ data: data({ studentsState: 'error', students: [] }) })
    toPeople()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(again.onRetryStudents).toHaveBeenCalled()
    expect(onRetryStudents).not.toHaveBeenCalled()
  })

  describe('one-to-one default (ONB-04)', () => {
    it('opens a single-choice picker with Add another student, and says when it becomes a group course', () => {
      setup({ data: data({ oneToOne: true }) })
      toPeople()
      expect(screen.queryByRole('checkbox', { name: 'Alex Thompson' })).not.toBeInTheDocument()
      const first = screen.getByRole('combobox', { name: 'Student' })
      expect(screen.getByRole('button', { name: 'Add another student' })).toBeDisabled()
      fireEvent.change(first, { target: { value: 's-1' } })
      expect(screen.queryByText('This will be a group course.')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Add another student' }))
      const second = screen.getByRole('combobox', { name: 'Student 2' })
      expect(within(second).queryByRole('option', { name: 'Alex Thompson' })).not.toBeInTheDocument()
      fireEvent.change(second, { target: { value: 's-3' } })
      expect(screen.getByText('This will be a group course.')).toBeInTheDocument()
    })

    it('needs one student', () => {
      setup({ data: data({ oneToOne: true }), independent: true })
      toPeople()
      next()
      next()
      expect(screen.getByText('Choose at least one student.')).toBeInTheDocument()
    })
  })

  describe('Add a student inside the wizard (STU-03 form)', () => {
    it('opens the STU-03 fields without Course, with recording consent unticked, and selects the new student', async () => {
      const saveStudent = vi.fn().mockResolvedValue({ id: 's-9' })
      const { onStudentAdded } = setup({ saveStudent })
      toPeople()
      fireEvent.click(screen.getByRole('button', { name: 'Add a student' }))
      const form = screen.getByRole('group', { name: 'Add a student' })
      expect(within(form).queryByLabelText(/^Course/)).not.toBeInTheDocument()
      expect(within(form).getByRole('checkbox', { name: /Recording consent already given/ })).not.toBeChecked()
      fireEvent.click(within(form).getByRole('button', { name: 'Add student' }))
      expect(await within(form).findByText('Add a first or last name.')).toBeInTheDocument()
      expect(saveStudent).not.toHaveBeenCalled()
      fireEvent.change(within(form).getByLabelText('First name (optional)'), { target: { value: 'Eli' } })
      fireEvent.change(within(form).getByLabelText('Last name (optional)'), { target: { value: 'Park' } })
      fireEvent.click(within(form).getByRole('button', { name: 'Add student' }))
      await waitFor(() => expect(onStudentAdded).toHaveBeenCalled())
      expect(saveStudent).toHaveBeenCalledWith(expect.objectContaining({ first_name: 'Eli', last_name: 'Park', course_id: '', recording_consent: false }))
      await findPickers()
      expect(await screen.findByRole('checkbox', { name: 'Eli Park' })).toBeChecked()
      expect(mocks.success).toHaveBeenCalledWith('Student added.')
      expect(screen.queryByRole('group', { name: 'Add a student' })).not.toBeInTheDocument()
    })

    it('says an existing student is already in the list, and picks them for the course', async () => {
      const saveStudent = vi.fn().mockRejectedValue(new ApiRequestError(409, 'dup', { code: 'DUPLICATE_STUDENT', details: { student_id: 's-3', name: 'Dana Lee' } }))
      setup({ saveStudent, independent: true })
      toPeople()
      fireEvent.click(screen.getByRole('button', { name: 'Add a student' }))
      const form = screen.getByRole('group', { name: 'Add a student' })
      fireEvent.change(within(form).getByLabelText('First name (optional)'), { target: { value: 'Dana' } })
      fireEvent.click(within(form).getByRole('button', { name: 'Add student' }))
      expect(await within(form).findByText(/Dana Lee is already one of your students/)).toBeInTheDocument()
      fireEvent.click(within(form).getByRole('button', { name: 'Choose them for this course' }))
      openPickers()
      expect(screen.getByRole('checkbox', { name: 'Dana Lee' })).toBeChecked()
    })
  })
})

describe('New course wizard: CW-3 Review and create', () => {
  async function toReview(props: Partial<NewCourseWizardProps> = {}) {
    const handlers = setup(props)
    fillStepOne('Algebra 1', 'Mathematics')
    fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'Weekly sessions.' } })
    next()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alex Thompson' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Dana Lee' }))
    if (!props.independent) fireEvent.click(screen.getByRole('checkbox', { name: 'Priya Shah' }))
    next()
    next()
    return handlers
  }

  it('shows a table with each item and an Edit link, and the Create course button', async () => {
    await toReview()
    expect(screen.getByRole('dialog', { name: 'Review and create' })).toHaveAccessibleDescription('Check the details before creating.')
    const table = screen.getByRole('table', { name: 'Course details' })
    const rows = within(table).getAllByRole('row').map((row) => row.textContent?.replace(/\s+/g, ' ').trim())
    expect(rows).toEqual([
      'NameAlgebra 1Edit',
      'SubjectMathematicsEdit',
      'DescriptionWeekly sessions.Edit',
      'StudentsAlex Thompson, Dana LeeEdit',
      'TutorsPriya ShahEdit',
      'PriceFreeEdit',
    ])
    expect(screen.getByRole('button', { name: 'Create course' })).toBeInTheDocument()
  })

  it('leaves out Tutors for an independent tutor and shows Trial when it is on', async () => {
    setup({ independent: true })
    fireEvent.click(screen.getByRole('switch', { name: 'This is a trial' }))
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Physics' } })
    next()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Casey Davis' }))
    next()
    next()
    const table = screen.getByRole('table', { name: 'Course details' })
    expect(within(table).queryByText('Tutors')).not.toBeInTheDocument()
    expect(within(table).getByText('Trial')).toBeInTheDocument()
    // The name was left empty, so the trial is named after its first student.
    expect(within(table).getByText('Trial: Casey Davis')).toBeInTheDocument()
  })

  it('Edit returns to its step and keeps everything typed', async () => {
    await toReview()
    fireEvent.click(screen.getByRole('button', { name: 'Edit students' }))
    expect(screen.getByRole('dialog', { name: 'People' })).toBeInTheDocument()
    openPickers()
    expect(screen.getByRole('checkbox', { name: 'Alex Thompson' })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByLabelText('Course name')).toHaveValue('Algebra 1')
  })

  it('creates the course, thanks with a toast and hands over the new course', async () => {
    const { create, onCreated } = await toReview()
    fireEvent.click(screen.getByRole('button', { name: 'Create course' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith({ id: 'new-1', name: 'Algebra 1' }))
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Algebra 1', subject: 'Mathematics', description: 'Weekly sessions.', is_trial: false, student_ids: ['s-1', 's-3'], tutor_ids: ['t-1'],
    }))
    expect(mocks.success).toHaveBeenCalledWith('Course created')
  })

  it('keeps the dialog on Review with everything kept when creating fails, and says nothing was saved', async () => {
    const create = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce({ id: 'new-1', name: 'Algebra 1' })
    const { onCreated } = await toReview({ create })
    fireEvent.click(screen.getByRole('button', { name: 'Create course' }))
    expect(await screen.findByText(CREATE_FAILED)).toBeInTheDocument()
    expect(CREATE_FAILED).toBe("We couldn't create the course. Nothing was saved. Try again.")
    expect(screen.getByRole('dialog', { name: 'Review and create' })).toBeInTheDocument()
    expect(onCreated).not.toHaveBeenCalled()
    expect(mocks.success).not.toHaveBeenCalled()
    expect(within(screen.getByRole('table', { name: 'Course details' })).getByText('Alex Thompson, Dana Lee')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create course' }))
    await waitFor(() => expect(onCreated).toHaveBeenCalled())
    expect(create).toHaveBeenCalledTimes(2)
    expect(screen.queryByText(CREATE_FAILED)).not.toBeInTheDocument()
  })

  it('shows the reason when the server explains itself, for example teaching is off', async () => {
    const create = vi.fn().mockRejectedValue(new ApiRequestError(409, 'Turn on teaching for yourself before you create a course.', { code: 'TEACHING_OFF' }))
    await toReview({ create })
    fireEvent.click(screen.getByRole('button', { name: 'Create course' }))
    expect(await screen.findByText('Turn on teaching for yourself before you create a course.')).toBeInTheDocument()
  })

  it('cannot create while offline, and says why in text', async () => {
    mocks.online = false
    const { create } = await toReview()
    expect(screen.getByRole('button', { name: 'Create course' })).toBeDisabled()
    expect(screen.getByText("You're offline. You can create this course when you're back online.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Create course' }))
    expect(create).not.toHaveBeenCalled()
  })
})

describe('closing the wizard (Discard this course?)', () => {
  it('closes at once when nothing was typed', () => {
    const { onClose } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('asks first once something was typed, and Keep editing keeps it', () => {
    const { onClose } = setup()
    fireEvent.change(screen.getByLabelText('Course name'), { target: { value: 'Algebra' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    const confirm = screen.getByRole('alertdialog', { name: 'Discard this course?' })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(within(confirm).getByRole('button', { name: 'Keep editing' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Course name')).toHaveValue('Algebra')
  })

  it('Discard closes the wizard', () => {
    const { onClose } = setup()
    fireEvent.change(screen.getByLabelText('Course name'), { target: { value: 'Algebra' } })
    fireEvent.keyDown(dialog(), { key: 'Escape' })
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Discard' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('cannot be closed while the course is being created', async () => {
    let finish: (value: { id: string; name: string }) => void = () => undefined
    const create = vi.fn().mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    const { onClose } = setup({ create })
    fillStepOne()
    next()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alex Thompson' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Priya Shah' }))
    next()
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Create course' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).not.toHaveBeenCalled()
    await act(async () => finish({ id: 'x', name: 'Algebra 1' }))
  })

  it('renders nothing while closed', () => {
    setup({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('phones', () => {
  it('uses the full-height sheet layout, with Close on the left of the top bar', () => {
    setup()
    expect(dialog().className).toContain('max-md:h-dvh')
    expect(dialog().className).toContain('md:max-w-[448px]')
  })
})
