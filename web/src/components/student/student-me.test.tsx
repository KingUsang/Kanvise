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

const profile = { id: 'p1', kanvise_user_id: 'KV-1', first_name: 'Casey', last_name: 'Davis', email: 'casey@example.com', phone: '+2348012345678', bio: null, timezone: 'Africa/Lagos', profile_photo_url: null }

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

  it('keeps every control on the page at least 44 px (16 R-09)', async () => {
    mount()
    await screen.findByRole('heading', { name: 'Me' })
    // jsdom has no layout, so the sizes are checked as classes: a switch button is h-11 w-12, and nothing drops below 44 px from the sm breakpoint.
    for (const name of ['Push', 'Email reminders']) {
      const button = screen.getByRole('switch', { name })
      expect(button).toHaveClass('h-11', 'min-h-11', 'w-12')
    }
    for (const button of [screen.getByRole('button', { name: 'Upload photo' }), screen.getByRole('button', { name: 'Save changes' })]) {
      expect(button).toHaveClass('min-h-11')
      expect(button.className).not.toMatch(/sm:min-h-(?!11)/)
    }
    expect(screen.getByRole('link', { name: 'Reset your password.' })).toHaveClass('min-h-11')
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
    expect(api.saveProfile.mock.calls[0][0]).not.toHaveProperty('phone')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled())
    expect(screen.getByLabelText('First name')).toHaveValue('Cas')
  })

  it('shows the phone number with a hint and saves a changed one, cleared of spaces by the server', async () => {
    mount()
    const phone = await screen.findByLabelText('Phone (optional)')
    expect(phone).toHaveValue('+2348012345678')
    expect(phone).toHaveAttribute('type', 'tel')
    expect(screen.getByText('Your tutor can use it to message you on WhatsApp.')).toBeInTheDocument()
    fireEvent.change(phone, { target: { value: '+44 20 7123 4567' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.saveProfile).toHaveBeenCalledWith({ first_name: 'Casey', last_name: 'Davis', phone: '+44 20 7123 4567', timezone: 'Africa/Lagos' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled())
  })

  it('clears the phone number when the field is emptied', async () => {
    mount()
    fireEvent.change(await screen.findByLabelText('Phone (optional)'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.saveProfile).toHaveBeenCalledWith({ first_name: 'Casey', last_name: 'Davis', phone: '', timezone: 'Africa/Lagos' }))
    await waitFor(() => expect(screen.getByLabelText('Phone (optional)')).toHaveValue(''))
  })

  it('shows a student with no phone an empty field and lets them add one', async () => {
    api.settings.mockResolvedValue({ profile: { ...profile, phone: null }, school: null })
    mount()
    const phone = await screen.findByLabelText('Phone (optional)')
    expect(phone).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    fireEvent.change(phone, { target: { value: '+2348099999999' } })
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled()
  })

  it('refuses a phone number without a country code before saving', async () => {
    mount()
    fireEvent.change(await screen.findByLabelText('Phone (optional)'), { target: { value: '08012345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText("That phone number doesn't look right. Include the country code.")).toBeInTheDocument()
    expect(api.saveProfile).not.toHaveBeenCalled()
  })

  it('saves a new name and timezone when the stored phone does not fit the current rules, without sending or checking the phone', async () => {
    api.settings.mockResolvedValue({ profile: { ...profile, phone: '0801 234 5678' }, school: null })
    mount()
    const first = await screen.findByLabelText('First name')
    expect(screen.getByLabelText('Phone (optional)')).toHaveValue('0801 234 5678')
    fireEvent.change(first, { target: { value: 'Cas' } })
    fireEvent.change(screen.getByLabelText('Search timezone by city'), { target: { value: 'London' } })
    fireEvent.change(screen.getByLabelText('Timezone'), { target: { value: 'Europe/London' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.saveProfile).toHaveBeenCalledWith({ first_name: 'Cas', last_name: 'Davis', timezone: 'Europe/London' }))
    expect(api.saveProfile.mock.calls[0][0]).not.toHaveProperty('phone')
    expect(screen.queryByText("That phone number doesn't look right. Include the country code.")).not.toBeInTheDocument()
  })

  it('still checks a phone the student changes, even when the stored one did not fit', async () => {
    api.settings.mockResolvedValue({ profile: { ...profile, phone: '0801 234 5678' }, school: null })
    mount()
    const phone = await screen.findByLabelText('Phone (optional)')
    fireEvent.change(phone, { target: { value: '0801 234 9999' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText("That phone number doesn't look right. Include the country code.")).toBeInTheDocument()
    expect(api.saveProfile).not.toHaveBeenCalled()
    fireEvent.change(phone, { target: { value: '+2348012349999' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(api.saveProfile).toHaveBeenCalledWith({ first_name: 'Casey', last_name: 'Davis', phone: '+2348012349999', timezone: 'Africa/Lagos' }))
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
