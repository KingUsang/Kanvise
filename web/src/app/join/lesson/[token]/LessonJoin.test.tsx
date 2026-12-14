import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ api: {} as Record<string, any>, identify: vi.fn() }))
vi.mock('@/lib/analytics/posthog-client', async (original) => ({ ...(await original<typeof import('@/lib/analytics/posthog-client')>()), identifyLinkVisitor: m.identify }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock('@/lib/classroom-api', async (original) => {
  const real = await original<typeof import('@/lib/classroom-api')>()
  return new Proxy(real, { get: (target, key: string) => m.api[key] ?? (target as any)[key] })
})
vi.mock('@/app/class/[id]/PlugNmeetClassroom', () => ({ default: (p: any) => <div data-testid="room">{p.studentBar ? 'student bar' : ''}<button type="button" onClick={p.onLeft}>leave</button></div> }))

import { ApiRequestError } from '@/lib/api-request'
import LessonJoin from './LessonJoin'

const TOKEN = 'a'.repeat(43)
const base = { role: 'student', title: 'Quadratics', scheduled_at: '2037-03-02T16:00:00Z', timezone: 'UTC', tutor_first_name: 'Michael', first_name: 'Casey', recording: false, concern_to_admins: false, admins: [] }
const roomToken = { join_token: 'j', server_url: 'https://pnm.example', client_files: { css_files: [], js_files: [] }, class_title: 'Quadratics', course_name: null }

beforeEach(() => {
  vi.clearAllMocks()
  m.api = { fetchLinkState: vi.fn(async () => ({ ...base, state: 'waiting', running_late: false })), sendWaiting: vi.fn(async () => ({ state: 'waiting' })), connectWithLink: vi.fn(async () => roomToken), keepConnection: vi.fn(async () => ({ held: true })), disconnectWithLink: vi.fn(async () => ({})) }
})
afterEach(cleanup)

describe('personal link page', () => {
  it('a malformed link says it does not work, with no way to retry', () => {
    render(<LessonJoin token={null} />)
    expect(screen.getByText("This link doesn't work. Ask your tutor for a new one.")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
  it('waits for the tutor and tells Kanvise the student is waiting', async () => {
    render(<LessonJoin token={TOKEN} />)
    expect(await screen.findByText("Michael hasn't started yet.")).toBeInTheDocument()
    await waitFor(() => expect(m.api.sendWaiting).toHaveBeenCalledWith(TOKEN))
    expect(screen.queryByRole('link', { name: 'Back to my dashboard' })).toBeNull()
  })
  it('names the link student in analytics with the id the link gives (item 11)', async () => {
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'waiting', running_late: false, analytics_id: 'person-1' }))
    render(<LessonJoin token={TOKEN} />)
    await waitFor(() => expect(m.identify).toHaveBeenCalledWith('person-1'))
  })
  it('goes in once the lesson has started, as a student with the bar and no tools', async () => {
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'go_in' }))
    render(<LessonJoin token={TOKEN} />)
    expect(await screen.findByTestId('room')).toHaveTextContent('student bar')
    expect(m.api.connectWithLink).toHaveBeenCalledWith(TOKEN, expect.any(String), false)
  })
  it('a link open on another device asks first, and Join here instead takes over', async () => {
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'go_in' }))
    m.api.connectWithLink = vi.fn().mockResolvedValueOnce({ state: 'open_elsewhere' }).mockResolvedValue(roomToken)
    render(<LessonJoin token={TOKEN} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Join here instead' }))
    expect(await screen.findByTestId('room')).toBeInTheDocument()
    expect(m.api.connectWithLink).toHaveBeenLastCalledWith(TOKEN, expect.any(String), true)
  })
  it('keeps its hold on the link while in the room, so a second device is still asked first after 90 seconds', async () => {
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'go_in' }))
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(<LessonJoin token={TOKEN} />)
      await screen.findByTestId('room')
      const id = (m.api.connectWithLink.mock.calls[0] as any[])[1]
      await vi.advanceTimersByTimeAsync(20_000)
      expect(m.api.keepConnection).toHaveBeenCalledWith(TOKEN, id)
      await vi.advanceTimersByTimeAsync(60_000)
      expect(m.api.keepConnection.mock.calls.length).toBeGreaterThanOrEqual(4)
    } finally { vi.useRealTimers() }
  })
  it('a device replaced through Join here instead leaves its room when the keep-alive says it no longer holds the link', async () => {
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'go_in' }))
    m.api.keepConnection = vi.fn(async () => ({ held: false }))
    m.api.connectWithLink = vi.fn().mockResolvedValueOnce(roomToken).mockResolvedValue({ state: 'open_elsewhere' })
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(<LessonJoin token={TOKEN} />)
      await screen.findByTestId('room')
      await vi.advanceTimersByTimeAsync(20_000)
      await waitFor(() => expect(screen.queryByTestId('room')).toBeNull())
      expect(await screen.findByRole('button', { name: 'Join here instead' })).toBeInTheDocument()
    } finally { vi.useRealTimers() }
  })
  it('leaving lets go of this device and offers Join again', async () => {
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'go_in' }))
    render(<LessonJoin token={TOKEN} />)
    fireEvent.click(await screen.findByRole('button', { name: 'leave' }))
    expect(await screen.findByText('You left the lesson.')).toBeInTheDocument()
    expect(m.api.disconnectWithLink).toHaveBeenCalled()
  })
  it.each([
    ['replaced', new ApiRequestError(410, 'This link was replaced. Ask your tutor for the new one.', { code: 'LINK_REPLACED' }), 'This link was replaced. Ask your tutor for the new one.'],
    ['unavailable', new ApiRequestError(503, 'x'), "We can't open your lesson right now. Try again in a minute."],
  ])('%s link', async (_name, error, text) => {
    m.api.fetchLinkState = vi.fn(async () => { throw error })
    render(<LessonJoin token={TOKEN} />)
    expect(await screen.findByText(text)).toBeInTheDocument()
  })
  it('ended, cancelled, opens later and a signed-in role', async () => {
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'ended' }))
    render(<LessonJoin token={TOKEN} />)
    expect(await screen.findByText("That's the end of the lesson.")).toBeInTheDocument()
    cleanup()
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'cancelled' }))
    render(<LessonJoin token={TOKEN} />)
    expect(await screen.findByText('This lesson was cancelled.')).toBeInTheDocument()
    cleanup()
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, state: 'opens_later', opens_at: '2037-03-02T15:45:00Z', starts_at: base.scheduled_at }))
    render(<LessonJoin token={TOKEN} />)
    expect(await screen.findByText(/The classroom opens at 3:45 PM/)).toBeInTheDocument()
    cleanup()
    m.api.fetchLinkState = vi.fn(async () => ({ ...base, role: 'tutor', state: 'sign_in' }))
    render(<LessonJoin token={TOKEN} />)
    expect(await screen.findByText('Sign in to join this lesson.')).toBeInTheDocument()
  })
})
