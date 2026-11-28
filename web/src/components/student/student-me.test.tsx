import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  settings: vi.fn(), switches: vi.fn(), tutors: vi.fn(), saveProfile: vi.fn(), saveSwitches: vi.fn(),
  emailChange: vi.fn(), signOut: vi.fn(), writeFilter: vi.fn(), pushState: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { signInWithPassword: vi.fn(), updateUser: vi.fn() } }) }))
vi.mock('@/lib/auth-session', () => ({ getCurrentAccessToken: async () => 'token' }))
vi.mock('@/lib/push-notifications', () => ({ getBrowserPushState: api.pushState, enableBrowserPush: vi.fn(), disableBrowserPush: vi.fn() }))
vi.mock('@/lib/settings-api', () => ({ requestEmailChange: api.emailChange }))
vi.mock('@/lib/settings-upload', () => ({ uploadPublicImage: vi.fn() }))
vi.mock('@/lib/student-sign-out', () => ({ signOutStudent: api.signOut }))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), info: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/student-app-api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/student-app-api')>()),
  fetchStudentSettings: api.settings,
  fetchNotificationSwitches: api.switches,
  fetchStudentTutors: api.tutors,
  saveStudentProfile: api.saveProfile,
  saveNotificationSwitches: api.saveSwitches,
  writeTutorFilter: api.writeFilter,
}))

import { StudentMe } from './student-me'

const profile = { id: 'p1', kanvise_user_id: 'KV-1', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com', bio: null, timezone: 'Africa/Lagos', profile_photo_url: null }

function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><StudentMe /></QueryClientProvider>)
}

describe('StudentMe (SA-10)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    api.settings.mockResolvedValue({ profile, school: { id: 's1', name: 'Chen Maths' } })
    api.switches.mockResolvedValue({ push: true, email_reminders: true })
    api.tutors.mockResolvedValue([{ id: 'm1', school_id: 's1', name: 'Chen Maths' }])
    api.pushState.mockResolvedValue('disabled')
    api.saveProfile.mockImplementation(async (patch) => ({ ...profile, ...patch }))
    api.saveSwitches.mockResolvedValue(undefined)
  })

  it('shows the profile, timezone line, password, switches, help and Sign out', async () => {
    mount()
    expect(await screen.findByRole('heading', { name: 'Me' })).toBeInTheDocument()
    expect(screen.getByLabelText('First name')).toHaveValue('Casey')
    expect(screen.getByText('casey@example.com')).toBeInTheDocument()
    expect(screen.getByText('Lesson times are shown in this timezone.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Change password' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Push' })).toBeChecked()
    expect(screen.getByRole('switch', { name: 'Email reminders' })).toBeChecked()
    expect(screen.getByRole('button', { name: 'Report a problem' })).toBeInTheDocument()
    expect(screen.queryByText('Report a concern')).not.toBeInTheDocument()
    expect(screen.queryByText('Signed-in devices')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(api.signOut).toHaveBeenCalledOnce()
  })

  it('saves a changed name and timezone and shows what was saved', async () => {
    mount()
    const first = await screen.findByLabelText('First name')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    fireEvent.change(first, { target: { value: 'Cas' } })
    fireEvent.change(screen.getByLabelText('Search timezone by city'), { target: { value: 'London' } })
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'Europe/London' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.saveProfile).toHaveBeenCalledWith({ first_name: 'Cas', last_name: 'Davis', timezone: 'Europe/London' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled())
    expect(screen.getByLabelText('First name')).toHaveValue('Cas')
  })

  it('asks for both names before saving', async () => {
    mount()
    fireEvent.change(await screen.findByLabelText('Last name'), { target: { value: ' ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Add your first and last name.')).toBeInTheDocument()
    expect(api.saveProfile).not.toHaveBeenCalled()
  })

  it('keeps the old value and says so when a save fails', async () => {
    api.saveProfile.mockRejectedValue(new Error("Couldn't save. Try again."))
    mount()
    fireEvent.change(await screen.findByLabelText('First name'), { target: { value: 'Cas' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText("Couldn't save. Try again.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  })

  it('saves each notification switch as it is changed', async () => {
    mount()
    fireEvent.click(await screen.findByRole('switch', { name: 'Email reminders' }))
    await waitFor(() => expect(api.saveSwitches).toHaveBeenCalledWith({ email_reminders: false }))
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Email reminders' })).not.toBeChecked())
    fireEvent.click(screen.getByRole('switch', { name: 'Push' }))
    await waitFor(() => expect(api.saveSwitches).toHaveBeenCalledWith({ push: false }))
  })

  it('changes the email through the same endpoint as staff, with the current password', async () => {
    api.emailChange.mockResolvedValue(undefined)
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('New email'), { target: { value: 'new@example.com' } })
    fireEvent.change(within(dialog).getByLabelText('Current password'), { target: { value: 'Secret123' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send link' }))
    await waitFor(() => expect(api.emailChange).toHaveBeenCalledWith({ new_email: 'new@example.com', current_password: 'Secret123' }))
    expect(await screen.findByText(/We sent a link to new@example.com/)).toBeInTheDocument()
  })

  it('hides Your tutors for one tutor and lists them with All tutors for several (D-05)', async () => {
    const { unmount } = mount()
    await screen.findByRole('heading', { name: 'Me' })
    expect(screen.queryByText('Your tutors')).not.toBeInTheDocument()
    unmount()
    api.tutors.mockResolvedValue([{ id: 'm1', school_id: 's1', name: 'Chen Maths' }, { id: 'm2', school_id: 's2', name: 'Bright Minds' }])
    mount()
    const all = await screen.findByRole('radio', { name: 'All tutors' })
    expect(all).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Bright Minds' }))
    expect(api.writeFilter).toHaveBeenCalledWith('s2')
    expect(screen.getByRole('radio', { name: 'Bright Minds' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'All tutors' }))
    expect(api.writeFilter).toHaveBeenLastCalledWith(null)
  })

  it('shows a retryable error when Me cannot load', async () => {
    api.settings.mockRejectedValue(new Error('boom'))
    mount()
    expect(await screen.findByText("We couldn't load Me.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
