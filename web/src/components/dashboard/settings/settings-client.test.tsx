import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  params: new URLSearchParams(),
  session: { isPending: false, data: { capabilities: { isAdmin: true, isTutor: true, organisationType: 'independent' } } } as { isPending: boolean; data: unknown },
  api: {
    fetchMyProfile: vi.fn(), fetchAccountSettings: vi.fn(), saveAccountSettings: vi.fn(), saveTeaching: vi.fn(), saveMyProfile: vi.fn(), requestEmailChange: vi.fn(),
    searchStudentsForData: vi.fn(), fetchDeletionPreview: vi.fn(), requestStudentDataExport: vi.fn(), downloadStudentData: vi.fn(), downloadRequestedExport: vi.fn(), deleteStudentData: vi.fn(), fetchNotificationSettings: vi.fn(), saveNotificationSetting: vi.fn(),
  },
  signIn: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
  kaviSave: vi.fn(),
  kaviAvailability: {
    configured: true,
    transcription_configured: true,
    can_manage_settings: true,
    features: {
      course_plan: true,
      regenerate_untouched_modules: true,
      starting_check_questions: true,
      suggested_topic_order: true,
      lesson_plan: true,
      summary_from_recording: true,
      summary_from_notes: true,
      homework_suggestion: true,
      homework_feedback: true,
      quiz_questions: true,
      ask_kavi: true,
      suggestion_cards: true,
    },
    settings: {
      writing_style: 'structured',
      language: 'en-GB',
      level_scheme: 'none',
      audience: 'both',
      draft_lesson_summaries: true,
      dashboard_suggestions: true,
      read_handed_in_work: true,
    },
  },
}))

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }), useSearchParams: () => mocks.params }))
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))
vi.mock('@/lib/dashboard-session', () => ({ dashboardQueryKeys: { capabilities: ['caps'], summary: ['summary'] }, useDashboardSession: () => mocks.session }))
vi.mock('@/lib/account-preference', () => ({ useActiveAccountId: () => 'account-1' }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { signInWithPassword: mocks.signIn, updateUser: mocks.updateUser, signOut: mocks.signOut } }) }))
vi.mock('@/lib/settings-api', () => mocks.api)
vi.mock('@/lib/kavi/hooks', () => ({
  useKaviAvailability: () => ({ isPending: false, isError: false, data: mocks.kaviAvailability, refetch: vi.fn() }),
  useSaveKaviSettings: () => ({ mutateAsync: mocks.kaviSave }),
}))
vi.mock('@/lib/toast', () => ({ toast: { success: vi.fn(), info: vi.fn() } }))

import { SettingsClient } from './settings-client'

const PROFILE = { id: 'me', first_name: 'Chidi', last_name: 'Okafor', email: 'chidi@example.com', bio: '', display_name: null, whatsapp_number: null, timezone: 'Africa/Lagos', profile_photo_url: null }
const ACCOUNT = {
  account_type: 'independent',
  settings: {
    default_lesson_minutes: 60, classroom_opens_minutes: 15, remind_students_24h: false, end_lessons_automatically: true, auto_end_minutes: 10,
    record_lessons: true, students_can_watch_recordings: true, keep_recordings_days: 90, name: 'Alex Thompson Tutoring', logo_url: null, country: null, currency: null, timezone: null,
  },
  teaching: { audience: 'both', class_format: 'both', subjects: [] },
}

function renderClient(props: Parameters<typeof SettingsClient>[0] = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}><SettingsClient {...props} /></QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.params = new URLSearchParams()
  mocks.session = { isPending: false, data: { capabilities: { isAdmin: true, isTutor: true, organisationType: 'independent' } } }
  mocks.api.fetchMyProfile.mockResolvedValue(PROFILE)
  mocks.api.fetchAccountSettings.mockResolvedValue(ACCOUNT)
  mocks.api.fetchNotificationSettings.mockResolvedValue({ rows: [
    { key: 'my_lesson_reminders', title: 'Lesson reminder before my lesson', email_label: 'lesson reminder', channels: ['push', 'email'], note: null, push: true, email: true },
    { key: 'lesson_not_held', title: "My lesson didn't take place", email_label: null, channels: ['push'], note: null, push: true, email: null },
    { key: 'recording_failed', title: "A recording didn't save", email_label: null, channels: ['push'], note: null, push: true, email: null },
  ] })
  mocks.api.saveAccountSettings.mockResolvedValue(undefined)
  mocks.api.requestEmailChange.mockResolvedValue(undefined)
  mocks.signIn.mockResolvedValue({ error: null })
  mocks.updateUser.mockResolvedValue({ error: null })
  mocks.signOut.mockResolvedValue({ error: null })
})
afterEach(cleanup)

describe('Settings page wiring', () => {
  it('shows grey cards while loading, never a spinner on a blank page', () => {
    mocks.api.fetchMyProfile.mockReturnValue(new Promise(() => undefined))
    renderClient()
    expect(screen.getByRole('status', { name: 'Loading settings' })).toBeInTheDocument()
  })

  it('gives an independent tutor every current section including Notifications and Kavi, with no Billing', async () => {
    renderClient()
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' })
    expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual(['My profile', 'Sign-in and security', 'Notifications', 'How you teach', 'Lessons and classroom', 'Availability', 'Kavi', 'General', 'Data and privacy'])
    expect(screen.queryByText('Billing')).toBeNull()
    expect(await screen.findByText('Your details')).toBeInTheDocument()
  })

  it('gives an agency tutor only the PERSONAL group and never asks for account settings', async () => {
    mocks.session = { isPending: false, data: { capabilities: { isAdmin: false, isTutor: true, organisationType: 'centre' } } }
    renderClient()
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' })
    expect(within(nav).getAllByRole('button').map((button) => button.textContent)).toEqual(['My profile', 'Sign-in and security', 'Notifications', 'Availability'])
    expect(mocks.api.fetchAccountSettings).not.toHaveBeenCalled()
  })

  it('loads and saves staff notification preferences without loading account settings for a tutor', async () => {
    mocks.session = { isPending: false, data: { capabilities: { isAdmin: false, isTutor: true, organisationType: 'centre' } } }
    mocks.params = new URLSearchParams('section=notifications')
    renderClient()
    const toggle = await screen.findByRole('switch', { name: 'Lesson reminder before my lesson — Push' })
    fireEvent.click(toggle)
    await waitFor(() => expect(mocks.api.saveNotificationSetting).toHaveBeenCalledWith('my_lesson_reminders', 'push', false))
    expect(mocks.api.fetchAccountSettings).not.toHaveBeenCalled()
  })

  it('renders the canonical push-only CFG-N rows', async () => {
    mocks.params = new URLSearchParams('section=notifications')
    renderClient()
    expect(await screen.findByRole('switch', { name: "My lesson didn't take place — Push" })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: "A recording didn't save — Push" })).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: "My lesson didn't take place — Email" })).toBeNull()
  })

  it('opens the section named in the URL and saves a Lessons choice', async () => {
    mocks.params = new URLSearchParams('section=lessons')
    renderClient()
    const opens = await screen.findByLabelText('Classroom opens for students')
    fireEvent.change(opens, { target: { value: '10' } })
    await waitFor(() => expect(mocks.api.saveAccountSettings).toHaveBeenCalledWith({ classroom_opens_minutes: 10 }))
  })

  it('opens My profile from /dashboard/profile', async () => {
    renderClient({ initialSection: 'profile' })
    expect(await screen.findByText('Your details')).toBeInTheDocument()
  })

  it('shows General with the same fields as an agency and no account type switch', async () => {
    mocks.params = new URLSearchParams('section=general')
    renderClient()
    expect(await screen.findByLabelText('Name')).toHaveValue('Alex Thompson Tutoring')
    expect(screen.queryByText(/I teach too/i)).toBeNull()
  })

  it('changes the password after checking the current one', async () => {
    mocks.params = new URLSearchParams('section=security')
    renderClient()
    fireEvent.change(await screen.findByLabelText('Current password'), { target: { value: 'old-pass-1' } })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-pass-123' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'new-pass-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    await waitFor(() => expect(mocks.updateUser).toHaveBeenCalledWith({ password: 'new-pass-123' }))
    expect(mocks.signIn).toHaveBeenCalledWith({ email: 'chidi@example.com', password: 'old-pass-1' })
  })

  it('does not change the password when the current one is wrong', async () => {
    mocks.signIn.mockResolvedValue({ error: { status: 400, message: 'Invalid login credentials' } })
    mocks.params = new URLSearchParams('section=security')
    renderClient()
    fireEvent.change(await screen.findByLabelText('Current password'), { target: { value: 'nope' } })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-pass-123' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'new-pass-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText("That password isn't right.")).toBeInTheDocument()
    expect(mocks.updateUser).not.toHaveBeenCalled()
  })

  it('asks the API for the email link, then says where it went', async () => {
    mocks.params = new URLSearchParams('section=security')
    renderClient()
    fireEvent.click(await screen.findByRole('button', { name: 'Change' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('New email'), { target: { value: 'New@Example.com' } })
    fireEvent.change(within(dialog).getByLabelText('Current password'), { target: { value: 'secret-pass' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send link' }))
    await waitFor(() => expect(mocks.api.requestEmailChange).toHaveBeenCalledWith({ new_email: 'New@Example.com', current_password: 'secret-pass' }))
    expect(await screen.findByText(/We sent a link to new@example.com/)).toBeInTheDocument()
  })

  it('signs out other devices only', async () => {
    mocks.params = new URLSearchParams('section=security')
    renderClient()
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere else' }))
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'others' }))
  })

  it('says it could not load, with Try again, when the account settings fail', async () => {
    mocks.api.fetchAccountSettings.mockRejectedValue(new Error('x'))
    mocks.params = new URLSearchParams('section=lessons')
    renderClient()
    expect(await screen.findByText("We couldn't load your settings.")).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('opens the Kavi section when section=kavi is requested', async () => {
    mocks.params = new URLSearchParams('section=kavi')
    renderClient()
    expect(await screen.findByRole('heading', { name: 'Writing style' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'What Kavi does' })).toBeInTheDocument()
  })
})
