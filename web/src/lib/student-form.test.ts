import { describe, expect, it } from 'vitest'
import { emptyStudentForm, inviteLine, phoneToSend, validateStudentForm } from './student-form'

describe('student form rules', () => {
  it('starts with recording consent unticked', () => {
    expect(emptyStudentForm().recording_consent).toBe(false)
  })

  it('needs one of the two names', () => {
    expect(validateStudentForm(emptyStudentForm()).name).toBe('Add a first or last name.')
    expect(validateStudentForm(emptyStudentForm({ last_name: 'Davis' })).name).toBeUndefined()
  })

  it('checks the email and the phone with the spec wording', () => {
    const errors = validateStudentForm(emptyStudentForm({ first_name: 'Casey', email: 'casey', phone: '0801' }))
    expect(errors.email).toBe("That email doesn't look right.")
    expect(errors.phone).toBe("That phone number doesn't look right. Include the country code.")
    expect(validateStudentForm(emptyStudentForm({ first_name: 'Casey', email: 'casey@example.com', phone: '+234 801 234 5678' }))).toEqual({})
  })

  it('treats a bare pre-filled country code as no phone', () => {
    expect(validateStudentForm(emptyStudentForm({ first_name: 'Casey', phone: '+234' }))).toEqual({})
    expect(phoneToSend('+234')).toBe('')
    expect(phoneToSend('+2348012345678')).toBe('+2348012345678')
  })

  it('shows the invite line only for a valid email', () => {
    expect(inviteLine(emptyStudentForm({ first_name: 'Casey' }))).toBeNull()
    expect(inviteLine(emptyStudentForm({ first_name: 'Casey', email: 'bad' }))).toBeNull()
    expect(inviteLine(emptyStudentForm({ first_name: 'Casey', email: 'casey@example.com' })))
      .toBe("We'll email Casey an invite to set a password and sign in. Lesson emails reach them once they accept.")
  })
})
