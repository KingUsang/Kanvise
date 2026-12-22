import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  api: {} as Record<string, any>,
  fetchLesson: vi.fn(),
  saveNotes: vi.fn(),
  enter: vi.fn(),
  search: '',
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => '/class/l-1', useSearchParams: () => new URLSearchParams(m.search) }))
vi.mock('@supabase/ssr', () => ({ createBrowserClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }) }))
vi.mock('@/lib/authenticated-fetch', () => ({ accountScopedFetch: (...args: unknown[]) => m.enter(...args) }))
vi.mock('@/lib/account-preference', () => ({ accountContextHeaders: () => ({}) }))
vi.mock('@/lib/classroom-api', async (original) => {
  const real = await original<typeof import('@/lib/classroom-api')>()
  return new Proxy(real, { get: (target, key: string) => m.api[key] ?? (target as any)[key] })
})
vi.mock('@/lib/lessons-api', () => ({ fetchLesson: (...a: unknown[]) => m.fetchLesson(...a), saveLessonNotes: (...a: unknown[]) => m.saveNotes(...a) }))
vi.mock('./PlugNmeetClassroom', () => ({
  default: (props: any) => <div data-testid="room" data-host={String(props.isHost)}>{props.tools}{props.studentBar ? <p>student bar</p> : null}</div>,
}))
vi.mock('@/lib/push-notifications', () => ({ enableBrowserPush: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: { access_token: 't' } } }) } }) }))

import { ApiRequestError } from '@/lib/api-request'
import ClassroomEntry from './ClassroomEntry'
import { useLessonTools } from './useLessonTools'

const lesson = {
  id: 'l-1', title: 'Quadratics', scheduled_at: '2037-03-02T16:00:00Z', ends_at: '2037-03-02T17:00:00Z', timezone: 'UTC', tutor: { id: 't', first_name: 'Michael', last_name: 'C' },
  students: { count: 0, items: [] }, objectives: [], notes: { body: '', updated_at: null, updated_by: null }, topic: null,
}
const room = { provider: 'plugnmeet', join_token: 'j', server_url: 'https://pnm.example', client_files: { css_files: [], js_files: [] }, class_title: 'Quadratics', course_name: null }
const staffState = (over: Record<string, unknown> = {}) => ({
  state: 'ready', students_can_join_from: '2037-03-02T15:45:00Z', recording: { decision: 'recorded', missing_names: [], message: 'x' }, waiting: [], admin_mode: null, viewer: 'tutor', concern_to_admins: true, lesson_started_at: null, lesson_ended_at: null, ...over,
})
const ok = (data: unknown, status = 200) => ({ status, ok: status < 300, json: async () => ({ data }) })

beforeEach(() => {
  vi.clearAllMocks()
  m.search = ''
  window.localStorage.clear()
  window.localStorage.setItem('kanvise.classroom.welcomed', '1')
  window.localStorage.setItem('kanvise.classroom.alerts', 'later')
  m.api = {
    fetchClassroomState: vi.fn(async () => staffState()), fetchClassroomAttendance: vi.fn(async () => ({ rows: [], people: { kind: 'all_joined', count: 0 }, missing_consent: null })),
    fetchClassroomLinks: vi.fn(async () => ({ items: [] })), startLesson: vi.fn(async () => ({})), chooseAdminMode: vi.fn(async (_id: string, mode: string) => ({ mode })),
    restartLesson: vi.fn(async () => ({})), fetchStudentState: vi.fn(), sendConcern: vi.fn(),
    fetchObjectiveTicks: vi.fn(async () => ({ objective_ids: [] })), saveObjectiveTicks: vi.fn(async () => ({ count: 0 })),
  }
  m.fetchLesson.mockResolvedValue(lesson)
  m.enter.mockResolvedValue(ok(room))
  window.matchMedia = ((q: string) => ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined })) as unknown as typeof window.matchMedia
})
afterEach(cleanup)

const open = () => render(<ClassroomEntry classId="l-1" classTitle="Your live class" courseName={null} />)

describe('ClassroomEntry by role', () => {
  it('independent or agency tutor: Start lesson opens the room, then starts the lesson, with tools', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Start lesson' }))
    expect(await screen.findByTestId('room')).toHaveAttribute('data-host', 'true')
    expect(m.api.startLesson).toHaveBeenCalledWith('l-1')
    expect(m.enter.mock.calls[0][0]).toMatch(/\/live-classes\/l-1\/enter$/)
    expect(await screen.findByText('Lesson tools')).toBeInTheDocument()
  })
  it('once the classroom is open, joining goes straight in and starts the lesson', async () => {
    m.api.fetchClassroomState = vi.fn(async () => staffState({ students_can_join_from: null }))
    open()
    await screen.findByTestId('room')
    expect(m.api.startLesson).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: 'Start lesson' })).toBeNull()
  })
  it('when going straight in fails, it shows why and does not try again by itself', async () => {
    m.api.fetchClassroomState = vi.fn(async () => staffState({ students_can_join_from: null }))
    m.api.startLesson = vi.fn(async () => { throw new ApiRequestError(409, 'Open the classroom first, then start the lesson.') })
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Open the classroom first')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)) })
    expect(m.api.startLesson).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Start lesson' })).toBeInTheDocument()
  })
  it('a lesson already running goes straight in', async () => {
    m.api.fetchClassroomState = vi.fn(async () => staffState({ state: 'running', lesson_started_at: new Date().toISOString() }))
    open()
    await screen.findByTestId('room')
    expect(screen.queryByRole('button', { name: 'Start lesson' })).toBeNull()
  })
  it('back from the room (?left=1): asks before going in again, and Rejoin goes back into a running lesson', async () => {
    m.search = 'left=1'
    m.api.fetchClassroomState = vi.fn(async () => staffState({ state: 'running', lesson_started_at: new Date().toISOString() }))
    open()
    expect(await screen.findByRole('heading', { name: "You're out of the classroom" })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open the lesson' })).toHaveAttribute('href', '/dashboard/lessons/l-1')
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)) })
    expect(screen.queryByTestId('room')).not.toBeInTheDocument()
    expect(m.enter).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Rejoin' }))
    expect(await screen.findByTestId('room')).toBeInTheDocument()
  })

  it('back from the room (?left=1) on a lesson link: goes back to that link, which needs no account', async () => {
    m.search = 'left=1'
    window.sessionStorage.setItem('kanvise.left-link.l-1', 'T'.repeat(43))
    const replace = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, replace } })
    try {
      open()
      await waitFor(() => expect(replace).toHaveBeenCalledWith(`/join/lesson/${'T'.repeat(43)}?left=1`))
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
      window.sessionStorage.clear()
    }
  })
  it('back from the room (?left=1) signed out: shows why instead of Loading lesson… for good', async () => {
    m.search = 'left=1'
    m.api.fetchClassroomState = vi.fn(async () => { throw new ApiRequestError(401, 'Your session has ended. Please sign in again.') })
    open()
    await waitFor(() => expect(m.api.fetchClassroomState).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText('Loading lesson…')).toBeNull())
  })
  it('shows a start error and stays on the card', async () => {
    m.api.startLesson = vi.fn(async () => { throw new ApiRequestError(409, 'Open the classroom first, then start the lesson.') })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Start lesson' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Open the classroom first')
    expect(screen.queryByTestId('room')).toBeNull()
  })
  it('when the server closes the room because consent changed, the tutor goes back to the pre-entry screen with the reason', async () => {
    m.api.startLesson = vi.fn(async () => { throw new ApiRequestError(409, 'A student\'s recording consent changed, so the classroom was closed.', { code: 'RECORDING_CHANGED' }) })
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Start lesson' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('recording consent changed')
    expect(screen.queryByTestId('room')).toBeNull()
    expect(screen.getByRole('button', { name: 'Start lesson' })).toBeInTheDocument()
  })
  it('after an automatic end, Restart this lesson calls restart and looks again', async () => {
    m.api.fetchClassroomState = vi.fn().mockResolvedValueOnce(staffState({ state: 'ended_automatically', ended_at: '2037-03-02T16:42:00Z', restart_until: '2037-03-02T17:42:00Z' })).mockResolvedValue(staffState())
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Restart this lesson' }))
    await waitFor(() => expect(m.api.restartLesson).toHaveBeenCalledWith('l-1'))
    expect(await screen.findByRole('button', { name: 'Start lesson' })).toBeInTheDocument()
  })
  it('shows Unavailable with Try again when the state cannot load, and Offline with no connection', async () => {
    m.api.fetchClassroomState = vi.fn(async () => { throw new ApiRequestError(503, 'x') })
    open()
    expect(await screen.findByText("We can't open the classroom right now.")).toBeInTheDocument()
    cleanup()
    m.api.fetchClassroomState = vi.fn(async () => { throw new ApiRequestError(404, 'x') })
    open()
    expect(await screen.findByText("We can't find this lesson.")).toBeInTheDocument()
    cleanup()
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    open()
    expect(await screen.findByText("You're offline")).toBeInTheDocument()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
  })
  it('agency admin: asked Join as an admin?, Lead enters with takeover and gets the tools', async () => {
    m.api.fetchClassroomState = vi.fn(async () => staffState({ viewer: 'admin', admin_mode: null }))
    open()
    expect(await screen.findByRole('dialog', { name: 'Join as an admin?' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /^Watch/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Join as admin' }))
    await waitFor(() => expect(m.api.chooseAdminMode).toHaveBeenCalledWith('l-1', 'lead'))
    expect(await screen.findByRole('button', { name: 'Start lesson' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Start lesson' }))
    await screen.findByTestId('room')
    expect(m.enter.mock.calls[0][0]).toMatch(/enter\?takeover=1$/)
  })
  it('a saved Watch choice goes straight in on reload', async () => {
    m.api.fetchClassroomState = vi.fn(async () => staffState({ viewer: 'admin', admin_mode: 'watch', state: 'running', lesson_started_at: new Date().toISOString() }))
    open()
    await screen.findByTestId('room')
    expect(screen.queryByRole('dialog', { name: 'Join as an admin?' })).toBeNull()
    expect(await screen.findByRole('button', { name: 'Lead the room' })).toBeInTheDocument()
  })
  it('student: waits for the tutor, then goes in with the student bar and no tools', async () => {
    m.api.fetchClassroomState = vi.fn(async () => { throw new ApiRequestError(403, 'no') })
    const waiting = { role: 'student', state: 'waiting', running_late: false, title: 'Quadratics', scheduled_at: '2037-03-02T16:00:00Z', timezone: 'UTC', tutor_first_name: 'Michael', first_name: 'Casey', recording: true, concern_to_admins: false, admins: [] }
    m.api.fetchStudentState = vi.fn().mockResolvedValueOnce(waiting).mockResolvedValue({ ...waiting, state: 'go_in' })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    open()
    expect(await screen.findByText("Michael hasn't started yet.")).toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(5_100) })
    expect(await screen.findByText('student bar')).toBeInTheDocument()
    expect(screen.getByTestId('room')).toHaveAttribute('data-host', 'false')
    expect(screen.queryByText('Lesson tools')).toBeNull()
    vi.useRealTimers()
  })
  it('student: a lesson that has ended shows the end screen', async () => {
    m.api.fetchClassroomState = vi.fn(async () => { throw new ApiRequestError(403, 'no') })
    m.api.fetchStudentState = vi.fn(async () => ({ role: 'student', state: 'ended', tutor_first_name: 'Michael', title: 'Q', scheduled_at: '2037-03-02T16:00:00Z', timezone: 'UTC', recording: false, concern_to_admins: false, admins: [] }))
    open()
    expect(await screen.findByText("That's the end of the lesson.")).toBeInTheDocument()
  })
  it('student: a lesson that opens later shows the time', async () => {
    m.api.fetchClassroomState = vi.fn(async () => { throw new ApiRequestError(403, 'no') })
    m.api.fetchStudentState = vi.fn(async () => ({ role: 'student', state: 'opens_later', opens_at: '2037-03-02T15:45:00Z', starts_at: '2037-03-02T16:00:00Z', tutor_first_name: 'Michael', title: 'Q', scheduled_at: '2037-03-02T16:00:00Z', timezone: 'UTC', recording: false, concern_to_admins: false, admins: [] }))
    open()
    expect(await screen.findByText(/The classroom opens at 3:45 PM/)).toBeInTheDocument()
  })
})

describe('End lesson from the tools', () => {
  it('ends the lesson and shows who came, then SM-07 closes it', async () => {
    m.api.fetchClassroomState = vi.fn(async () => staffState({ state: 'running', lesson_started_at: new Date().toISOString() }))
    m.api.endLesson = vi.fn(async () => ({ ending: true }))
    m.api.closeWithoutSummary = vi.fn(async () => ({}))
    open()
    await screen.findByTestId('room')
    fireEvent.click(await screen.findByRole('button', { name: 'End lesson' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'End lesson' })[0])
    expect(await screen.findByText(/Lesson ended/)).toBeInTheDocument()
    fireEvent.click(await screen.findByRole('button', { name: 'No summary needed' }))
    fireEvent.click(screen.getByRole('button', { name: 'Close lesson' }))
    await waitFor(() => expect(m.api.closeWithoutSummary).toHaveBeenCalledWith('l-1', { reason: null, note: null }))
  })
})

describe('notes autosave', () => {
  it('saves once after typing stops, shows Saved, and keeps text offline until the connection returns', async () => {
    vi.useFakeTimers()
    m.saveNotes.mockResolvedValue({ updated_at: 'now' })
    m.api.fetchClassroomState = vi.fn(async () => staffState())
    const { result } = renderHook(() => useLessonTools({ classId: 'l-1', role: 'tutor', enabled: true }))
    await act(async () => { await vi.advanceTimersByTimeAsync(10) })
    act(() => { result.current.notes.set('E'); result.current.notes.set('Elim') })
    expect(m.saveNotes).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(900) })
    expect(m.saveNotes).toHaveBeenCalledTimes(1)
    expect(m.saveNotes).toHaveBeenCalledWith('l-1', 'Elim')
    expect(result.current.notes.status).toBe('saved')
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    act(() => { result.current.notes.set('Elim, Q1') })
    await act(async () => { await vi.advanceTimersByTimeAsync(900) })
    expect(result.current.notes.status).toBe('offline')
    expect(m.saveNotes).toHaveBeenCalledTimes(1)
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    await act(async () => { window.dispatchEvent(new Event('online')); await vi.advanceTimersByTimeAsync(50) })
    expect(m.saveNotes).toHaveBeenLastCalledWith('l-1', 'Elim, Q1')
    vi.useRealTimers()
  })
  it('keeps the objectives ticked in the lesson on the server, so the summary can start from them (08 SM-01)', async () => {
    const { result } = renderHook(() => useLessonTools({ classId: 'l-1', role: 'tutor', enabled: true }))
    act(() => result.current.toggleTick('o-1'))
    expect([...result.current.ticks]).toEqual(['o-1'])
    expect(m.api.saveObjectiveTicks).toHaveBeenCalledWith('l-1', ['o-1'])
    act(() => result.current.toggleTick('o-1'))
    expect(m.api.saveObjectiveTicks).toHaveBeenLastCalledWith('l-1', [])
  })
  it('fills the ticks from the server when this browser has none, and keeps working if the server copy cannot be read', async () => {
    m.api.fetchObjectiveTicks = vi.fn(async () => ({ objective_ids: ['o-2'] }))
    const first = renderHook(() => useLessonTools({ classId: 'l-1', role: 'tutor', enabled: true }))
    await waitFor(() => expect([...first.result.current.ticks]).toEqual(['o-2']))
    cleanup()
    window.localStorage.clear()
    m.api.fetchObjectiveTicks = vi.fn(async () => { throw new Error('offline') })
    const second = renderHook(() => useLessonTools({ classId: 'l-1', role: 'tutor', enabled: true }))
    act(() => second.result.current.toggleTick('o-3'))
    expect([...second.result.current.ticks]).toEqual(['o-3'])
  })
  it('a watching admin cannot change notes', async () => {
    const { result } = renderHook(() => useLessonTools({ classId: 'l-1', role: 'watch', enabled: false }))
    act(() => result.current.notes.set('x'))
    expect(result.current.notes.text).toBe('')
    act(() => result.current.toggleTick('o-1'))
    expect(result.current.ticks.size).toBe(0)
  })
})
