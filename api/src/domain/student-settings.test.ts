import { describe, expect, it } from 'vitest'
import { validateStudentProfileUpdate } from './student-settings'

describe('student profile updates', () => {
  it('allows only supported profile fields', () => {
    const result = validateStudentProfileUpdate({ first_name: ' Ada ', bio: 'Learner', role: 'admin', school_id: 'other' })
    expect(result).toEqual({ errors: [], updates: { first_name: 'Ada', bio: 'Learner' } })
  })
  it('rejects blank names and oversized biographies', () => {
    const result = validateStudentProfileUpdate({ last_name: ' ', bio: 'x'.repeat(501) })
    expect(result.errors).toHaveLength(2)
  })
  it('accepts a real timezone, clears an empty one and rejects an unknown one', () => {
    expect(validateStudentProfileUpdate({ timezone: 'Africa/Lagos' }).updates).toEqual({ timezone: 'Africa/Lagos' })
    expect(validateStudentProfileUpdate({ timezone: '' }).updates).toEqual({ timezone: null })
    expect(validateStudentProfileUpdate({ timezone: 'Mars/Base' }).errors).toHaveLength(1)
  })
})
