import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AttendanceList } from './attendance-list'
import { AttendancePanelView } from './attendance-panel'
import { SessionTabView, sessionLine } from './session-tab'
import { fixtureDetail, ROWS } from './recordings-fixtures'
import { attendanceChip, consentText, deletedText, keptUntilText, lengthText, lessonWhenText, peopleLineText, recordingNote, roleLine } from '@/lib/recordings-format'

afterEach(cleanup)
const ZONE = 'Africa/Lagos'

describe('Attendance wording (17 Attendance rules)', () => {
  it('names the chips as the spec does', () => {
    const labels = ROWS.map((row) => attendanceChip(row).label)
    expect(labels).toEqual(['Attended', 'Attended', 'Attended', 'Late', 'Left early', "Didn't join", 'Attended'])
    expect(attendanceChip({ status: 'tutor_didnt_join', late: false, left_early: false })).toEqual({ label: "Tutor didn't join", tone: 'red' })
    expect(attendanceChip({ status: 'late', late: true, left_early: true }).tone).toBe('amber')
  })

  it('names the roles, including admins and deleted students', () => {
    expect(ROWS.map((row) => roleLine(row))).toEqual(['Tutor', 'Admin, leads the room', 'Admin watching', 'Student', 'Student', 'Student', 'Deleted student'])
  })

  it('writes lengths, times and the people line', () => {
    expect(lengthText(20)).toBe('<1 min')
    expect(lengthText(3480)).toBe('58 min')
    expect(lengthText(3900)).toBe('1 h 5 min')
    expect(lengthText(null)).toBe('-')
    expect(lessonWhenText({ scheduled_at: '2037-03-02T15:00:00Z', started_at: '2037-03-02T15:00:00Z', ended_at: '2037-03-02T15:58:00Z' }, ZONE)).toBe('2 Mar 2037, 4:00 to 4:58 PM')
    expect(lessonWhenText({ scheduled_at: '2037-03-02T10:30:00Z', started_at: '2037-03-02T10:30:00Z', ended_at: '2037-03-02T12:10:00Z' }, ZONE)).toBe('2 Mar 2037, 11:30 AM to 1:10 PM')
    expect(peopleLineText({ kind: 'all_joined', count: 3 })).toBe('All 3 joined')
    expect(peopleLineText({ kind: 'students_missed', count: 2 })).toBe('2 students missed')
  })

  it('writes the consent and retention lines', () => {
    expect(consentText(['Casey'])).toBe("Casey hasn't consented.")
    expect(consentText(['Casey', 'Ada'])).toBe("Casey and Ada haven't consented.")
    expect(consentText(['A', 'B', 'C'])).toBe("A, B and C haven't consented.")
    expect(keptUntilText('2037-03-30T12:00:00Z', 90, ZONE)).toBe('Kept until 30 Mar (90 days).')
    expect(deletedText({ kind: 'deleted', deleted_at: '2037-03-03T10:00:00Z', reason: 'student_erased', deleted_by_name: null }, ZONE)).toBe("Deleted on 3 Mar with the student's data.")
    expect(recordingNote({ kind: 'not_recorded_off' }, true)).toBe('Not recorded: recording is off for your account.')
    expect(recordingNote({ kind: 'not_recorded_off' }, false)).toBe('Not recorded.')
    expect(recordingNote({ kind: 'failed' }, true)).toBe("The recording didn't save.")
  })
})

describe('Attendance list (REC-02)', () => {
  it('has the five columns and one row per person, tutor first', () => {
    render(<AttendanceList rows={ROWS} zone={ZONE} />)
    const table = screen.getByRole('table', { name: 'Attendance' })
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Participant', 'Status', 'Joined', 'Left', 'Time in session'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows).toHaveLength(7)
    expect(rows[0]).toHaveTextContent('Priya Shah')
    expect(rows[0]).toHaveTextContent('Tutor')
    expect(rows[1]).toHaveTextContent('Admin, leads the room')
    expect(rows[2]).toHaveTextContent('Admin watching')
    expect(rows[5]).toHaveTextContent("Didn't join")
    expect(rows[5]).toHaveTextContent('-')
    expect(rows[6]).toHaveTextContent('Deleted student')
  })

  it('shows rejoins under the time in session', () => {
    render(<AttendanceList rows={ROWS} zone={ZONE} />)
    expect(screen.getAllByText('Rejoined 2 times').length).toBeGreaterThan(0)
  })

  it('draws one card per person on phones, with the times in one line', () => {
    render(<AttendanceList rows={ROWS} zone={ZONE} />)
    const list = screen.getByRole('list', { name: 'Attendance' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(7)
    expect(within(list).getByText('Did not join')).toBeInTheDocument()
    expect(within(list).getAllByText(/Joined .* · Left .* · /).length).toBe(6)
  })

  it('never uses colour alone: every chip has a dot and a word', () => {
    render(<AttendanceList rows={ROWS} zone={ZONE} />)
    for (const chip of document.querySelectorAll('[data-tone]')) {
      expect(chip.textContent?.length).toBeGreaterThan(3)
      expect(chip.querySelector('[aria-hidden="true"]')).not.toBeNull()
    }
  })

  it('says so when nobody was on the lesson', () => {
    render(<AttendanceList rows={[]} zone={ZONE} />)
    expect(screen.getByText('Nobody was on this lesson.')).toBeInTheDocument()
  })
})

describe('Expanded row panel (REC-02, REC-06)', () => {
  const panel = (props: Partial<Parameters<typeof AttendancePanelView>[0]> = {}) => render(<AttendancePanelView state={{ kind: 'ready', detail: fixtureDetail() }} zone={ZONE} lessonId="l-1" onRetry={vi.fn()} onDelete={vi.fn()} {...props} />)

  it('has the kept-until line, Open lesson and a menu with Delete recording', () => {
    const onDelete = vi.fn()
    panel({ onDelete })
    expect(screen.getByText('Kept until 30 Mar (90 days).')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open lesson →' })).toHaveAttribute('href', '/dashboard/lessons/l-1')
    fireEvent.click(screen.getByRole('button', { name: 'More for this recording' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete recording' }))
    expect(onDelete).toHaveBeenCalled()
  })

  it('has no Delete recording for agency tutors or when there is no recording', () => {
    panel({ state: { kind: 'ready', detail: fixtureDetail({ viewer: { can_delete: false, can_consent_links: false, can_change_recording_setting: false } }) } })
    expect(screen.queryByRole('button', { name: 'More for this recording' })).not.toBeInTheDocument()
    cleanup()
    panel({ state: { kind: 'ready', detail: fixtureDetail({ state: { kind: 'processing' } }) } })
    expect(screen.queryByRole('button', { name: 'More for this recording' })).not.toBeInTheDocument()
  })

  it('names who has not consented, with links for admins and plain names for tutors', () => {
    const missing = { kind: 'not_recorded_consent' as const, missing_names: ['Casey', 'Ada'] }
    panel({ state: { kind: 'ready', detail: fixtureDetail({ state: missing, missing_students: [{ id: 's-2', name: 'Casey' }, { id: 's-9', name: 'Ada' }] }) } })
    const note = screen.getByText(/Not recorded:/)
    expect(note).toHaveTextContent("Not recorded: Casey and Ada haven't consented.")
    expect(within(note).getByRole('link', { name: 'Casey' })).toHaveAttribute('href', '/dashboard/students/s-2')
    cleanup()
    panel({ state: { kind: 'ready', detail: fixtureDetail({ state: missing, missing_students: [{ id: null, name: 'Casey' }, { id: null, name: 'Ada' }], viewer: { can_delete: false, can_consent_links: false, can_change_recording_setting: false } }) } })
    expect(screen.getByText("Not recorded: Casey and Ada haven't consented.")).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Casey' })).not.toBeInTheDocument()
  })

  it('says recording is off with a Change link for admins', () => {
    panel({ state: { kind: 'ready', detail: fixtureDetail({ state: { kind: 'not_recorded_off' } }) } })
    expect(screen.getByText(/Not recorded: recording is off for your account\./)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Change' })).toHaveAttribute('href', expect.stringContaining('/dashboard/settings'))
  })

  it('says a failed recording did not save, and a deleted one when and by whom', () => {
    panel({ state: { kind: 'ready', detail: fixtureDetail({ state: { kind: 'failed' } }) } })
    expect(screen.getByText("The recording didn't save.")).toBeInTheDocument()
    cleanup()
    panel({ state: { kind: 'ready', detail: fixtureDetail({ state: { kind: 'deleted', deleted_at: '2037-03-03T10:00:00Z', reason: 'manual', deleted_by_name: 'Chidi Okafor' } }) } })
    expect(screen.getByText('Deleted by Chidi Okafor on 3 Mar.')).toBeInTheDocument()
  })

  it('has loading and error states, and the error says when you are offline', () => {
    const { rerender } = panel({ state: { kind: 'loading' } })
    expect(screen.getByRole('status', { name: 'Loading who came' })).toBeInTheDocument()
    const onRetry = vi.fn()
    rerender(<AttendancePanelView state={{ kind: 'error' }} zone={ZONE} lessonId="l-1" onRetry={onRetry} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
    rerender(<AttendancePanelView state={{ kind: 'error' }} zone={ZONE} lessonId="l-1" onRetry={onRetry} online={false} />)
    expect(screen.getByText("You're offline. Reconnect to see who came.")).toBeInTheDocument()
  })
})

describe('Session tab (LP-02)', () => {
  const tab = (detail = fixtureDetail(), props: Partial<Parameters<typeof SessionTabView>[0]> = {}) => render(<SessionTabView state={{ kind: 'ready', detail }} zone={ZONE} onRetry={vi.fn()} onWatch={vi.fn()} onDelete={vi.fn()} {...props} />)

  it('has the attendance line with the times, the length and Recorded', () => {
    tab()
    expect(screen.getByText('4:00 PM - 4:58 PM · 58 min · Recorded')).toBeInTheDocument()
    expect(sessionLine(fixtureDetail({ state: { kind: 'not_recorded_off' } }), ZONE)).toBe('4:00 PM - 4:58 PM · 58 min · Not recorded')
    expect(screen.getByRole('heading', { name: 'Attendance' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Recording' })).toBeInTheDocument()
  })

  it('offers Watch and Delete recording for a ready recording, and no transcript', () => {
    const onWatch = vi.fn()
    tab(fixtureDetail(), { onWatch })
    fireEvent.click(screen.getByRole('button', { name: /Watch/ }))
    expect(onWatch).toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Delete recording' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/transcript|Kavi/i)
  })

  it('shows every other recording state in the same words as the list', () => {
    const words: Array<[Parameters<typeof fixtureDetail>[0], RegExp]> = [
      [{ state: { kind: 'processing' } }, /Processing… Usually ready within 30 minutes/],
      [{ state: { kind: 'failed' } }, /Recording failed/],
      [{ state: { kind: 'deleted', deleted_at: '2037-03-03T10:00:00Z', reason: 'retention', deleted_by_name: null } }, /Deleted on 3 Mar after the keep period\./],
      [{ state: { kind: 'not_recorded_consent', missing_names: ['Casey'] }, missing_students: [{ id: 's-2', name: 'Casey' }] }, /Not recorded: Casey hasn't consented\./],
    ]
    for (const [over, pattern] of words) {
      cleanup()
      tab(fixtureDetail(over))
      expect(document.body.textContent).toMatch(pattern)
    }
  })

  it('says attendance fills in while the lesson runs', () => {
    tab(fixtureDetail({ state: { kind: 'running' }, rows: [], ended_at: null }))
    expect(screen.getByText('Attendance fills in as people join.')).toBeInTheDocument()
    expect(screen.getByText('The recording appears here after the lesson ends.')).toBeInTheDocument()
  })

  it('has loading and error states', () => {
    cleanup()
    render(<SessionTabView state={{ kind: 'loading' }} zone={ZONE} onRetry={vi.fn()} onWatch={vi.fn()} />)
    expect(screen.getByRole('status', { name: 'Loading the session' })).toBeInTheDocument()
    cleanup()
    render(<SessionTabView state={{ kind: 'error' }} zone={ZONE} onRetry={vi.fn()} onWatch={vi.fn()} online={false} />)
    expect(screen.getByText("You're offline. Reconnect to see this session.")).toBeInTheDocument()
  })
})
