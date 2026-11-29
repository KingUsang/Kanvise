import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import type { StaffRow } from '@/lib/team-api'

const mocks = vi.hoisted(() => ({ addTutor: vi.fn(), editTutor: vi.fn() }))
vi.mock('@/lib/team-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/team-api')>()), addTutor: mocks.addTutor, editTutor: mocks.editTutor }))

import { AddMeDialog, AddTutorDialog, EditTutorDialog, validatePerson } from './tutor-dialogs'

afterEach(cleanup)
beforeEach(() => { vi.clearAllMocks() })

const courses = [
  { id: 'c-1', name: 'Algebra 1', otherTutors: ['Priya Shah'] },
  { id: 'c-2', name: 'Biology', otherTutors: [] },
]
const renderAdd = (over: Partial<Parameters<typeof AddTutorDialog>[0]> = {}) => {
  const props = { open: true, courses, defaultTimezone: 'Africa/Lagos', agencyName: 'Science Students Academy', onClose: vi.fn(), onAdded: vi.fn(), onOpenPerson: vi.fn(), ...over }
  render(<AddTutorDialog {...props} />)
  return props
}
const fill = (last: string, email: string, first = '') => {
  fireEvent.change(screen.getByLabelText('First name (optional)'), { target: { value: first } })
  fireEvent.change(screen.getByLabelText('Last name'), { target: { value: last } })
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } })
}

describe('Add tutor (TM-03)', () => {
  it('has the spec fields, wording and the courses line', () => {
    renderAdd()
    expect(screen.getByRole('heading', { name: 'Add tutor' })).toBeInTheDocument()
    expect(screen.getAllByText('Add a tutor to Science Students Academy.').length).toBeGreaterThan(0)
    expect(screen.getByPlaceholderText('tutor@example.com')).toBeInTheDocument()
    expect(screen.getByText("They'll see only the courses you give them.")).toBeInTheDocument()
    expect(screen.getByText('Priya Shah also teaches this')).toBeInTheDocument()
    expect(screen.getByLabelText('Timezone')).toHaveValue('Africa/Lagos')
    // Adding a tutor never replaces anyone (D-04): no "Replaces" wording.
    expect(screen.queryByText(/replaces/i)).not.toBeInTheDocument()
  })

  it('names the person in the invite line', () => {
    renderAdd()
    fireEvent.change(screen.getByLabelText('First name (optional)'), { target: { value: 'Michael' } })
    expect(screen.getByText("We'll email Michael an invite to join Science Students Academy.")).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/already use|existing password/i)
  })

  it('keeps the typed values and shows the spec errors', () => {
    expect(validatePerson({ last_name: '', email: 'x' })).toEqual({ last_name: 'Add a last name.', email: 'Check the email address.' })
    renderAdd()
    fill('', 'nope', 'Nia')
    fireEvent.click(screen.getByRole('button', { name: 'Add tutor' }))
    expect(screen.getByText('Add a last name.')).toBeInTheDocument()
    expect(screen.getByText('Check the email address.')).toBeInTheDocument()
    expect(screen.getByLabelText('First name (optional)')).toHaveValue('Nia')
    expect(mocks.addTutor).not.toHaveBeenCalled()
  })

  it('sends the values with the chosen courses and reports the result', async () => {
    mocks.addTutor.mockResolvedValue({ id: 'inv-1', kind: 'invitation', invited: true })
    const props = renderAdd()
    fill('Obi', 'nia@example.com', 'Nia')
    fireEvent.click(screen.getByRole('checkbox', { name: /Biology/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Add tutor' }))
    await waitFor(() => expect(props.onAdded).toHaveBeenCalledWith(expect.objectContaining({ id: 'inv-1' }), 'Nia Obi'))
    expect(mocks.addTutor).toHaveBeenCalledWith({ first_name: 'Nia', last_name: 'Obi', email: 'nia@example.com', timezone: 'Africa/Lagos', course_ids: ['c-2'] }, false)
    expect(props.onClose).toHaveBeenCalled()
  })

  it('asks before adding your own email as a tutor, then adds with the confirm (TM-10)', async () => {
    mocks.addTutor.mockRejectedValueOnce(new ApiRequestError(409, 'x', { code: 'ADMIN_CONFIRM_REQUIRED', details: { id: 'a-1', name: 'Michael Chen', is_self: true } }))
    mocks.addTutor.mockResolvedValueOnce({ id: 'a-1', kind: 'person', invited: false, is_self: true })
    const props = renderAdd()
    fill('Chen', 'michael@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Add tutor' }))
    expect(await screen.findByText('Add yourself as a tutor?')).toBeInTheDocument()
    expect(screen.getByText("You're already an admin here. You keep your own name and no invitation is sent.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add me as a tutor' }))
    await waitFor(() => expect(props.onAdded).toHaveBeenCalledWith(expect.objectContaining({ invited: false, is_self: true }), 'Chen'))
    expect(mocks.addTutor).toHaveBeenLastCalledWith(expect.objectContaining({ email: 'michael@example.com' }), true)
  })

  it("asks the same for another admin's email with their name", async () => {
    mocks.addTutor.mockRejectedValueOnce(new ApiRequestError(409, 'x', { code: 'ADMIN_CONFIRM_REQUIRED', details: { id: 'a-2', name: 'Ada Obi', is_self: false } }))
    renderAdd()
    fill('Obi', 'ada@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Add tutor' }))
    expect(await screen.findByText('Ada Obi is already an admin here. Add them as a tutor too?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByLabelText('Last name')).toHaveValue('Obi')
  })

  it('shows Open their page when the person is already in the agency, and the student and limit messages', async () => {
    mocks.addTutor.mockRejectedValueOnce(new ApiRequestError(409, 'Priya Shah is already in your agency.', { code: 'ALREADY_IN_AGENCY', details: { id: 't-1' } }))
    const props = renderAdd()
    fill('Shah', 'priya@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Add tutor' }))
    expect(await screen.findByText(/Priya Shah is already in your agency\./)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Open their page' }))
    expect(props.onOpenPerson).toHaveBeenCalledWith('t-1')

    mocks.addTutor.mockRejectedValueOnce(new ApiRequestError(429, "You've sent a lot of invitations. Try again in an hour.", { code: 'INVITE_LIMIT' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add tutor' }))
    expect(await screen.findByText("You've sent a lot of invitations. Try again in an hour.")).toBeInTheDocument()
    expect(screen.getByLabelText('Email')).toHaveValue('priya@example.com')
  })
})

describe('Add me as a tutor (TM-10)', () => {
  it('confirms with the spec wording', () => {
    const onConfirm = vi.fn()
    render(<AddMeDialog open onCancel={vi.fn()} onConfirm={onConfirm} />)
    expect(screen.getByText('Add yourself as a tutor?')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Add me as a tutor' }))
    expect(onConfirm).toHaveBeenCalled()
  })
})

describe('Edit tutor (TM-05)', () => {
  const row = (over: Partial<StaffRow> = {}): StaffRow => ({
    id: 't-1', kind: 'person', first_name: 'Michael', last_name: 'Chen', email: 'm@example.com', timezone: 'Africa/Lagos', status: 'active',
    expired: false, is_admin: false, teaches: true, is_you: false, courses: [], invited_at: null, ...over,
  })

  it('locks the email once the tutor has joined and does not send it', async () => {
    mocks.editTutor.mockResolvedValue({ id: 't-1' })
    const onSaved = vi.fn()
    render(<EditTutorDialog open row={row()} onClose={vi.fn()} onSaved={onSaved} />)
    expect(screen.getByLabelText('Email')).toBeDisabled()
    expect(screen.getByText('Michael manages their own email now.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(onSaved).toHaveBeenCalled())
    expect(mocks.editTutor).toHaveBeenCalledWith('t-1', { first_name: 'Michael', last_name: 'Chen', timezone: 'Africa/Lagos' })
  })

  it('lets the email change while the invite is not accepted', async () => {
    mocks.editTutor.mockResolvedValue({ id: 'inv-2' })
    render(<EditTutorDialog open row={row({ kind: 'invitation', status: 'invited' })} onClose={vi.fn()} onSaved={vi.fn()} />)
    const email = screen.getByLabelText('Email')
    expect(email).toBeEnabled()
    fireEvent.change(email, { target: { value: 'new@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(mocks.editTutor).toHaveBeenCalledWith('t-1', expect.objectContaining({ email: 'new@example.com' })))
  })
})
