import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import type { StaffRow } from '@/lib/team-api'

const mocks = vi.hoisted(() => ({ removePerson: vi.fn() }))
vi.mock('@/lib/team-api', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/team-api')>()), removePerson: mocks.removePerson }))

import { RemoveStaffDialog, removeCopy } from './remove-staff-dialog'

afterEach(cleanup)
beforeEach(() => { vi.clearAllMocks() })

const person = (id: string, first: string, over: Partial<StaffRow> = {}): StaffRow => ({
  id, kind: 'person', first_name: first, last_name: 'Chen', email: `${first}@example.com`, timezone: null, status: 'active', expired: false,
  is_admin: false, teaches: true, is_you: false, courses: [], invited_at: null, ...over,
})
const michael = person('t-1', 'Michael', { courses: [{ id: 'c-1', name: 'Algebra 1' }, { id: 'c-2', name: 'Biology' }] })
const priya = person('t-2', 'Priya', { courses: [{ id: 'c-1', name: 'Algebra 1' }] })
const sam = person('t-3', 'Sam')

const open = (over: Partial<Parameters<typeof RemoveStaffDialog>[0]> = {}) => {
  const props = { open: true, row: michael, mode: 'remove' as const, tutors: [michael, priya, sam], agencyName: 'Science Students Academy', onClose: vi.fn(), onDone: vi.fn(), onAddTutor: vi.fn(), ...over }
  render(<RemoveStaffDialog {...props} />)
  return props
}

describe('Remove a tutor (TM-06)', () => {
  it('uses the spec wording for step 1', () => {
    expect(removeCopy('remove', michael, 'Science Students Academy').title).toBe('Remove Michael Chen from Science Students Academy?')
    expect(removeCopy('remove', michael, 'Science Students Academy').body).toBe("Michael will no longer be able to sign in to Science Students Academy, and an invite they haven't accepted stops working. Their past lessons, summaries and students' work stay, with their name on them.")
    expect(removeCopy('team', sam, 'Science Students Academy').title).toBe('Remove from team?')
    expect(removeCopy('team', person('a', 'Ada', { last_name: 'Obi' }), 'Science Students Academy').body).toBe("Ada Obi will no longer be able to manage Science Students Academy, and an invite they haven't accepted stops working. If they aren't in another account on Kanvise, they can no longer sign in.")
  })

  it('removes straight away when they teach no course', async () => {
    mocks.removePerson.mockResolvedValue({ removed: true, stopped_teaching: false, moved: [] })
    const props = open({ row: sam })
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(props.onDone).toHaveBeenCalled())
    expect(mocks.removePerson).toHaveBeenCalledWith('tutors', 't-3', {})
  })

  it('goes on to choose new tutors when they teach courses, with the first other tutor preselected', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Next: choose new tutors' }))
    expect(screen.getByText("Who teaches Michael's courses now?")).toBeInTheDocument()
    expect(screen.getByLabelText('New tutor for Algebra 1')).toHaveValue('t-2')
    expect(screen.getByLabelText('New tutor for Biology')).toHaveValue('')
    expect(screen.queryByRole('option', { name: 'Michael Chen' })).not.toBeInTheDocument()
  })

  it('keeps Remove and reassign off until every course has a new tutor', async () => {
    mocks.removePerson.mockResolvedValue({ removed: true, stopped_teaching: false, moved: [] })
    const props = open()
    fireEvent.click(screen.getByRole('button', { name: 'Next: choose new tutors' }))
    const confirm = screen.getByRole('button', { name: 'Remove and reassign' })
    expect(confirm).toBeDisabled()
    expect(screen.getByText('Choose a tutor for 1 more course.')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('New tutor for Biology'), { target: { value: 't-3' } })
    expect(confirm).toBeEnabled()
    expect(screen.queryByText(/Choose a tutor for/)).not.toBeInTheDocument()
    fireEvent.click(confirm)
    await waitFor(() => expect(props.onDone).toHaveBeenCalled())
    expect(mocks.removePerson).toHaveBeenCalledWith('tutors', 't-1', { 'c-1': 't-2', 'c-2': 't-3' })
  })

  it('fills every row with Use one tutor for all and goes Back', () => {
    open()
    fireEvent.click(screen.getByRole('button', { name: 'Next: choose new tutors' }))
    fireEvent.change(screen.getByLabelText('Use one tutor for all'), { target: { value: 't-3' } })
    expect(screen.getByLabelText('New tutor for Algebra 1')).toHaveValue('t-3')
    expect(screen.getByLabelText('New tutor for Biology')).toHaveValue('t-3')
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Remove Michael Chen from Science Students Academy?')).toBeInTheDocument()
  })

  it('opens Add a tutor from step 2', () => {
    const props = open()
    fireEvent.click(screen.getByRole('button', { name: 'Next: choose new tutors' }))
    fireEvent.click(screen.getByRole('button', { name: /Add a tutor/ }))
    expect(props.onAddTutor).toHaveBeenCalled()
  })

  it('shows the blocked message when they are teaching now', async () => {
    mocks.removePerson.mockRejectedValue(new ApiRequestError(409, 'Michael is teaching a lesson now. Remove them after it ends.', { code: 'TEACHING_NOW' }))
    open({ row: sam })
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Michael is teaching a lesson now. Remove them after it ends.')).toBeInTheDocument()
  })

  it('moves to step 2 when the server says courses still need a tutor', async () => {
    mocks.removePerson.mockRejectedValue(new ApiRequestError(409, 'Choose a new tutor for every course.', { code: 'REASSIGN_REQUIRED', details: { courses: [{ id: 'c-9', name: 'Physics' }] } }))
    open({ row: sam })
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    expect(await screen.findByLabelText('New tutor for Physics')).toBeInTheDocument()
  })
})

describe('Stop teaching (TM-10)', () => {
  it('says the admin stays an admin', () => {
    const me = person('a-1', 'Michael', { is_admin: true, is_you: true })
    open({ row: me, mode: 'stop' })
    expect(screen.getByText('Stop teaching?')).toBeInTheDocument()
    expect(screen.getByText(/You'll stay an admin\./)).toBeInTheDocument()
    expect(screen.queryByText(/Remove .* from/)).not.toBeInTheDocument()
  })

  it('asks for a new tutor first when they are the only tutor on a course', () => {
    const other = person('a-2', 'Ada', { is_admin: true, courses: [{ id: 'c-1', name: 'Algebra 1' }] })
    open({ row: other, mode: 'stop' })
    expect(screen.getByText('Ada will stay an admin.', { exact: false })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Next: choose new tutors' }))
    expect(screen.getByRole('button', { name: 'Stop teaching and reassign' })).toBeInTheDocument()
  })
})
