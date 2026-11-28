import { describe, expect, it } from 'vitest'
import { ApiRequestError } from '@/lib/api-request'
import { adminConfirmOf, existingPersonOf, reassignNeeded, removedMessage, staffName } from './team-api'

describe('team api helpers', () => {
  it('words the toast after Remove (TM-06)', () => {
    const moved = (name: string) => ({ course_id: 'c', course_name: 'Algebra', tutor_id: 't', tutor_name: name })
    expect(removedMessage('Michael Chen', { removed: true, stopped_teaching: false, moved: [moved('Priya Shah'), moved('Priya Shah')] })).toBe('Michael Chen removed. 2 courses moved to Priya Shah.')
    expect(removedMessage('Michael Chen', { removed: true, stopped_teaching: false, moved: [moved('Priya Shah')] })).toBe('Michael Chen removed. 1 course moved to Priya Shah.')
    expect(removedMessage('Michael Chen', { removed: true, stopped_teaching: false, moved: [] })).toBe('Michael Chen removed.')
    expect(removedMessage('Ada Obi', { removed: false, stopped_teaching: true, moved: [] })).toBe('Ada Obi stopped teaching. They stay an admin.')
  })

  it('reads the details of the failures the dialogs react to', () => {
    expect(adminConfirmOf(new ApiRequestError(409, 'x', { code: 'ADMIN_CONFIRM_REQUIRED', details: { id: 'a', name: 'Ada', is_self: false } }))).toEqual({ id: 'a', name: 'Ada', isSelf: false })
    expect(adminConfirmOf(new Error('x'))).toBeNull()
    expect(existingPersonOf(new ApiRequestError(409, 'x', { code: 'ALREADY_IN_AGENCY', details: { id: 't' } }))).toBe('t')
    expect(reassignNeeded(new ApiRequestError(409, 'x', { code: 'REASSIGN_REQUIRED', details: { courses: [{ id: 'c', name: 'A' }] } }))).toEqual([{ id: 'c', name: 'A' }])
  })

  it('falls back to the email when a name is missing', () => {
    expect(staffName({ first_name: '', last_name: '', email: 'a@b.co' })).toBe('a@b.co')
  })
})
