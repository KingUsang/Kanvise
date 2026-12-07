import { findPickers, openPickers } from '@/test/open-pickers'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import type { CourseDetail } from '@/lib/courses-api'

const mocks = vi.hoisted(() => ({ online: true, success: vi.fn(), info: vi.fn() }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))
vi.mock('@/lib/toast', () => ({ toast: { success: mocks.success, info: mocks.info } }))

import { AddStudentsDialog, AddTutorsDialog, archiveFailureMessage, CourseConfirmDialog, EditCourseDialog } from './course-dialogs'

afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  mocks.online = true
})

const detail = (over: Partial<CourseDetail> = {}): CourseDetail => ({
  id: 'c-1', name: 'Algebra 1 Small Group', subject: 'Mathematics', level: null, colour: 'cyan', description: 'Weekly sessions.', is_trial: false, is_sample: false,
  status: 'active', archived_at: null, created_at: '2026-11-01T00:00:00Z', students: [], tutors: [], counts: { students: 0, tutors: 0 }, plan_outline: null,
  future_lessons: 0, has_taught_lessons: false,
  permissions: { can_edit: true, can_manage_students: true, can_manage_tutors: true, can_archive: true, can_restore: false, can_delete: true }, ...over,
})

describe('Edit course dialog', () => {
  function setup(course = detail(), save = vi.fn().mockResolvedValue(detail({ name: 'Renamed' }))) {
    const onClose = vi.fn()
    const onSaved = vi.fn()
    render(<EditCourseDialog open course={course} subjects={['Mathematics', 'Physics']} onClose={onClose} onSaved={onSaved} save={save} />)
    return { save, onClose, onSaved }
  }

  it('has the title, subtitle and one Save changes button, with the fields filled in', () => {
    setup()
    expect(screen.getByRole('dialog', { name: 'Edit course' })).toHaveAccessibleDescription('Name, subject, description and colour.')
    expect(screen.getByLabelText('Course name')).toHaveValue('Algebra 1 Small Group')
    expect(screen.getByLabelText('Subject')).toHaveValue('Mathematics')
    expect(screen.getByLabelText('Description (optional)')).toHaveValue('Weekly sessions.')
    expect(screen.getByRole('radio', { name: 'Cyan' })).toBeChecked()
    expect(screen.getByText('Shown next to the course name on its page.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: 'This is a trial' })).not.toBeInTheDocument()
  })

  it('saves the changes and closes with a toast', async () => {
    const { save, onClose, onSaved } = setup()
    fireEvent.change(screen.getByLabelText('Course name'), { target: { value: 'Renamed' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Lime' }))
    fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: '  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith('c-1', { name: 'Renamed', subject: 'Mathematics', description: null, colour: 'lime' })
    expect(mocks.success).toHaveBeenCalledWith('Changes saved.')
    expect(onClose).toHaveBeenCalled()
  })

  it('checks the name and subject before saving', () => {
    const { save } = setup()
    fireEvent.change(screen.getByLabelText('Course name'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByText('Add a course name.')).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })

  it('keeps the dialog open and says why when saving fails', async () => {
    const { onClose } = setup(detail(), vi.fn().mockRejectedValue(new ApiRequestError(409, 'Restore this course before you change it.', { code: 'COURSE_ARCHIVED' })))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Restore this course before you change it.')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('lets a trial be turned into a full course, and sends nothing about trials otherwise', async () => {
    const trial = detail({ is_trial: true })
    const { save } = setup(trial)
    const trialSwitch = screen.getByRole('switch', { name: 'This is a trial' })
    expect(trialSwitch).toBeChecked()
    fireEvent.click(trialSwitch)
    expect(screen.getByText('This becomes a full course when you save.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(save).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith('c-1', expect.objectContaining({ is_trial: false }))
    cleanup()
    const again = setup(trial)
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(again.save).toHaveBeenCalled())
    expect(again.save.mock.calls[0][1]).not.toHaveProperty('is_trial')
  })

  it('cannot save while offline, and says why', () => {
    mocks.online = false
    const { save } = setup()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    expect(screen.getByText("You're offline. You can save these changes when you're back online.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(save).not.toHaveBeenCalled()
  })
})

describe('confirmations', () => {
  const render1 = (confirmation: Parameters<typeof CourseConfirmDialog>[0]['confirmation'], extra: { failure?: string | null } = {}) => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(<CourseConfirmDialog confirmation={confirmation} course={{ name: 'Algebra 1 Small Group' }} pending={false} onConfirm={onConfirm} onCancel={onCancel} {...extra} />)
    return { onConfirm, onCancel }
  }

  it('asks Delete course? with the Bobbin wording and a red Delete course button', () => {
    const { onConfirm, onCancel } = render1({ kind: 'delete' })
    const dialog = screen.getByRole('alertdialog', { name: 'Delete course?' })
    expect(dialog).toHaveTextContent("This will permanently delete Algebra 1 Small Group and can't be undone. Files shared to it stay in your library. A course can't be deleted once any of its lessons has started or been marked complete.")
    expect(within(dialog).getByRole('button', { name: 'Delete course' }).className).toContain('bg-dashboard-danger')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete course' }))
    expect(onConfirm).toHaveBeenCalled()
  })

  it('asks before archiving, and says where an archived course goes', () => {
    render1({ kind: 'archive' })
    const dialog = screen.getByRole('alertdialog', { name: 'Archive this course?' })
    expect(dialog).toHaveTextContent('Algebra 1 Small Group moves out of your Courses list. Find it again under Status: Archived. You can restore it at any time.')
    expect(within(dialog).getByRole('button', { name: 'Archive course' }).className).not.toContain('bg-dashboard-danger')
  })

  it('shows what went wrong under the question', () => {
    render1({ kind: 'archive' }, { failure: '3 lessons are still scheduled. Cancel them first, then archive.' })
    expect(screen.getByRole('alert')).toHaveTextContent('3 lessons are still scheduled. Cancel them first, then archive.')
  })

  it('asks before removing a student or a tutor, and before deleting the sample', () => {
    render1({ kind: 'removeStudent', student: { id: 's-1', first_name: 'Alex', last_name: 'Thompson' } })
    expect(screen.getByRole('alertdialog', { name: 'Remove Alex from Algebra 1 Small Group?' })).toHaveTextContent('Their past lessons and summaries stay.')
    cleanup()
    render1({ kind: 'removeTutor', tutor: { id: 't-1', first_name: 'Priya', last_name: 'Shah' } })
    expect(screen.getByRole('alertdialog', { name: 'Remove Priya from Algebra 1 Small Group?' })).toBeInTheDocument()
    cleanup()
    render1({ kind: 'deleteSample' })
    expect(screen.getByRole('alertdialog', { name: 'Delete sample data?' })).toHaveTextContent('The sample course is removed and does not come back.')
  })

  it('shows nothing without a confirmation', () => {
    render1(null)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('words a refused archive with the count, singular and plural', () => {
    expect(archiveFailureMessage(new ApiRequestError(409, 'x', { code: 'FUTURE_LESSONS', details: { count: 3 } }))).toBe('3 lessons are still scheduled. Cancel them first, then archive.')
    expect(archiveFailureMessage(new ApiRequestError(409, 'x', { code: 'FUTURE_LESSONS', details: { count: 1 } }))).toBe('1 lesson is still scheduled. Cancel it first, then archive.')
    expect(archiveFailureMessage(new ApiRequestError(500, "We couldn't archive this course. Try again."))).toBe("We couldn't archive this course. Try again.")
    expect(archiveFailureMessage(new Error('boom'))).toBe("We couldn't archive this course. Try again.")
  })
})

describe('Add tutors dialog (Bobbin)', () => {
  const tutors = [{ id: 't-1', name: 'Priya Shah' }, { id: 't-2', name: 'Sam Lee' }, { id: 't-3', name: 'Dana Oyelaran' }]
  function setup(onAdd = vi.fn().mockResolvedValue(undefined), list = tutors) {
    const handlers = { onClose: vi.fn(), onAddTutor: vi.fn() }
    render(<AddTutorsDialog open tutors={list} onAdd={onAdd} {...handlers} />)
    return { onAdd, ...handlers }
  }

  it('says what it does, counts the picks and keeps Add tutors off until one is picked', async () => {
    const { onAdd, onClose } = setup()
    expect(screen.getByRole('dialog', { name: 'Add tutors' })).toHaveAccessibleDescription('Pick tutors from your agency to add to the course.')
    expect(screen.getByText('0 of 3 selected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add tutors' })).toBeDisabled()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sam Lee' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Priya Shah' }))
    expect(screen.getByText('2 of 3 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add tutors' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onAdd).toHaveBeenCalledWith(['t-2', 't-1'])
  })

  it('opens Add tutor from + Add a tutor', () => {
    const { onAddTutor } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Add a tutor' }))
    expect(onAddTutor).toHaveBeenCalled()
  })

  it('stays open with the reason when adding fails', async () => {
    const { onClose } = setup(vi.fn().mockRejectedValue(new Error('One of those tutors is not on your team.')))
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sam Lee' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add tutors' }))
    expect(await screen.findByText('One of those tutors is not on your team.')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('says so when every tutor is already on the course', () => {
    setup(undefined, [])
    expect(screen.getByText('Every tutor in your agency is already on this course.')).toBeInTheDocument()
  })
})

describe('Add students dialog (CRS-03)', () => {
  const students = [{ id: 's-1', name: 'Alex Thompson', hasEmail: true }, { id: 's-2', name: 'Casey Davis', hasEmail: false }]
  function setup(props: Partial<Parameters<typeof AddStudentsDialog>[0]> = {}) {
    const handlers = { onClose: vi.fn(), onRetry: vi.fn(), onStudentCreated: vi.fn(), onAdd: vi.fn().mockResolvedValue(undefined) }
    render(<AddStudentsDialog open students={students} state="ready" defaultTimezone="Africa/Lagos" defaultDialCode="+234" independent {...handlers} {...props} />)
    return handlers
  }

  it('lists the students not on the course, counts them and adds the ones picked', async () => {
    const { onAdd, onClose } = setup()
    expect(screen.getByRole('dialog', { name: 'Add students' })).toHaveAccessibleDescription('Choose students to add to this course.')
    expect(screen.getByRole('button', { name: 'Add students' })).toBeDisabled()
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: /Casey Davis/ }))
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add students' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(onAdd).toHaveBeenCalledWith(['s-2'])
  })

  it('shows loading, error and empty states', () => {
    setup({ state: 'loading', students: [] })
    expect(screen.getByRole('status', { name: 'Loading students' })).toBeInTheDocument()
    cleanup()
    const { onRetry } = setup({ state: 'error', students: [] })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
    cleanup()
    setup({ students: [] })
    expect(screen.getByText('Every student you have is already on this course.')).toBeInTheDocument()
  })

  it('adds a new student inline and ticks them', async () => {
    const saveStudent = vi.fn().mockResolvedValue({ id: 's-9' })
    const { onStudentCreated } = setup({ saveStudent })
    fireEvent.click(screen.getByRole('button', { name: 'Add a student' }))
    const form = screen.getByRole('group', { name: 'Add a student' })
    fireEvent.change(within(form).getByLabelText('First name (optional)'), { target: { value: 'Eli' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Add student' }))
    await waitFor(() => expect(onStudentCreated).toHaveBeenCalled())
    await findPickers()
    expect(await screen.findByRole('checkbox', { name: /Eli/ })).toBeChecked()
  })

  it('stays open with the reason when adding fails, and cannot add while offline', async () => {
    setup({ onAdd: vi.fn().mockRejectedValue(new Error('This course cannot take students now.')) })
    openPickers()
    fireEvent.click(screen.getByRole('checkbox', { name: /Alex Thompson/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add students' }))
    expect(await screen.findByText('This course cannot take students now.')).toBeInTheDocument()
    cleanup()
    mocks.online = false
    setup()
    expect(screen.getByRole('button', { name: 'Add students' })).toBeDisabled()
    expect(screen.getByText("You're offline. You can add students when you're back online.")).toBeInTheDocument()
  })
})
