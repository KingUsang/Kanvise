import { describe, expect, it } from 'vitest'
import {
  inviterFirstName, splitFullName, studentExpiredMessage, studentInvitationLine, studentInvitationTitle, studentWelcomeLine,
} from './student-invitation'

describe('student invitation wording (09 SA-01)', () => {
  it('uses the tutor first name from the invitation, and a plain fallback', () => {
    expect(inviterFirstName({ invited_by_name: 'Michael Chen' })).toBe('Michael')
    expect(inviterFirstName({ invited_by_name: 'Your agency administrator' })).toBe('your tutor')
    expect(inviterFirstName({})).toBe('your tutor')
    expect(inviterFirstName(null)).toBe('your tutor')
  })

  it('writes the invitation, expired and welcome lines exactly as the spec does', () => {
    expect(studentInvitationTitle('Michael')).toBe('Michael has invited you to Kanvise.')
    expect(studentInvitationTitle('your tutor')).toBe('Your tutor has invited you to Kanvise.')
    expect(studentInvitationLine('Michael')).toBe("You'll see your lessons, homework and what Michael says after each lesson.")
    expect(studentExpiredMessage('Michael')).toBe('This invitation has expired. Ask Michael to send a new one.')
    expect(studentWelcomeLine('Casey', 'Michael')).toBe("Hi Casey, I'm Kavi. This is where your lessons with Michael live.")
    expect(studentWelcomeLine('', 'your tutor')).toBe("Hi, I'm Kavi. This is where your lessons with your tutor live.")
  })

  it('splits a full name into first and last', () => {
    expect(splitFullName('Casey Anne Davis')).toEqual({ firstName: 'Casey Anne', lastName: 'Davis' })
    expect(splitFullName('Casey')).toEqual({ firstName: '', lastName: '' })
  })
})
