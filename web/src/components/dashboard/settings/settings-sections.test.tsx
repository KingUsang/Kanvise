import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import type { AccountSettings, MyProfile, TeachingAnswers } from '@/lib/settings-api'
import { DataSection, deletionCounts, type DataApi } from './data-section'
import { GeneralSection } from './general-section'
import { ProfileSection } from './profile-section'
import { passwordProblem, SecuritySection } from './security-section'
import { LessonsSection, TeachSection } from './teach-and-lessons-sections'

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }))

afterEach(cleanup)

const PROFILE: MyProfile = { id: 'me', first_name: 'Chidi', last_name: 'Okafor', email: 'chidi@example.com', bio: '', display_name: null, whatsapp_number: null, timezone: 'Africa/Lagos', profile_photo_url: null }
const SETTINGS: AccountSettings = {
  default_lesson_minutes: 60, classroom_opens_minutes: 15, remind_students_24h: false, end_lessons_automatically: true, auto_end_minutes: 10,
  record_lessons: true, students_can_watch_recordings: true, keep_recordings_days: 90, name: 'Alex Thompson Tutoring', logo_url: null, country: null, currency: null, timezone: null,
}

describe('My profile (CFG-P)', () => {
  it('has the spec fields and lines, and no I teach too switch', () => {
    render(<ProfileSection profile={PROFILE} onSave={vi.fn()} onPhoto={vi.fn()} />)
    expect(screen.getByText('This is the name shown to others in Kanvise.')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('e.g. Mr Chen')).toBeInTheDocument()
    expect(screen.getByText('What your students see. Leave blank to use your name.')).toBeInTheDocument()
    expect(screen.getByText('Lesson times are shown in this timezone.')).toBeInTheDocument()
    expect(screen.getByText('Used for the WhatsApp buttons you see. Never shown to students unless you share it.')).toBeInTheDocument()
    expect(screen.queryByText(/I teach too/i)).toBeNull()
  })

  it('keeps Save changes disabled until something changes, then saves', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(<ProfileSection profile={PROFILE} onSave={onSave} onPhoto={vi.fn()} />)
    const save = screen.getByRole('button', { name: 'Save changes' })
    expect(save).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Display name for students'), { target: { value: 'Mr Okafor' } })
    expect(save).toBeEnabled()
    fireEvent.click(save)
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ display_name: 'Mr Okafor', first_name: 'Chidi' })))
  })

  it('limits the bio to 300 characters and says what failed to save', async () => {
    render(<ProfileSection profile={PROFILE} onSave={vi.fn().mockRejectedValue(new Error("Couldn't save. Try again."))} onPhoto={vi.fn()} />)
    expect(screen.getByLabelText('Short bio (optional)')).toHaveAttribute('maxlength', '300')
    fireEvent.change(screen.getByLabelText('Display name for students'), { target: { value: 'x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText("Couldn't save. Try again.")).toBeInTheDocument()
  })
})

describe('Sign-in and security (CFG-S)', () => {
  const renderSecurity = (over: Partial<Parameters<typeof SecuritySection>[0]> = {}) => {
    const props = { email: 'chidi@example.com', onChangeEmail: vi.fn().mockResolvedValue(undefined), onChangePassword: vi.fn().mockResolvedValue(undefined), onSignOutOthers: vi.fn().mockResolvedValue(undefined), ...over }
    render(<SecuritySection {...props} />)
    return props
  }

  it('opens Change your email with the spec wording and a reset link that carries the address', () => {
    renderSecurity()
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getAllByText("We'll email a link to the new address. Your email changes once you open it.").length).toBeGreaterThan(0)
    expect(within(dialog).getByRole('button', { name: 'Send link' })).toBeInTheDocument()
    expect(within(dialog).getByRole('link', { name: 'Reset your password.' })).toHaveAttribute('href', '/auth/forgot-password?email=chidi%40example.com')
  })

  it('sends the link and closes the dialog', async () => {
    const props = renderSecurity()
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('New email'), { target: { value: 'new@example.com' } })
    fireEvent.change(within(dialog).getByLabelText('Current password'), { target: { value: 'secret-pass' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send link' }))
    await waitFor(() => expect(props.onChangeEmail).toHaveBeenCalledWith({ new_email: 'new@example.com', current_password: 'secret-pass' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('says the password is wrong without closing, and checks the new address first', async () => {
    renderSecurity({ onChangeEmail: vi.fn().mockRejectedValue(new ApiRequestError(400, "That password isn't right.", { code: 'WRONG_PASSWORD' })) })
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send link' }))
    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument()
    fireEvent.change(within(dialog).getByLabelText('New email'), { target: { value: 'new@example.com' } })
    fireEvent.change(within(dialog).getByLabelText('Current password'), { target: { value: 'nope' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send link' }))
    expect(await screen.findByText("That password isn't right.")).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('does not accept the address the person already has', async () => {
    renderSecurity()
    fireEvent.click(screen.getByRole('button', { name: 'Change' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('New email'), { target: { value: 'CHIDI@example.com' } })
    fireEvent.change(within(dialog).getByLabelText('Current password'), { target: { value: 'x' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Send link' }))
    expect(await screen.findByText('That is already your email.')).toBeInTheDocument()
  })

  it('checks the new password before changing it', async () => {
    const props = renderSecurity()
    const form = screen.getByRole('button', { name: 'Change password' })
    fireEvent.change(screen.getAllByLabelText('Current password')[0], { target: { value: 'old-pass-1' } })
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } })
    fireEvent.click(form)
    expect((await screen.findAllByText('Must be at least 8 characters.')).length).toBeGreaterThan(0)
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'long-enough-1' } })
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'different-1' } })
    fireEvent.click(form)
    expect(await screen.findByText("The passwords don't match.")).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'long-enough-1' } })
    fireEvent.click(form)
    await waitFor(() => expect(props.onChangePassword).toHaveBeenCalledWith('old-pass-1', 'long-enough-1'))
    expect(passwordProblem('12345678', '12345678')).toBeNull()
  })

  it('shows the line after a link was sent and signs out other devices', async () => {
    const props = renderSecurity({ pendingEmail: 'new@example.com' })
    expect(screen.getByText(/We sent a link to new@example.com/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out everywhere else' }))
    await waitFor(() => expect(props.onSignOutOthers).toHaveBeenCalled())
    expect(await screen.findByText('Saved')).toBeInTheDocument()
  })
})

describe('autosaving rows (12 Layout)', () => {
  it('saves a choice as it changes and shows Saved', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    render(<LessonsSection settings={SETTINGS} save={save} />)
    fireEvent.change(screen.getByLabelText('Classroom opens for students'), { target: { value: '30' } })
    await waitFor(() => expect(save).toHaveBeenCalledWith({ classroom_opens_minutes: 30 }))
    expect(await screen.findByText('Saved')).toBeInTheDocument()
  })

  it('keeps the old value and says Couldn\'t save. Try again. when the save fails', async () => {
    render(<LessonsSection settings={SETTINGS} save={vi.fn().mockRejectedValue(new Error('x'))} />)
    const select = screen.getByLabelText('Classroom opens for students') as HTMLSelectElement
    fireEvent.change(select, { target: { value: '30' } })
    expect(await screen.findByText("Couldn't save. Try again.")).toBeInTheDocument()
    expect(select.value).toBe('15')
  })

  it('has the spec choices, defaults and recordings rules', () => {
    render(<LessonsSection settings={SETTINGS} save={vi.fn()} />)
    const opens = screen.getByLabelText('Classroom opens for students') as HTMLSelectElement
    expect([...opens.options].map((option) => option.text)).toEqual(['5 minutes before', '10 minutes before', '15 minutes before', '30 minutes before'])
    expect(opens.value).toBe('15')
    expect([...(screen.getByLabelText('Default lesson length') as HTMLSelectElement).options].map((option) => option.text)).toEqual(['30 min', '45 min', '60 min', '90 min'])
    expect([...(screen.getByLabelText('Keep recordings for') as HTMLSelectElement).options].map((option) => option.text)).toEqual(['30 days', '90 days', '365 days'])
    expect(screen.getByLabelText('Record lessons')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByLabelText('Remind students')).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByText('Recordings are deleted after this. Summaries are kept.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Test classroom' })).toHaveAttribute('href', '/class/test')
    // Later steps stay hidden, not disabled.
    expect(screen.queryByText('Apply to existing recordings')).toBeNull()
  })

  it('turns the automatic-end delay off with the switch', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    render(<LessonsSection settings={SETTINGS} save={save} />)
    fireEvent.click(screen.getByLabelText('End lessons automatically'))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ end_lessons_automatically: false }))
  })
})

describe('How you teach (CFG-T)', () => {
  const TEACHING: TeachingAnswers = { audience: 'both', class_format: 'both', subjects: ['Maths'] }

  it('edits the answers but never offers to change the account type', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    render(<TeachSection teaching={TEACHING} save={save} />)
    expect(screen.getByText('These change your defaults and what Kanvise suggests. They never delete anything.')).toBeInTheDocument()
    expect(screen.queryByText(/independent tutor|agency/i)).toBeNull()
    fireEvent.change(screen.getByLabelText('Who you mostly teach'), { target: { value: 'children_teens' } })
    await waitFor(() => expect(save).toHaveBeenCalledWith({ audience: 'children_teens' }))
  })

  it('gives each subject chip a Remove button with a 44 px hit area (I16)', () => {
    render(<TeachSection teaching={TEACHING} save={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Remove Maths' })).toHaveClass('size-11')
  })

  it('adds and removes subjects', async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    render(<TeachSection teaching={TEACHING} save={save} />)
    fireEvent.change(screen.getByLabelText('Add a subject'), { target: { value: 'Physics' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ subjects: ['Maths', 'Physics'] }))
  })
})

describe('General (CFG-A)', () => {
  const fieldsOf = (container: HTMLElement) => ['Name', 'Logo', 'Country', 'Currency', 'Timezone'].map((label) => within(container).getAllByText(label, { exact: false }).length > 0)

  it('shows the same fields to an independent tutor and an agency admin', () => {
    const independent = render(<GeneralSection settings={SETTINGS} onSave={vi.fn()} onLogo={vi.fn()} showTeamLink={false} />)
    const independentText = independent.container.textContent
    independent.unmount()
    const agency = render(<GeneralSection settings={{ ...SETTINGS, name: 'Science Academy' }} onSave={vi.fn()} onLogo={vi.fn()} showTeamLink />)
    expect(fieldsOf(agency.container)).toEqual([true, true, true, true, true])
    // The same text apart from the name and the pointer to the Tutors and Team pages.
    const agencyText = agency.container.textContent!.replace('Science Academy', 'Alex Thompson Tutoring')
    expect(agencyText.startsWith(independentText!.replace(/Save changes$/, ''))).toBe(true)
    expect(screen.getByRole('link', { name: 'Team' })).toHaveAttribute('href', '/dashboard/team')
    expect(screen.getByText('Used for times in emails and as the starting timezone for new students.')).toBeInTheDocument()
  })

  it('has no public web address and no team setting', () => {
    render(<GeneralSection settings={SETTINGS} onSave={vi.fn()} onLogo={vi.fn()} showTeamLink={false} />)
    expect(screen.queryByText(/web address|student page|slug/i)).toBeNull()
    expect(screen.queryByRole('link', { name: 'Team' })).toBeNull()
  })

  it('saves the four fields', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined)
    render(<GeneralSection settings={SETTINGS} onSave={onSave} onLogo={vi.fn()} showTeamLink={false} />)
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Country'), { target: { value: 'NG' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'Alex Thompson Tutoring', country: 'NG', currency: 'NGN', timezone: null }))
  })
})

describe('Data and privacy (CFG-D, STU-11)', () => {
  const api = (over: Partial<DataApi> = {}): DataApi => ({
    search: vi.fn().mockResolvedValue([{ id: 's-1', name: 'Casey Davis', email: 'casey@example.com' }]),
    preview: vi.fn().mockResolvedValue({ student: { id: 's-1', name: 'Casey Davis' }, counts: { notes: 4, homework: 12, quizzes: 1, courses: 0 } }),
    download: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
    ...over,
  })

  async function pickStudent(label: string) {
    const row = document.getElementById(label) as HTMLElement
    fireEvent.change(within(row).getByLabelText('Student'), { target: { value: 'casey' } })
    fireEvent.click(await within(row).findByText('Casey Davis'))
    return row
  }

  it('lists what is deleted, what stays, and needs the name typed before Delete data works', async () => {
    const dataApi = api()
    const onDeleted = vi.fn()
    render(<DataSection api={dataApi} onDeleted={onDeleted} />)
    const row = await pickStudent('row-delete-student')
    fireEvent.click(within(row).getByRole('button', { name: 'Delete data…' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('4 notes · 12 homework · 1 quiz')).toBeInTheDocument()
    expect(within(dialog).getByText(/Recordings of lessons stay for the other students\. Casey's name is removed from them, but their voice and video stay in the recording until it expires\./)).toBeInTheDocument()
    expect(within(dialog).getByText(/One-to-one lesson recordings, transcripts, summaries and uploaded files are not deleted by this yet\./)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: "Export Casey's data first" })).toBeInTheDocument()
    const remove = within(dialog).getByRole('button', { name: 'Delete data' })
    expect(remove).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText('Type Casey Davis to confirm'), { target: { value: 'Casey' } })
    expect(remove).toBeDisabled()
    fireEvent.change(within(dialog).getByLabelText('Type Casey Davis to confirm'), { target: { value: 'casey davis' } })
    expect(remove).toBeEnabled()
    fireEvent.click(remove)
    await waitFor(() => expect(dataApi.remove).toHaveBeenCalledWith('s-1', 'casey davis'))
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('Casey Davis'))
  })

  it('says the same to everyone: what goes straight away, with no mention of other accounts and no block', async () => {
    render(<DataSection api={api()} />)
    const row = await pickStudent('row-delete-student')
    fireEvent.click(within(row).getByRole('button', { name: 'Delete data…' }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText('4 notes · 12 homework · 1 quiz')
    expect(within(dialog).getByText("Casey is removed from your students, and everything your account holds about them is deleted: notes, courses, homework and quiz answers, notifications and push subscriptions.")).toBeInTheDocument()
    expect(within(dialog).getByText("Casey's name, contact details and sign-in are deleted as well once nothing else in Kanvise depends on them.")).toBeInTheDocument()
    expect(dialog.textContent).not.toMatch(/another account|other account|already use|can't be deleted|remove them from your students/i)
    expect(within(dialog).queryByRole('alert')).toBeNull()
  })

  it('turns Delete data on once the name matches and the preview has loaded, and not before', async () => {
    let resolvePreview: (value: { student: { id: string; name: string }; counts: Record<string, number> }) => void = () => undefined
    const preview = vi.fn().mockReturnValue(new Promise((resolve) => { resolvePreview = resolve }))
    render(<DataSection api={api({ preview })} />)
    const row = await pickStudent('row-delete-student')
    fireEvent.click(within(row).getByRole('button', { name: 'Delete data…' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Type Casey Davis to confirm'), { target: { value: 'Casey Davis' } })
    expect(within(dialog).getByRole('button', { name: 'Delete data' })).toBeDisabled()
    resolvePreview({ student: { id: 's-1', name: 'Casey Davis' }, counts: { notes: 4 } })
    await within(dialog).findByText('4 notes')
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Delete data' })).toBeEnabled())
  })

  it('says nothing was deleted when deleting fails', async () => {
    render(<DataSection api={api({ remove: vi.fn().mockRejectedValue(new Error("We couldn't delete the data. Nothing was deleted. Try again.")) })} />)
    const row = await pickStudent('row-delete-student')
    fireEvent.click(within(row).getByRole('button', { name: 'Delete data…' }))
    const dialog = await screen.findByRole('dialog')
    await within(dialog).findByText('4 notes · 12 homework · 1 quiz')
    fireEvent.change(within(dialog).getByLabelText('Type Casey Davis to confirm'), { target: { value: 'Casey Davis' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete data' }))
    expect(await within(dialog).findByText("We couldn't delete the data. Nothing was deleted. Try again.")).toBeInTheDocument()
  })

  it('downloads a student\'s data and leaves out Export everything and Close account until they exist', async () => {
    const dataApi = api()
    render(<DataSection api={dataApi} />)
    const row = await pickStudent('row-export-student')
    fireEvent.click(within(row).getByRole('button', { name: 'Download' }))
    await waitFor(() => expect(dataApi.download).toHaveBeenCalledWith('s-1'))
    expect(screen.queryByText(/Export everything|Close account/)).toBeNull()
  })

  it('counts only what exists', () => {
    expect(deletionCounts({ notes: 1, homework: 0, quizzes: 2 })).toEqual(['1 note', '2 quizzes'])
    expect(deletionCounts({})).toEqual([])
  })
})
