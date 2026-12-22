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

  describe('correcting the email of a student who has not joined', () => {
    const LINE = "We'll send Casey a new invite at this address. The link we sent before stops working."
    const invitedOn = '2026-11-20T10:00:00Z'

    it('keeps the email editable and no longer tells the account to remove and add again', () => {
      const { container } = render(<EditStudentDialog open student={student({ status: 'invited', invited_at: invitedOn })} onClose={vi.fn()} onSaved={vi.fn()} />)
      expect(screen.getByLabelText('Email (optional)')).not.toBeDisabled()
      expect(screen.getByLabelText('Email (optional)')).toHaveValue('casey@example.com')
      expect(container.ownerDocument.body.textContent).not.toMatch(/remove Casey|add them again|use a different email/i)
      expect(screen.queryByText(LINE)).not.toBeInTheDocument()
    })

    it('says a new invite follows, and the old link stops, once the address is changed after an invite was sent', () => {
      render(<EditStudentDialog open student={student({ status: 'invited', invited_at: invitedOn })} onClose={vi.fn()} onSaved={vi.fn()} />)
      fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'casey.davis@example.com' } })
      expect(screen.getByText(LINE)).toBeInTheDocument()
      // The same words for everyone: nothing about who the person is elsewhere.
      expect(document.body.textContent).not.toMatch(/another account|already use|belongs to|elsewhere|sign-in/i)
      fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'Casey@Example.com ' } })
      expect(screen.queryByText(LINE)).not.toBeInTheDocument()
      fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: '' } })
      expect(screen.queryByText(LINE)).not.toBeInTheDocument()
    })

    it('says nothing about a new invite when none had been sent', () => {
      render(<EditStudentDialog open student={student({ status: 'invited', invited_at: null })} onClose={vi.fn()} onSaved={vi.fn()} />)
      fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'casey.davis@example.com' } })
      expect(screen.queryByText(LINE)).not.toBeInTheDocument()
      expect(screen.queryByText(/new invite/)).not.toBeInTheDocument()
    })

    it('sends the new address and hands the saved student, which may have a new id, to the page', async () => {
      mocks.updateStudent.mockResolvedValue({ data: student({ id: 's-9', email: 'casey.davis@example.com' }), invited: true })
      const onSaved = vi.fn()
      render(<EditStudentDialog open student={student({ status: 'invited', invited_at: invitedOn })} onClose={vi.fn()} onSaved={onSaved} />)
      fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'casey.davis@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 's-9', email: 'casey.davis@example.com' }), true))
      expect(mocks.updateStudent).toHaveBeenCalledWith('s-1', expect.objectContaining({ email: 'casey.davis@example.com' }))
    })

    it('shows the same plain error when an address is refused', async () => {
      mocks.updateStudent.mockRejectedValue(new ApiRequestError(503, "We couldn't save these changes. Try again.", { code: 'STUDENT_UPDATE_FAILED' }))
      render(<EditStudentDialog open student={student({ status: 'invited', invited_at: invitedOn })} onClose={vi.fn()} onSaved={vi.fn()} />)
      fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'casey.davis@example.com' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      expect((await screen.findByText("We couldn't save these changes. Try again.")).closest('[role="alert"]')).not.toBeNull()
    })
  })

  it('shows the invite line when an email is added to a student who had none', () => {
    render(<EditStudentDialog open student={student({ email: null, status: 'no_email', first_name: 'Alex' })} focusEmail onClose={vi.fn()} onSaved={vi.fn()} />)
    expect(screen.queryByText(/We'll email Alex/)).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Email (optional)'), { target: { value: 'alex@example.com' } })
    expect(screen.getByText("We'll email Alex an invite to set a password and sign in. Their lessons, attendance and summaries stay with them.")).toBeInTheDocument()
  })

  describe('a joined student keeps their own details', () => {
    const NOTE = "Casey keeps these details up to date on their own Me page, so you can't change them here."
    const joinedStudent = (over: Partial<StudentDetail> = {}) => student({ status: 'joined', phone: '+442071234567', ...over })

    it('shows the calm note, the current values read-only and only a Close button', () => {
      const onClose = vi.fn()
      const { container } = render(<EditStudentDialog open student={joinedStudent()} onClose={onClose} onSaved={vi.fn()} />)
      const note = screen.getByText(NOTE)
      expect(note.closest('[role="alert"]')).toBeNull()
      for (const label of ['First name (optional)', 'Last name (optional)', 'Email (optional)', 'Phone (optional)', 'Timezone']) {
        expect(screen.getByLabelText(label)).toBeDisabled()
      }
      expect(screen.getByLabelText('First name (optional)')).toHaveValue('Casey')
      expect(screen.getByLabelText('Last name (optional)')).toHaveValue('Davis')
      expect(screen.getByLabelText('Email (optional)')).toHaveValue('casey@example.com')
      expect(screen.getByLabelText('Phone (optional)')).toHaveValue('+442071234567')
      expect(screen.getByLabelText('Timezone')).toHaveValue('Europe/London')
      expect(screen.queryByRole('button', { name: 'Clear timezone' })).not.toBeInTheDocument()
      expect(screen.getByText('Casey signs in with this email. They can change it in their own settings.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Save changes/ })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument()
      // The header cross is also named Close; the footer has the one button with the word on it.
      const footer = screen.getAllByRole('button').filter((button) => button.textContent === 'Close')
      expect(footer).toHaveLength(1)
      expect(screen.getAllByRole('button').filter((button) => button.textContent?.trim()).map((button) => button.textContent)).toEqual(['Close'])
      fireEvent.click(footer[0])
      expect(onClose).toHaveBeenCalled()
      expect(mocks.updateStudent).not.toHaveBeenCalled()
      expect(container.ownerDocument.body.textContent).not.toMatch(/another account|other account|already use|elsewhere/i)
    })

    it('does not save when Enter is pressed in the form', () => {
      render(<EditStudentDialog open student={joinedStudent()} onClose={vi.fn()} onSaved={vi.fn()} />)
      fireEvent.submit(screen.getByLabelText('Phone (optional)').closest('form') as HTMLFormElement)
      expect(mocks.updateStudent).not.toHaveBeenCalled()
    })

    it('says "This student" when there is no first name', () => {
      render(<EditStudentDialog open student={joinedStudent({ first_name: '' })} onClose={vi.fn()} onSaved={vi.fn()} />)
      expect(screen.getByText("This student keeps these details up to date on their own Me page, so you can't change them here.")).toBeInTheDocument()
    })

    it('shows the note for every joined student with the same words', () => {
      const first = render(<EditStudentDialog open student={joinedStudent()} onClose={vi.fn()} onSaved={vi.fn()} />)
      const text = first.container.ownerDocument.body.textContent
      cleanup()
      const second = render(<EditStudentDialog open student={joinedStudent({ id: 's-2' })} onClose={vi.fn()} onSaved={vi.fn()} />)
      expect(second.container.ownerDocument.body.textContent).toBe(text)
    })

    it('shows the answer in the error box if a student joined after the page was loaded', async () => {
      mocks.updateStudent.mockRejectedValue(new ApiRequestError(409, "Casey keeps these details up to date on their own Me page, so they can't be changed here.", { code: 'STUDENT_DETAILS_LOCKED' }))
      render(<EditStudentDialog open student={student({ status: 'invited', email: null })} onClose={vi.fn()} onSaved={vi.fn()} />)
      fireEvent.change(screen.getByLabelText('Phone (optional)'), { target: { value: '+442071234567' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
      expect((await screen.findByText("Casey keeps these details up to date on their own Me page, so they can't be changed here.")).closest('[role="alert"]')).not.toBeNull()
    })
  })

  it('keeps the fields editable, with no joined note, for a student who has not joined', () => {
    render(<EditStudentDialog open student={student({ status: 'invited' })} onClose={vi.fn()} onSaved={vi.fn()} />)
    for (const label of ['First name (optional)', 'Last name (optional)', 'Phone (optional)', 'Timezone']) {
      expect(screen.getByLabelText(label)).not.toBeDisabled()
    }
    expect(screen.queryByText(/on their own Me page/)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument()
    expect(screen.getAllByRole('button').filter((button) => button.textContent === 'Close')).toHaveLength(0)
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
