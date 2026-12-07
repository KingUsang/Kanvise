import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StudentPageView, type StudentPageActions, type StudentPageState } from './student-page-view'
import type { StudentDetail, StudentNote } from '@/lib/students-api'

afterEach(cleanup)

const student = (over: Partial<StudentDetail> = {}): StudentDetail => ({
  id: 's-1', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com', phone: '+2348012345678', timezone: 'Africa/Lagos',
  status: 'joined', invited_at: null, goal: 'Ready for the end-of-term test',
  courses: [{ id: 'c-1', name: 'Algebra 1 Small Group' }], next_lesson: null,
  recording: { consent: false, recorded_by_name: null, recorded_at: null, can_watch: true }, can_manage: true, ...over,
})
const note = (over: Partial<StudentNote> = {}): StudentNote => ({ id: 'n-1', body: 'Prefers WhatsApp after 6 pm', pinned: false, edited: false, created_at: '2026-11-27T10:00:00Z', author_name: 'Michael Chen', can_change: true, ...over })

function actions(): StudentPageActions {
  return {
    onEdit: vi.fn(), onEditGoal: vi.fn(), onResend: vi.fn(), onRemove: vi.fn(), onRecordConsent: vi.fn(), onWithdrawConsent: vi.fn(),
    onToggleWatch: vi.fn(), onOpenNotes: vi.fn(), onAddCourse: vi.fn(), onRemoveCourse: vi.fn(), onRetry: vi.fn(),
  }
}
function setup(state: StudentPageState, extra: { resendBlockedUntil?: string | null } = {}) {
  const handlers = actions()
  render(<StudentPageView state={state} actions={handlers} {...extra} />)
  return handlers
}
const ready = (s = student(), notes: StudentNote[] = []): StudentPageState => ({ kind: 'ready', student: s, notes })

describe('Student page (STU-05)', () => {
  it('shows the header, the facts strip and only the Summary tab', () => {
    setup(ready())
    expect(screen.getByRole('heading', { level: 1, name: 'Casey Davis' })).toBeInTheDocument()
    expect(screen.getByText('casey@example.com', { selector: 'li span' })).toBeInTheDocument()
    expect(screen.getByText(/^Lagos · /)).toBeInTheDocument()
    expect(screen.getByText('+2348012345678', { selector: 'li span' })).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Summary'])
    for (const hidden of ['Lessons', 'Homework and quizzes', 'Summaries', 'Attendance']) {
      expect(screen.queryByRole('tab', { name: new RegExp(`^${hidden}`) })).not.toBeInTheDocument()
    }
    for (const hidden of ['Latest summary', 'At a glance', 'Suggestions', 'Ask Kavi about Casey']) {
      expect(screen.queryByRole('heading', { name: hidden })).not.toBeInTheDocument()
    }
  })

  it('shows the Summary cards: goal, courses, next lesson, contact, lesson recording, notes', () => {
    setup(ready())
    for (const title of ['Goal', 'Courses', 'Next lesson', 'Contact', 'Lesson recording', 'Student notes']) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument()
    }
    expect(screen.getByText('Ready for the end-of-term test')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Algebra 1 Small Group' })).toHaveAttribute('href', '/dashboard/courses/c-1')
    expect(screen.getByRole('link', { name: 'casey@example.com' })).toHaveAttribute('href', 'mailto:casey@example.com')
    expect(screen.getByRole('link', { name: /Message on WhatsApp/ })).toHaveAttribute('href', 'https://wa.me/2348012345678')
    expect(screen.getByText('No lesson scheduled.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Schedule lesson' })).toBeInTheDocument()
  })

  it('shows a product course with its own colour and an older programme as text only, which can still be taken off', () => {
    const handlers = setup(ready(student({ courses: [{ id: 'c-1', name: 'Algebra 1 Small Group', colour: 'rose' }, { id: 'p-1', name: 'Old programme', legacy: true }] })))
    const course = screen.getByRole('link', { name: 'Algebra 1 Small Group' })
    expect(course.closest('li')?.querySelector('[data-course-color="rose"]')).not.toBeNull()
    expect(screen.getByText('Old programme').closest('li')?.querySelector('[data-course-color]')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Old programme' })).not.toBeInTheDocument()
    expect(screen.getByText('Old programme')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Old programme' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from course' }))
    expect(handlers.onRemoveCourse).toHaveBeenCalledWith({ id: 'p-1', name: 'Old programme', legacy: true })
  })

  it('shows the empty goal, course and phone lines with their actions', () => {
    const handlers = setup(ready(student({ goal: null, courses: [], phone: null })))
    expect(screen.getByText("Add a goal so you know what you're working towards.")).toBeInTheDocument()
    expect(screen.getByText('Not on a course yet.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Add to a course/ }))
    expect(handlers.onAddCourse).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Add a phone number/ }))
    expect(handlers.onEdit).toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).not.toBeInTheDocument()
  })

  it('shows the invite chip, Edit, and a menu with Resend invite and Remove student', () => {
    const handlers = setup(ready(student({ status: 'invited', invited_at: '2026-11-20T10:00:00Z' })))
    expect(screen.getByText('Invite not accepted')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0])
    expect(handlers.onEdit).toHaveBeenCalled()
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    fireEvent.click(screen.getByRole('menuitem', { name: /Resend invite/ }))
    expect(handlers.onResend).toHaveBeenCalled()
  })

  it('disables Resend invite for an hour and says why', () => {
    setup(ready(student({ status: 'invited' })), { resendBlockedUntil: new Date(Date.now() + 30 * 60_000).toISOString() })
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    const item = screen.getByRole('menuitem', { name: /Resend invite/ })
    expect(item).toHaveAttribute('aria-disabled', 'true')
    expect(item).toHaveTextContent('Sent less than an hour ago.')
  })

  it('offers Remove student in red', () => {
    const handlers = setup(ready())
    fireEvent.click(screen.getAllByRole('button', { name: 'More actions' })[0])
    expect(screen.queryByRole('menuitem', { name: /Resend invite/ })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove student' }))
    expect(handlers.onRemove).toHaveBeenCalled()
  })

  it('explains a student with no email and offers to add one', () => {
    const handlers = setup(ready(student({ first_name: 'Alex', status: 'no_email', email: null })))
    expect(screen.getByText('No email', { selector: 'span.rounded-full, span[class*="rounded"]' })).toBeInTheDocument()
    expect(screen.getByText("Alex has no email, so they join lessons from the links you send and can't see homework, quizzes or summaries in Kanvise.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add an email to give them homework, quizzes and summaries' }))
    expect(handlers.onEdit).toHaveBeenCalledWith('email')
  })

  describe('Lesson recording', () => {
    it('with no consent says lessons are not recorded and offers Record consent', () => {
      const handlers = setup(ready())
      expect(screen.getByText('No consent')).toBeInTheDocument()
      expect(screen.getByText("Lessons with Casey aren't recorded, and nor are group lessons Casey is in.")).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Record consent' }))
      expect(handlers.onRecordConsent).toHaveBeenCalled()
    })

    it('with consent shows who recorded it and offers Withdraw consent', () => {
      const handlers = setup(ready(student({ recording: { consent: true, recorded_by_name: 'Michael Chen', recorded_at: '2026-11-03T09:00:00Z', can_watch: true } })))
      expect(screen.getByText('Consented')).toBeInTheDocument()
      expect(screen.getByText('Lessons with Casey can be recorded. Consent recorded by Michael Chen on 3 Nov.')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Withdraw consent' }))
      expect(handlers.onWithdrawConsent).toHaveBeenCalled()
    })

    it('turns Casey can watch recordings off and on', () => {
      const handlers = setup(ready())
      expect(screen.getByText('Casey can watch recordings')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Turn off' }))
      expect(handlers.onToggleWatch).toHaveBeenCalled()
      cleanup()
      setup(ready(student({ recording: { consent: false, recorded_by_name: null, recorded_at: null, can_watch: false } })))
      expect(screen.getByRole('button', { name: 'Turn on' })).toBeInTheDocument()
    })
  })

  it('shows the most recent note with All notes and Add a note', () => {
    const handlers = setup(ready(student(), [note({ edited: true })]))
    expect(screen.getByText('Prefers WhatsApp after 6 pm')).toBeInTheDocument()
    expect(screen.getByText('Michael Chen · 27 Nov · Edited')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'All notes' }))
    fireEvent.click(screen.getByRole('button', { name: /Add a note/ }))
    expect(handlers.onOpenNotes).toHaveBeenCalledTimes(2)
  })

  it('shows the next lesson with Open when there is one', () => {
    setup(ready(student({ next_lesson: { id: 'l-1', title: 'Quadratics', scheduled_at: '2026-11-30T10:00:00Z' } })))
    expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/dashboard/lessons/l-1')
    expect(screen.getByText('Quadratics')).toBeInTheDocument()
  })

  it('removes a student from a course through the row menu', () => {
    const handlers = setup(ready())
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Algebra 1 Small Group' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from course' }))
    expect(handlers.onRemoveCourse).toHaveBeenCalledWith({ id: 'c-1', name: 'Algebra 1 Small Group' })
  })

  describe('as an agency tutor (read only)', () => {
    it('shows no Edit, menu, consent or course buttons but keeps the notes', () => {
      setup(ready(student({ can_manage: false }), [note()]))
      expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Record consent' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Turn off' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Add to a course/ })).not.toBeInTheDocument()
      expect(screen.getByText('No consent')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Add a note/ })).toBeInTheDocument()
    })

    it('shows the no-email line without the add-an-email button', () => {
      setup(ready(student({ can_manage: false, status: 'no_email', email: null })))
      expect(screen.getByText(/has no email, so they join lessons/)).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Add an email/ })).not.toBeInTheDocument()
    })
  })

  it('shows Loading summary…, the error with Try again, and not found', () => {
    setup({ kind: 'loading' })
    expect(screen.getByRole('status')).toHaveTextContent('Loading summary…')
    cleanup()
    const handlers = setup({ kind: 'error' })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(handlers.onRetry).toHaveBeenCalled()
    cleanup()
    setup({ kind: 'notFound' })
    expect(screen.getByRole('link', { name: 'Back to students' })).toHaveAttribute('href', '/dashboard/students')
    expect(within(screen.getByRole('heading', { level: 1 }).parentElement as HTMLElement).getByText(/couldn't find this student/)).toBeInTheDocument()
  })
})
