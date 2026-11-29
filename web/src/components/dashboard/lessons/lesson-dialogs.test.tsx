import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'

const mocks = vi.hoisted(() => ({ online: true }))
vi.mock('@/lib/offline/use-online', () => ({ useOnline: () => mocks.online }))

import { fixtureCourse, fixtureDetail } from './lesson-fixtures'
import { CancelLessonDialog, movedToastText, RescheduleDialog, skippedText } from './lesson-dialogs'
import { ChangeLessonTutorDialog, EditLessonStudentsDialog } from './lesson-people-dialogs'

afterEach(cleanup)
beforeEach(() => { mocks.online = true })

const series = { id: 'sr-1', position: 2, total: 6, following: 4 }

function reschedule(props: Partial<React.ComponentProps<typeof RescheduleDialog>> = {}) {
  const handlers = {
    onClose: vi.fn(),
    onMoved: vi.fn(),
    reschedule: vi.fn().mockResolvedValue({ lesson_ids: ['l-1'], lesson: fixtureDetail({ scheduled_at: '2037-03-03T09:00:00.000Z' }) }),
    checkClashes: vi.fn().mockResolvedValue({ occurrences: 1, clashes: [] }),
  }
  const merged = { ...handlers, ...props }
  render(<RescheduleDialog open lesson={fixtureDetail()} viewerId="t-1" {...merged} />)
  return merged as typeof handlers
}

describe('Reschedule lesson (LP-03)', () => {
  it('opens with the current time filled in and the old time in grey', () => {
    reschedule()
    expect(screen.getByRole('dialog', { name: 'Reschedule lesson' })).toBeInTheDocument()
    expect(screen.getByLabelText('Date')).toHaveValue('2037-03-02')
    expect(screen.getByLabelText('Starts')).toHaveValue('16:00')
    expect(screen.getByLabelText('Ends')).toHaveValue('17:00')
    expect(screen.getByText('Was Mon 2 Mar, 4:00 PM, 4:00 to 5:00 PM.')).toBeInTheDocument()
    expect(screen.getByText(/Kanvise doesn't email them the new time yet/)).toBeInTheDocument()
  })

  it('sends wall time in the lesson zone and the length, then hands back the moved lesson', async () => {
    const { reschedule: move, onMoved, onClose } = reschedule()
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2037-03-03' } })
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '10:00' } })
    expect(screen.getByLabelText('Ends')).toHaveValue('11:00')
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
    await waitFor(() => expect(onMoved).toHaveBeenCalled())
    expect(move).toHaveBeenCalledWith('l-1', { starts_at_local: '2037-03-03T10:00', duration_minutes: 60, scope: 'this' })
    expect(onMoved.mock.calls[0][1]).toBe('this')
    expect(onClose).toHaveBeenCalled()
  })

  it('refuses an end before the start and a time in the past', async () => {
    const { reschedule: move } = reschedule()
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '15:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
    expect(await screen.findByText('The lesson must end after it starts.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '17:00' } })
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2001-01-01' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
    expect(await screen.findByText('Choose a time in the future.')).toBeInTheDocument()
    expect(move).not.toHaveBeenCalled()
  })

  it('asks This lesson only or This and following for a lesson in a series', async () => {
    const { reschedule: move } = reschedule({ lesson: fixtureDetail({ series }) })
    expect(screen.getByRole('radio', { name: 'This lesson only' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: /This and following lessons/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
    await waitFor(() => expect(move).toHaveBeenCalledWith('l-1', expect.objectContaining({ scope: 'following' })))
  })

  it('does not ask for a scope when no lesson follows', () => {
    reschedule({ lesson: fixtureDetail({ series: { ...series, following: 0 } }) })
    expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  })

  it('warns about a clash and still lets the person move the lesson', async () => {
    const clash = { kind: 'tutor' as const, for_start: '2037-03-02T15:00:00Z', scheduled_at: '2037-03-02T15:00:00Z', ends_at: '2037-03-02T16:00:00Z', lesson_id: 'x', title: 'Physics', course_name: null, tutor: { id: 't-1', first_name: 'Priya', last_name: 'Shah' }, student: null }
    const { checkClashes, reschedule: move } = reschedule({ checkClashes: vi.fn().mockResolvedValue({ occurrences: 1, clashes: [clash] }) })
    await waitFor(() => expect(checkClashes).toHaveBeenCalled(), { timeout: 2000 })
    expect(checkClashes).toHaveBeenCalledWith(expect.objectContaining({ exclude_lesson_id: 'l-1', course_id: 'c-1', tutor_id: 't-1', student_ids: ['s-1', 's-2'], starts_at_local: '2037-03-02T16:00', duration_minutes: 60 }))
    expect(await screen.findByText(/You already have Physics/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
    await waitFor(() => expect(move).toHaveBeenCalled())
  })

  it('keeps the dialog open with the fixed line when saving fails, and with the server line for a refusal', async () => {
    const { onClose } = reschedule({ reschedule: vi.fn().mockRejectedValue(new ApiRequestError(503, 'oops')) })
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
    expect(await screen.findByText("We couldn't move the lesson. Nothing was changed. Try again.")).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    cleanup()
    reschedule({ reschedule: vi.fn().mockRejectedValue(new ApiRequestError(409, 'This lesson can no longer be changed.', { code: 'LESSON_NOT_EDITABLE' })) })
    fireEvent.click(screen.getByRole('button', { name: 'Reschedule' }))
    expect(await screen.findByText('This lesson can no longer be changed.')).toBeInTheDocument()
  })

  it('turns Reschedule off offline, with the reason in text', () => {
    mocks.online = false
    reschedule()
    expect(screen.getByRole('button', { name: 'Reschedule' })).toBeDisabled()
    expect(screen.getByText("You're offline. You can move this lesson when you're back online.")).toBeInTheDocument()
  })

  it('closes with Close and with Keep as it is, and renders nothing while closed', () => {
    const { onClose } = reschedule()
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep as it is' }))
    expect(onClose).toHaveBeenCalledTimes(2)
    cleanup()
    reschedule({ open: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('says where the lesson moved to in the toast', () => {
    expect(movedToastText(fixtureDetail({ scheduled_at: '2037-03-03T09:00:00.000Z' }), 'this')).toBe('Lesson moved to Tue 3 Mar, 10:00 AM.')
    expect(movedToastText(null, 'this')).toBe('Lessons moved.')
    expect(movedToastText(fixtureDetail(), 'following')).toBe('Lessons moved.')
    expect(movedToastText(fixtureDetail(), 'following', 2)).toBe('Lessons moved. 2 later lessons belong to another tutor and were left as they are.')
    expect(skippedText(0)).toBe('')
    expect(skippedText(1)).toBe(' 1 later lesson belongs to another tutor and was left as it is.')
  })
})

function cancel(props: Partial<React.ComponentProps<typeof CancelLessonDialog>> = {}) {
  const handlers = {
    onClose: vi.fn(),
    onCancelled: vi.fn(),
    cancel: vi.fn().mockResolvedValue({ lesson_ids: ['l-1'], cancelled_at: '2037-02-25T10:00:00Z', undo_seconds: 300 }),
  }
  const merged = { ...handlers, ...props }
  render(<CancelLessonDialog open lesson={fixtureDetail()} {...merged} />)
  return merged as typeof handlers
}

describe('Cancel this lesson? (LP-04)', () => {
  it('asks the question, says what students get, and has Keep lesson and Cancel lesson', () => {
    cancel()
    expect(screen.getByRole('dialog', { name: 'Cancel this lesson?' })).toBeInTheDocument()
    expect(screen.getByText(/Your students get a cancellation notice a few minutes after you cancel, so you can still undo/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep lesson' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel lesson' })).toBeInTheDocument()
  })

  it('says there is nobody to tell when the lesson has no students', () => {
    cancel({ lesson: fixtureDetail({ students: { count: 0, items: [] } }) })
    expect(screen.getByText('This lesson has no students to tell.')).toBeInTheDocument()
  })

  it('sends the message and scope, then reports the cancelled lessons', async () => {
    const { cancel: send, onCancelled, onClose } = cancel({ lesson: fixtureDetail({ series }) })
    fireEvent.click(screen.getByRole('radio', { name: /This and following lessons/ }))
    fireEvent.change(screen.getByLabelText('Message to students (optional)'), { target: { value: '  Tutor unwell  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel lesson' }))
    await waitFor(() => expect(onCancelled).toHaveBeenCalled())
    expect(send).toHaveBeenCalledWith('l-1', { scope: 'following', reason: 'Tutor unwell' })
    expect(onCancelled.mock.calls[0][1]).toBe('following')
    expect(onClose).toHaveBeenCalled()
  })

  it('sends no reason when the box is empty', async () => {
    const { cancel: send } = cancel()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel lesson' }))
    await waitFor(() => expect(send).toHaveBeenCalledWith('l-1', { scope: 'this', reason: null }))
  })

  it('stays open with the fixed line when it fails', async () => {
    const { onClose, onCancelled } = cancel({ cancel: vi.fn().mockRejectedValue(new ApiRequestError(503, 'x')) })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel lesson' }))
    expect(await screen.findByText("We couldn't cancel the lesson. Nothing was changed. Try again.")).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(onCancelled).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Cancel lesson' })).not.toBeDisabled()
  })

  it('turns Cancel lesson off offline, and Keep lesson closes', () => {
    mocks.online = false
    const { onClose } = cancel()
    expect(screen.getByRole('button', { name: 'Cancel lesson' })).toBeDisabled()
    expect(screen.getByText("You're offline. You can cancel this lesson when you're back online.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Keep lesson' }))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('Edit students', () => {
  function edit(props: Partial<React.ComponentProps<typeof EditLessonStudentsDialog>> = {}) {
    const handlers = { onClose: vi.fn(), onSaved: vi.fn(), onRetry: vi.fn(), save: vi.fn().mockResolvedValue(fixtureDetail()) }
    const merged = { ...handlers, ...props }
    render(<EditLessonStudentsDialog open lesson={fixtureDetail()} course={fixtureCourse()} state="ready" {...merged} />)
    return merged as typeof handlers
  }

  it('ticks the students on the lesson and lists only people who have joined', () => {
    edit()
    expect(screen.getByRole('checkbox', { name: 'Alex Thompson' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Casey Davis' })).toBeChecked()
    expect(screen.queryByRole('checkbox', { name: /Dana Lee/ })).not.toBeInTheDocument()
  })

  it('saves the ticked students', async () => {
    const { save, onSaved } = edit()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Casey Davis' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save students' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith('l-1', ['s-1'])
  })

  it('needs at least one student', () => {
    const { save } = edit()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Alex Thompson' }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Casey Davis' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save students' }))
    expect(screen.getByText('Choose at least one student.')).toBeInTheDocument()
    expect(save).not.toHaveBeenCalled()
  })

  it('has loading and error states, and shows a failure to save', async () => {
    edit({ state: 'loading', course: undefined })
    expect(screen.getByText('Loading students…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save students' })).toBeDisabled()
    cleanup()
    const { onRetry } = edit({ state: 'error', course: undefined })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
    cleanup()
    edit({ save: vi.fn().mockRejectedValue(new ApiRequestError(503, 'x')) })
    fireEvent.click(screen.getByRole('button', { name: 'Save students' }))
    expect(await screen.findByText("We couldn't save the students. Try again.")).toBeInTheDocument()
  })
})

describe('Change tutor', () => {
  function change(props: Partial<React.ComponentProps<typeof ChangeLessonTutorDialog>> = {}) {
    const handlers = { onClose: vi.fn(), onSaved: vi.fn(), onRetry: vi.fn(), save: vi.fn().mockResolvedValue(fixtureDetail()) }
    const merged = { ...handlers, ...props }
    render(<ChangeLessonTutorDialog open lesson={fixtureDetail()} course={fixtureCourse()} state="ready" {...merged} />)
    return merged as typeof handlers
  }

  it('offers the other tutors of the course, not the current one', () => {
    change()
    const options = within(screen.getByLabelText('Tutor')).getAllByRole('option').map((option) => option.textContent)
    expect(options).toEqual(['Choose a tutor', 'Sam Lee'])
  })

  it('asks for a tutor, then saves the choice', async () => {
    const { save, onSaved } = change()
    fireEvent.click(screen.getByRole('button', { name: 'Change tutor' }))
    expect(screen.getByText('Choose a tutor.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Tutor'), { target: { value: 't-2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change tutor' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(save).toHaveBeenCalledWith('l-1', 't-2')
  })

  it('says when no other tutor is on the course, and has loading and error states', () => {
    change({ course: fixtureCourse({ tutors: [{ id: 't-1', first_name: 'Priya', last_name: 'Shah' }] }) })
    expect(screen.getByText(/No other tutor is on this course/)).toBeInTheDocument()
    cleanup()
    change({ state: 'loading', course: undefined })
    expect(screen.getByText('Loading tutors…')).toBeInTheDocument()
    cleanup()
    const { onRetry } = change({ state: 'error', course: undefined })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })
})
