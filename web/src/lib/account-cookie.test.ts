import { describe, expect, it } from 'vitest'
import { appForMembershipRole, appHome, appRole, isStudentAppPath, parseAccountApp } from './account-cookie'

describe('which app the selected account opens', () => {
  it('maps membership roles to an app: learner and student are the student app, the rest are staff', () => {
    expect(appForMembershipRole('learner')).toBe('student')
    expect(appForMembershipRole('student')).toBe('student')
    expect(appForMembershipRole('tutor')).toBe('staff')
    expect(appForMembershipRole('admin')).toBe('staff')
    expect(appForMembershipRole(undefined)).toBe('staff')
  })

  it('knows each app home and which paths are in the student app', () => {
    expect(appHome('student')).toBe('/dashboard/student')
    expect(appHome('staff')).toBe('/dashboard')
    expect(isStudentAppPath('/dashboard/student')).toBe(true)
    expect(isStudentAppPath('/dashboard/student/me')).toBe(true)
    expect(isStudentAppPath('/dashboard/students')).toBe(false)
    expect(isStudentAppPath('/dashboard')).toBe(false)
  })

  it('accepts only student or staff as a hint', () => {
    expect(parseAccountApp('student')).toBe('student')
    expect(parseAccountApp('staff')).toBe('staff')
    expect(parseAccountApp('admin')).toBeNull()
    expect(parseAccountApp(undefined)).toBeNull()
  })
})

describe('appRole (the decision middleware and the layout use)', () => {
  it('lets the hint win over the sign-in claim', () => {
    expect(appRole('tutor', 'student')).toBe('student')
    expect(appRole('admin', 'student')).toBe('student')
    expect(appRole('student', 'staff')).toBe('tutor')
  })

  it('keeps the claim role for a staff hint on a staff claim', () => {
    expect(appRole('admin', 'staff')).toBe('admin')
    expect(appRole('tutor', 'staff')).toBe('tutor')
  })

  it('falls back to the claim when there is no hint', () => {
    expect(appRole('student', null)).toBe('student')
    expect(appRole('tutor', null)).toBe('tutor')
  })
})
