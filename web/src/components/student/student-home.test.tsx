import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ state: vi.fn(), enable: vi.fn(), token: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('@/config/api', () => ({ getApiUrl: () => 'https://api.test' }))
vi.mock('@/lib/auth-session', () => ({ getCurrentAccessToken: mocks.token }))
vi.mock('@/lib/push-notifications', () => ({ getBrowserPushState: mocks.state, enableBrowserPush: mocks.enable }))
vi.mock('@/lib/authenticated-fetch', () => ({
  authenticatedApiFetch: async (url: string) => new Response(JSON.stringify(String(url).includes('/courses')
    ? { data: { items: [{ id: 'c1', name: 'Algebra', subject: null, colour: null, account: { id: 's1', name: 'Chen Maths' }, tutors: [{ id: 't1', first_name: 'Michael', last_name: 'Chen' }], progress: null, next_topic: null }] } }
    : { data: [], pagination: { page: 1, page_size: 50, total: 0, page_count: 1 }, counts: { upcoming: 0, past: 0 } }), { status: 200 }),
  authenticatedFetch: async () => new Response(JSON.stringify({ data: { student: { first_name: 'Casey', last_name: 'Davis' }, school: { name: 'Chen Maths' } } }), { status: 200 }),
}))

import { StudentHome, REMINDER_ANSWERED_KEY } from './student-home'

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><StudentHome /></QueryClientProvider>)
}

describe('StudentHome', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    mocks.token.mockResolvedValue('token')
    mocks.state.mockResolvedValue('disabled')
    mocks.enable.mockResolvedValue(undefined)
  })

  it('shows the empty first day with the student and tutor names', async () => {
    mount()
    expect(await screen.findByRole('heading', { name: 'Hi Casey' })).toBeInTheDocument()
    expect(screen.getByText('Michael will add your next one.')).toBeInTheDocument()
  })

  it('shows the reminder card once, and Turn on notifications subscribes the device and hides it for good', async () => {
    const { unmount } = mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on notifications' }))
    await waitFor(() => expect(mocks.enable).toHaveBeenCalledWith('token'))
    await waitFor(() => expect(screen.queryByText('Get a reminder before each lesson.')).not.toBeInTheDocument())
    expect(window.localStorage.getItem(REMINDER_ANSWERED_KEY)).toBe('1')
    unmount()
    mount()
    await screen.findByRole('heading', { name: 'Hi Casey' })
    expect(screen.queryByText('Get a reminder before each lesson.')).not.toBeInTheDocument()
  })

  it('Not now hides the card without asking for permission', async () => {
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(screen.queryByText('Get a reminder before each lesson.')).not.toBeInTheDocument()
    expect(mocks.enable).not.toHaveBeenCalled()
    expect(window.localStorage.getItem(REMINDER_ANSWERED_KEY)).toBe('1')
  })

  it('does not show the card when this device cannot be asked', async () => {
    mocks.state.mockResolvedValue('unsupported')
    mount()
    await screen.findByRole('heading', { name: 'Hi Casey' })
    expect(screen.queryByText('Get a reminder before each lesson.')).not.toBeInTheDocument()
  })

  it('keeps the card and says why when turning on fails', async () => {
    mocks.enable.mockRejectedValue(new Error('Notifications are blocked in your browser settings.'))
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on notifications' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('blocked in your browser settings')
    expect(screen.getByText('Get a reminder before each lesson.')).toBeInTheDocument()
  })
})
