import { describe, expect, it } from 'vitest'
import { loginHref, postAuthDestination, studentRegisterHref } from './auth-continuation'

describe('postAuthDestination', () => {
  it('returns a signed-in learner to the exact safe destination', () => {
    expect(postAuthDestination({ role: 'student', redirect: '/mock/biology?checkout=true#offer' }))
      .toBe('/mock/biology?checkout=true#offer')
  })

  it('does not send staff accounts into a learner purchase flow', () => {
    expect(postAuthDestination({ role: 'tutor', redirect: '/mock/biology' })).toBe('/dashboard')
  })

  it('preserves invite acceptance for an existing account', () => {
    expect(postAuthDestination({ role: 'student', redirect: '/invite?token=invite-token' }))
      .toBe('/invite?token=invite-token')
  })

  it('keeps durable invite acceptance and staff dashboard deep links for staff, while dropping /join and student routes', () => {
    expect(postAuthDestination({ role: 'tutor', redirect: '/invite?token=invite-token' }))
      .toBe('/invite?token=invite-token')
    expect(postAuthDestination({ role: 'tutor', redirect: '/dashboard/courses' }))
      .toBe('/dashboard/courses')
    expect(postAuthDestination({ role: 'admin', schoolId: 'school-1', redirect: '/dashboard/lessons/123' }))
      .toBe('/dashboard/lessons/123')
    expect(postAuthDestination({ role: 'tutor', redirect: '/dashboard/student' }))
      .toBe('/dashboard')
    expect(postAuthDestination({ role: 'tutor', redirect: '/join?token=legacy' })).toBe('/dashboard')
  })

  it('keeps an agency administrator without an agency in setup', () => {
    expect(postAuthDestination({ role: 'admin', schoolId: null, redirect: '/mock/biology' }))
      .toBe('/dashboard/school-setup')
  })

  it('rejects external redirects', () => {
    expect(postAuthDestination({ role: 'student', redirect: '//evil.example/steal' }))
      .toBe('/dashboard/student')
  })
})

describe('auth flow links', () => {
  it('carries learner flow, intent and exact continuation through login', () => {
    expect(loginHref({ redirect: '/mock/biology?checkout=true', flow: 'student', intent: 'one-time-intent' }))
      .toBe('/auth/login?redirect=%2Fmock%2Fbiology%3Fcheckout%3Dtrue&flow=student&intent=one-time-intent')
  })

  it('carries the intent back to learner registration', () => {
    expect(studentRegisterHref({ redirect: '/mock/biology', intent: 'one-time-intent' }))
      .toBe('/auth/register/student?intent=one-time-intent&return_to=%2Fmock%2Fbiology')
  })
})
