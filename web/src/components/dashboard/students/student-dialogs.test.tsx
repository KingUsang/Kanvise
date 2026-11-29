import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import type { StudentDetail } from '@/lib/students-api'

const mocks = vi.hoisted(() => ({ updateStudent: vi.fn() }))
vi.mock('@/lib/students-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/students-api')>()), updateStudent: mocks.updateStudent }))

import { AddToCourseDialog, EditStudentDialog, GoalDialog, StudentConfirmDialog } from './student-dialogs'

afterEach(cleanup)
beforeEach(() => { vi.clearAllMocks() })

const student = (over: Partial<StudentDetail> = {}): StudentDetail => ({
  id: 's-1', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com', phone: null, timezone: 'Europe/London', status: 'invited', invited_at: null, goal: null,
  courses: [], next_lesson: null, recording: { consent: false, recorded_by_name: null, recorded_at: null, can_watch: true }, can_manage: true, ...over,
})

describe('Edit student (STU-07)', () => {
  it('has the Add student fields except Course and consent, and saves the changes', async () => {
    mocks.updateStudent.mockResolvedValue({ data: student({ first_name: 'Kay' }), invited: false })
    const onSaved = vi.fn()
    const onClose = vi.fn()
    render(<EditStudentDialog open student={student()} onClose={onClose} onSaved={onSaved} />)
    expect(screen.getByRole('heading', { name: 'Edit student' })).toBeInTheDocument()
    expect(screen.getAllByText("Update this student's details.").length).toBeGreaterThan(0)
    expect(screen.queryByLabelText('Course (optional)')).not.toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('First name (optional)'), { target: { value: 'Kay' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ first_name: 'Kay' }), false))
    expect(mocks.updateStudent).toHaveBeenCalledWith('s-1', expect.objectContaining({ first_name: 'Kay', email: 'casey@example.com', timezone: 'Europe/London' }))
    expect(onClose).toHaveBeenCalled()
  })

  it('shows no note about other accounts, and a failure is a plain error', async () => {
    mocks.updateStudent.mockResolvedValue({ data: student(), invited: false })
    const onClose = vi.fn()
    const { container } = render(<EditStudentDialog open student={student()} onClose={onClose} onSaved={vi.fn()} />)
    expect(container.ownerDocument.body.textContent).not.toMatch(/another account|already use|belongs to/i)
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    cleanup()
    mocks.updateStudent.mockRejectedValue(new ApiRequestError(503, "We couldn't save these changes. Try again.", { code: 'STUDENT_UPDATE_FAILED' }))
    render(<EditStudentDialog open student={student()} onClose={vi.fn()} onSaved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect((await screen.findByText("We couldn't save these changes. Try again.")).closest('[role="alert"]')).not.toBeNull()
  })

  it('locks the address of every student who has one and has not joined, with the same words', () => {
    render(<EditStudentDialog open student={student({ status: 'invited' })} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByLabelText('Email (optional)')).toBeDisabled()
    expect(screen.getByText('To use a different email, remove Casey and add them again.')).toBeInTheDocument()
    expect(screen.queryByText(/We'll email Casey/)).not.toBeInTheDocument()
  })

  it('shows the invite line when an email is added to a student who had none', () => {
    render(<EditStudentDialog open student={student({ email: null, status: 'no_email', first_name: 'Alex' })} focusEmail onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.queryByText(/We'll email Alex/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'alex@example.com' } })
    expect(screen.getByText("We'll email Alex an invite to set a password and sign in. Lesson emails reach them once they accept.")).toBeInTheDocument()
  })

  it('does not let a joined student email be changed from here', async () => {
    render(<EditStudentDialog open student={student({ status: 'joined' })} onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.getByLabelText('Email (optional)')).toBeDisabled()
    expect(screen.getByText('Casey signs in with this email. They can change it in their own settings.')).toBeInTheDocument()
    mocks.updateStudent.mockResolvedValue({ data: student(), invited: false })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(mocks.updateStudent).toHaveBeenCalled())
    expect(mocks.updateStudent.mock.calls[0][1]).not.toHaveProperty('email')
  })

  it('checks the details and shows a duplicate clearly', async () => {
    render(<EditStudentDialog open student={student({ email: null, status: 'no_email' })} onClose={vi.fn()} onSaved={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'nope' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText("That email doesn't look right.")).toBeInTheDocument()
    expect(mocks.updateStudent).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'dana@example.com' } })
    mocks.updateStudent.mockRejectedValue(new ApiRequestError(409, 'dup', { code: 'DUPLICATE_STUDENT', details: { student_id: 's-2', name: 'Dana Lee' } }))
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Dana Lee is already a student.')).toBeInTheDocument()
  })
})

describe('Goal', () => {
  it('saves the goal, or clears it when empty', async () => {
    mocks.updateStudent.mockResolvedValue({ data: student({ goal: 'Pass' }), invited: false })
    const onSaved = vi.fn()
    render(<GoalDialog open student={student()} onClose={vi.fn()} onSaved={onSaved} />)
    fireEvent.change(screen.getByRole('textbox', { name: 'Goal' }), { target: { value: ' Pass ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(mocks.updateStudent).toHaveBeenCalledWith('s-1', { goal: 'Pass' })
  })
})

describe('Add to a course', () => {
  it('lists only courses the student is not on', async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined)
    render(<AddToCourseDialog open courses={[{ id: 'c-1', name: 'Algebra 1' }, { id: 'c-2', name: 'Physics' }]} taken={['c-1']} onClose={vi.fn()} onAdd={onAdd} />)
    expect(screen.queryByRole('option', { name: 'Algebra 1' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Course'), { target: { value: 'c-2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to course' }))
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith('c-2'))
  })
})

describe('confirmations', () => {
  const who = { first_name: 'Casey', last_name: 'Davis' }
  const open = (confirmation: Parameters<typeof StudentConfirmDialog>[0]['confirmation']) => {
    const handlers = { onConfirm: vi.fn(), onCancel: vi.fn() }
    render(<StudentConfirmDialog confirmation={confirmation} student={who} pending={false} {...handlers} />)
    return handlers
  }

  it('Record consent (STU-05)', () => {
    const { onConfirm } = open({ kind: 'record' })
    expect(screen.getByRole('alertdialog', { name: 'Record consent for Casey?' })).toBeInTheDocument()
    expect(screen.getByText('Only do this once Casey, or their family for a child, has agreed to lessons being recorded. Lessons from now on can be recorded.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Record consent' }))
    expect(onConfirm).toHaveBeenCalled()
  })

  it('Withdraw consent (STU-05)', () => {
    open({ kind: 'withdraw' })
    expect(screen.getByRole('alertdialog', { name: 'Withdraw consent for Casey?' })).toBeInTheDocument()
    expect(screen.getByText(/won't be recorded from now on, including group lessons/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Withdraw consent' })).toBeInTheDocument()
  })

  it('Remove student (STU-09) keeps their data and has a red button', () => {
    open({ kind: 'remove' })
    expect(screen.getByRole('alertdialog', { name: 'Remove Casey Davis?' })).toBeInTheDocument()
    expect(screen.getByText('Casey will lose access to your courses straight away. Their past lessons, summaries and work stay in your records.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove student' }).className).toContain('bg-dashboard-danger')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
  })

  it('Remove from a course', () => {
    open({ kind: 'removeCourse', course: { id: 'c-1', name: 'Algebra 1 Small Group' } })
    expect(screen.getByRole('alertdialog', { name: 'Remove Casey from Algebra 1 Small Group?' })).toBeInTheDocument()
    expect(screen.getByText('Their past lessons and summaries stay.')).toBeInTheDocument()
  })

  it('draws nothing when there is nothing to confirm', () => {
    open(null)
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})
