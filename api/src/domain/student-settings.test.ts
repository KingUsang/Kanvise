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
  it('accepts a phone number with a country code, dropping spaces, dashes and brackets', () => {
    expect(validateStudentProfileUpdate({ phone: '+234 (801) 234-5678' })).toEqual({ errors: [], updates: { phone: '+2348012345678' } })
  })
  it('leaves the stored phone alone when the update does not mention it, so an older number never blocks a name or timezone change', () => {
    expect(validateStudentProfileUpdate({ first_name: 'Cas', timezone: 'Europe/London' })).toEqual({ errors: [], updates: { first_name: 'Cas', timezone: 'Europe/London' } })
  })
  it('clears the phone number when it is empty', () => {
    expect(validateStudentProfileUpdate({ phone: '' }).updates).toEqual({ phone: null })
    expect(validateStudentProfileUpdate({ phone: '   ' }).updates).toEqual({ phone: null })
  })
  it('rejects a phone number the roster would reject, with the roster wording', () => {
    const message = "That phone number doesn't look right. Include the country code."
    for (const phone of ['08012345678', '+12', 'call me', '+0123456789', '+1234567890123456', 42, null]) {
      expect(validateStudentProfileUpdate({ phone })).toEqual({ errors: [message], updates: {} })
    }
  })
})
