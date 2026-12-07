import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => '/class/l-1', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/push-notifications', () => ({ enableBrowserPush: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }) }))

import type { LessonAttendance } from '@/lib/classroom-api'
import { ClassroomPreview } from '@/app/design-preview/classroom/classroom-preview'
import AdminJoinDialog from './AdminJoinDialog'
import { NoSummaryDialog, StudentLessonEnded, TutorLessonEnded } from './LessonEnded'
import PreEntry from './PreEntry'
import ReportConcern from './ReportConcern'
import StudentWaiting from './StudentWaiting'

afterEach(cleanup)
beforeEach(() => {
  window.localStorage.clear()
  // Wide screen: the tools dock beside the room, so they are in the page without opening a sheet.
  window.matchMedia = ((query: string) => ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia
})

type Role = 'independent' | 'admin' | 'tutor' | 'student'
const view = (state: string, role: Role = 'tutor') => render(<ClassroomPreview role={role} state={state} />)

/** Things that are built later, or hidden, must leave nothing in the page (FEAT-004). */
const HIDDEN = [/Let \w+ know/, /Quick check/i, /Set homework/i, /Add a device/i, /Export CSV/i, /Test your microphone/i, /device check/i, /Running late/, /Can't make it/i, /Need another time/i]
const noHidden = () => { for (const pattern of HIDDEN) expect(document.body.textContent).not.toMatch(pattern) }
const noBanned = () => { expect(document.body.textContent).not.toMatch(/\u2014|\b(learner|live class|observer|waiting room)\b/i) }

describe('CR-01 pre-entry', () => {
  it('ready: Start lesson, Enter without starting, the join line and the recording line', () => {
    view('cr-01')
    expect(screen.getByRole('heading', { name: /Start your .* lesson/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start lesson' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enter without starting a lesson' })).toBeInTheDocument()
    expect(screen.getByText('Students can join once you start.')).toBeInTheDocument()
    expect(screen.getByText('This lesson will be recorded.')).toBeInTheDocument()
    noHidden(); noBanned()
  })
  it('names who has not consented and explains why', () => {
    view('cr-01-consent')
    expect(screen.getByText("This lesson won't be recorded: Casey hasn't consented.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Why?' }))
    expect(screen.getByText(/Lessons are recorded only when every student has recording consent/)).toBeInTheDocument()
  })
  it('shows no recording line when recording is off', () => {
    view('cr-01-no-recording')
    expect(screen.queryByText(/recorded/)).toBeNull()
  })
  it('says when students can join, with no waking state anywhere', () => {
    view('cr-01-opens-later')
    expect(screen.getByText(/Students can join from .*, or as soon as you start\./)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/Getting your classroom ready|wake/i)
  })
  it.each([
    ['cr-01-loading', 'Loading the classroom…'],
    ['cr-01-offline', "You're offline"],
    ['cr-01-unavailable', "We can't open the classroom right now."],
    ['cr-01-not-found', "We can't find this lesson."],
    ['cr-01-ended', 'This lesson has ended.'],
    ['cr-01-cancelled', 'This lesson was cancelled.'],
  ])('%s', (state, text) => {
    view(state)
    expect(screen.getByText(text)).toBeInTheDocument()
    noBanned()
  })
  it('unavailable offers Try again and Contact support', () => {
    view('cr-01-unavailable')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Contact support' })).toBeInTheDocument()
  })
  it('after an automatic end offers Restart this lesson (CR-06)', () => {
    view('cr-01-auto-ended')
    expect(screen.getByText(/This lesson ended at .* because everyone had left\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Restart this lesson' })).toBeInTheDocument()
    expect(screen.getByText('Restarting carries on the same lesson. Attendance and the recording continue.')).toBeInTheDocument()
  })
  it('calls the start and enter handlers, and disables both while busy', () => {
    const onStart = vi.fn(); const onEnter = vi.fn()
    const { rerender } = render(<PreEntry lessonId="l-1" lesson={{ title: 'T', startsAt: '2037-03-02T16:00:00Z', endsAt: null, timezone: 'UTC' }} view={{ kind: 'ready', joinFrom: null, recording: null, canStart: true }} onStart={onStart} onEnter={onEnter} />)
    fireEvent.click(screen.getByRole('button', { name: 'Start lesson' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enter without starting a lesson' }))
    expect(onStart).toHaveBeenCalled(); expect(onEnter).toHaveBeenCalled()
    rerender(<PreEntry lessonId="l-1" lesson={null} view={{ kind: 'ready', joinFrom: null, recording: null, canStart: true }} busy="start" error="We couldn't start the lesson." />)
    expect(screen.getByRole('button', { name: 'Enter without starting a lesson' })).toBeDisabled()
    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't start the lesson.")
  })
})

describe('CR-02 student waiting', () => {
  it.each([
    ['cr-02', "Michael hasn't started yet."],
    ['cr-02-late', /Michael is running late\. We've let them know you're waiting\./],
    ['cr-02-opens-later', /The classroom opens at/],
    ['cr-02-loading', 'Opening your lesson…'],
    ['cr-02-offline', "You're offline"],
    ['cr-02-error', /We can't open your lesson right now/],
    ['cr-02-link-replaced', 'This link was replaced. Ask your tutor for the new one.'],
    ['cr-02-elsewhere', "You're already in this lesson on another device."],
    ['cr-02-going-in', /Your lesson has started/],
    ['cr-02-left', 'You left the lesson.'],
    ['cr-02-ended', 'This lesson has ended.'],
    ['cr-02-cancelled', 'This lesson was cancelled.'],
    ['cr-02-sign-in', 'Sign in to join this lesson.'],
  ])('%s', (state, text) => {
    view(state, 'student')
    expect(screen.getByText(text as string | RegExp)).toBeInTheDocument()
    noHidden(); noBanned()
  })
  it('says the lesson will be recorded, and offers Add to calendar before the classroom opens', () => {
    view('cr-02-opens-later', 'student')
    expect(screen.getByText('This lesson will be recorded.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute('href', expect.stringContaining('text/calendar'))
  })
  it('Join here instead and Cancel call back', () => {
    const join = vi.fn(); const cancel = vi.fn()
    render(<StudentWaiting lesson={null} view={{ kind: 'open_elsewhere' }} onJoinHere={join} onCancel={cancel} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join here instead' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(join).toHaveBeenCalled(); expect(cancel).toHaveBeenCalled()
  })
  it('a personal link has no dashboard link', () => {
    render(<StudentWaiting lesson={null} view={{ kind: 'waiting', runningLate: false }} dashboardHref={null} />)
    expect(screen.queryByRole('link', { name: 'Back to my dashboard' })).toBeNull()
  })
})

describe('CR-03 Lesson tools', () => {
  it('independent tutor, not started: Start, shortcuts, objectives, students, no hidden features', () => {
    view('cr-03', 'independent')
    expect(screen.getByText('No lesson running.')).toBeInTheDocument()
    expect(screen.getByText('Start the lesson to let students in.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument()
    for (const name of ['Lesson plan', 'Last lesson', 'Notes']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    expect(screen.getByText('Factorise a quadratic with a leading 1')).toBeInTheDocument()
    expect(screen.getByText('Alex Thompson')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Copy link' }).length).toBe(2)
    expect(screen.getAllByRole('link', { name: /WhatsApp/ }).length).toBe(1)
    expect(screen.queryByRole('button', { name: /Remind/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'End lesson' })).toBeNull()
    noHidden(); noBanned()
  })
  it('running: Running, Recording, Remind, End lesson confirms inline', () => {
    view('cr-03-running')
    expect(screen.getByText(/Running · \d+ min/)).toBeInTheDocument()
    expect(screen.getByText('Recording')).toBeInTheDocument()
    expect(screen.getByText('In the lesson')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Remind/ })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'End lesson' }))
    expect(screen.getByText('End the lesson for everyone? Students leave the classroom and the recording stops.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText(/End the lesson for everyone/)).toBeNull()
  })
  it('says who has not consented', () => {
    view('cr-03-consent')
    expect(screen.getByText("Not recording: Casey hasn't consented.")).toBeInTheDocument()
  })
  it('shows a link opened on another device with Get a new link', () => {
    view('cr-03-elsewhere')
    expect(screen.getByText(/Casey's link was just opened on another device\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Get a new link' })).toBeInTheDocument()
  })
  it('shows an admin in the room', () => {
    view('cr-03-admin-present')
    expect(screen.getByText('Chidi is watching.')).toBeInTheDocument()
  })
  it('agency admin leading gets the full tools', () => {
    view('cr-03-admin-lead', 'admin')
    expect(screen.getByRole('button', { name: 'End lesson' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lead the room' })).toBeNull()
  })
  it('agency admin watching is read-only: no End lesson, Remind, ticking or notes editing', () => {
    view('cr-03-admin-watch', 'admin')
    expect(screen.getByText(/You're watching\./)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lead the room' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'End lesson' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Remind/ })).toBeNull()
    for (const box of screen.getAllByRole('checkbox')) expect(box).toBeDisabled()
    expect(screen.queryByRole('link', { name: /Add one/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }))
    expect(screen.getByRole('textbox', { name: 'Lesson notes' })).toHaveAttribute('readonly')
  })
  it('does not show the welcome or alerts tip to a watching admin', () => {
    render(<ClassroomPreview role="admin" state="cr-03-admin-watch" />)
    expect(screen.queryByText('Welcome to your classroom')).toBeNull()
    expect(screen.queryByText('Turn on alerts')).toBeNull()
  })
  it('first visit welcome opens with Got it, and Back-closable dialog role', () => {
    view('cr-03-welcome')
    expect(screen.getByRole('dialog', { name: 'Welcome to your classroom' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(window.localStorage.getItem('kanvise.classroom.welcomed')).toBe('1')
  })
  it('alerts tip: Turn on alerts and Not now', () => {
    view('cr-03-alerts')
    expect(screen.getByText('Get an alert when a student is waiting, even in another tab.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByText('Turn on alerts')).toBeNull()
    expect(window.localStorage.getItem('kanvise.classroom.alerts')).toBe('later')
  })
  it('collapse hides the panel and a tab brings it back', () => {
    view('cr-03-running')
    fireEvent.click(screen.getByRole('button', { name: 'Hide Lesson tools' }))
    expect(document.querySelector('[role="complementary"]')).toHaveAttribute('hidden')
    fireEvent.click(screen.getByRole('button', { name: 'Show Lesson tools' }))
    expect(document.querySelector('[role="complementary"]')).not.toHaveAttribute('hidden')
  })
  it.each([
    ['cr-03-loading', /Loading the lesson…/],
    ['cr-03-error', /We couldn't load this lesson\./],
    ['cr-03-offline', /You're offline\. What you see here may be out of date\./],
    ['cr-03-empty', 'No objectives for this lesson.'],
  ])('%s', (state, text) => {
    view(state, 'independent')
    expect(screen.getAllByText(text as string | RegExp).length).toBeGreaterThan(0)
    noHidden()
  })
  it('empty students and objectives each say so', () => {
    view('cr-03-empty', 'independent')
    expect(screen.getByText('No students on this lesson yet.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add one' })).toBeInTheDocument()
  })
  it.each([
    ['cr-03-notes', 'Notes', /Only you, your admins and the course's tutors can see these\. Students never do\./],
    ['cr-03-notes-saved', 'Notes', 'Saved'],
    ['cr-03-notes-offline', 'Notes', /You're offline\. Your note will save when you're back\./],
    ['cr-03-notes-error', 'Notes', "We couldn't save your note."],
    ['cr-03-plan', 'Lesson plan', 'Factorising quadratics'],
    ['cr-03-plan-empty', 'Lesson plan', 'No lesson plan for this lesson.'],
    ['cr-03-last', 'Last lesson', /Still mixing up signs/],
    ['cr-03-last-empty', 'Last lesson', 'There is no earlier lesson on this course yet.'],
    ['cr-03-last-no-summary', 'Last lesson', 'There is no summary for that lesson yet.'],
    ['cr-03-last-loading', 'Last lesson', 'Loading the last lesson…'],
    ['cr-03-last-error', 'Last lesson', /We couldn't load the last lesson\./],
  ])('%s opens the %s panel with a back arrow', (state, title, text) => {
    view(state)
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    expect(screen.getAllByText(text as string | RegExp).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Back to Lesson tools' }))
    expect(screen.getByRole('heading', { name: 'Lesson tools' })).toBeInTheDocument()
  })
  it('notes use the placeholder from the spec', () => {
    view('cr-03-notes')
    expect(screen.getByRole('textbox', { name: 'Lesson notes' })).toHaveAttribute('placeholder', 'e.g. Elimination method, Q1-6. Good on setting up equations. Mixed up signs on Q3 and Q5.')
  })
})

describe('CR-13 Report a concern', () => {
  it('agency: admins and support, admins first', () => {
    view('cr-13', 'tutor')
    expect(screen.getByRole('radio', { name: "Your agency's admins" })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Kanvise support' })).toBeInTheDocument()
    expect(screen.getByText('If someone is in danger now, call your local emergency number first.')).toBeInTheDocument()
  })
  it('independent tutor: Kanvise support only', () => {
    view('cr-13', 'independent')
    expect(screen.queryByRole('radio', { name: "Your agency's admins" })).toBeNull()
    expect(screen.getByRole('radio', { name: 'Kanvise support' })).toBeChecked()
  })
  it('needs words, sends once, and shows a safe error when it fails', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('Please wait a moment before sending another.')).mockResolvedValue({})
    const close = vi.fn()
    render(<ReportConcern toAdmins send={send} onClose={close} />)
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText(/What happened/), { target: { value: 'Something worrying.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Please wait a moment before sending another.')
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
    await waitFor(() => expect(close).toHaveBeenCalled())
    expect(send).toHaveBeenLastCalledWith({ what_happened: 'Something worrying.', send_to: 'admins' })
  })
})

describe('CR-04 and CR-05 students in the room', () => {
  it('the bar has the topic, Recording, Report a concern and Leave lesson, and no tools', () => {
    view('cr-04', 'student')
    expect(screen.getByText('Quadratic equations')).toBeInTheDocument()
    expect(screen.getByText('Recording')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Report a concern' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Leave lesson' })).toBeInTheDocument()
    expect(screen.queryByText('Lesson tools')).toBeNull()
    noHidden()
  })
  it('names a watching admin, and drops the Recording dot when not recorded', () => {
    view('cr-04-admin', 'student')
    expect(screen.getByText('Chidi (admin) is watching')).toBeInTheDocument()
    cleanup(); view('cr-04-consent', 'student')
    expect(screen.queryByText('Recording')).toBeNull()
  })
  it('reconnecting and back banners', () => {
    view('cr-05')
    expect(screen.getByRole('status')).toHaveTextContent('Reconnecting…')
    cleanup(); view('cr-05-back')
    expect(screen.getByRole('status')).toHaveTextContent("You're back.")
  })
})

describe('CR-07, CR-08 and SM-07', () => {
  it('tutor: who came, Write lesson summary, Back to dashboard and No summary needed', () => {
    view('cr-07')
    expect(screen.getByRole('link', { name: 'Write lesson summary' })).toHaveAttribute('href', '/dashboard/lessons/l-1/summary')
    expect(screen.getByText('Write your lesson summary so Casey and Sam know what to work on.')).toBeInTheDocument()
    expect(screen.getByText(/Lesson ended · 58 minutes\./)).toBeInTheDocument()
    expect(screen.getByText('Casey · 56 min')).toBeInTheDocument()
    expect(screen.getByText('Sam · 41 min (joined late)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to dashboard' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No summary needed' })).toBeInTheDocument()
    noHidden(); noBanned()
  })
  it.each([
    ['cr-07-nobody', 'Nobody came to this lesson.'],
    ['cr-07-loading', 'Loading…'],
    ['cr-07-error', "We couldn't load who came."],
    ['cr-07-complete', /Complete\. This lesson was closed without a summary\./],
  ])('%s', (state, text) => {
    view(state)
    expect(screen.getByText(text as string | RegExp)).toBeInTheDocument()
  })
  it('the SM-07 dialog closes the lesson with a reason, then shows Complete', async () => {
    const onClose = vi.fn().mockResolvedValue(undefined)
    render(<TutorLessonEnded lessonId="l-1" view={{ kind: 'ready', attendance: { rows: [], people: { kind: 'all_joined', count: 0 }, missing_consent: null }, durationSeconds: 600, closed: false, recorded: false }} onClose={onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'No summary needed' }))
    expect(screen.getByRole('dialog', { name: 'Close this lesson without a summary?' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Trial lesson' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close lesson' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledWith({ reason: 'trial', note: null }))
    expect(await screen.findByText(/Complete\. This lesson was closed without a summary\./)).toBeInTheDocument()
  })
  it('SM-06: when nobody came, offers Mark as missed, Schedule a replacement and Write a summary anyway', async () => {
    const onMissed = vi.fn().mockResolvedValue(undefined)
    const rows = [{ person_id: 's-1', name: 'Casey Davis', role: 'student', status: 'absent', first_joined_at: null, seconds_connected: 0 }]
    render(<TutorLessonEnded lessonId="l-1" view={{ kind: 'ready', attendance: { rows, people: { kind: 'all_joined', count: 0 }, missing_consent: null } as unknown as LessonAttendance, durationSeconds: 600, closed: false, recorded: false }} onClose={vi.fn()} onMissed={onMissed} />)
    expect(screen.getByText("Casey didn't join this lesson.")).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Write lesson summary' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Schedule a replacement' })).toHaveAttribute('href', '/dashboard/lessons?new=1')
    expect(screen.getByRole('link', { name: 'Write a summary anyway' })).toHaveAttribute('href', '/dashboard/lessons/l-1/summary')
    fireEvent.click(screen.getByRole('button', { name: 'Mark as missed' }))
    const dialog = screen.getByRole('dialog', { name: 'Mark this lesson as missed?' })
    expect(within(dialog).getByRole('checkbox', { name: 'Let Casey know' })).not.toBeChecked()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as missed' }))
    await waitFor(() => expect(onMissed).toHaveBeenCalledWith(false))
    expect(await screen.findByText('Marked as missed. It has no summary.')).toBeInTheDocument()
  })
  it('SM-06: Let Casey know is sent only when ticked, and a failure is said in the dialog', async () => {
    const onMissed = vi.fn().mockRejectedValueOnce(new Error('Somebody joined this lesson, so it cannot be marked missed.')).mockResolvedValue(undefined)
    const rows = [{ person_id: 's-1', name: 'Casey Davis', role: 'student', status: 'absent', first_joined_at: null, seconds_connected: 0 }]
    render(<TutorLessonEnded lessonId="l-1" view={{ kind: 'ready', attendance: { rows, people: { kind: 'all_joined', count: 0 }, missing_consent: null } as unknown as LessonAttendance, durationSeconds: 600, closed: false, recorded: false }} onClose={vi.fn()} onMissed={onMissed} />)
    fireEvent.click(screen.getByRole('button', { name: 'Mark as missed' }))
    const dialog = screen.getByRole('dialog', { name: 'Mark this lesson as missed?' })
    fireEvent.click(within(dialog).getByRole('checkbox', { name: 'Let Casey know' }))
    fireEvent.click(within(dialog).getByRole('button', { name: 'Mark as missed' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Somebody joined this lesson')
    expect(onMissed).toHaveBeenCalledWith(true)
  })
  it('shows a plain error in the dialog when closing fails', async () => {
    render(<NoSummaryDialog onCancel={vi.fn()} onConfirm={vi.fn().mockRejectedValue(new Error('This lesson is not ready to close.'))} />)
    fireEvent.click(screen.getByRole('button', { name: 'Close lesson' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This lesson is not ready to close.')
  })
  it('student: the end of the lesson, no homework line', () => {
    view('cr-08', 'student')
    expect(screen.getByText("That's the end of the lesson.")).toBeInTheDocument()
    expect(screen.getByText(/Michael will write a lesson summary/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Back to my dashboard' })).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/New homework/)
  })
  it('StudentLessonEnded without a tutor name', () => {
    render(<StudentLessonEnded tutorName={null} dashboardHref={null} />)
    expect(screen.getByText(/Your tutor will write a lesson summary/)).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('CR-09 Join as an admin?', () => {
  it('shows one Join as admin button and no Watch option', () => {
    view('cr-09', 'admin')
    expect(screen.getByRole('dialog', { name: 'Join as an admin?' })).toBeInTheDocument()
    expect(screen.getByText("You're joining as an admin, not as this lesson's tutor, so your attendance won't count toward the tutor's.")).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Join as admin' })).toHaveLength(1)
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(screen.queryByRole('radio')).toBeNull()
    expect(document.body.textContent).not.toMatch(/Watch|observer/i)
  })
  it('joins as Lead', () => {
    const join = vi.fn()
    render(<AdminJoinDialog tutorName="Michael" tutorInRoom onJoin={join} onCancel={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Join as admin' }))
    expect(join).toHaveBeenCalledWith('lead')
  })
})

describe('design preview', () => {
  it('every documented state renders', () => {
    const ids = ['cr-01', 'cr-02', 'cr-03', 'cr-04', 'cr-05', 'cr-07', 'cr-08', 'cr-09', 'cr-13']
    for (const id of ids) { const { unmount } = view(id, 'student'); expect(document.body.textContent).not.toContain('Unknown state'); unmount() }
  })
  it('an unknown state says so', () => {
    view('nope')
    act(() => undefined)
    expect(screen.getByText(/Unknown state/)).toBeInTheDocument()
  })
})
