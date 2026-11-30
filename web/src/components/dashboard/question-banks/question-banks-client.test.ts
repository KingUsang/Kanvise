import { describe, expect, it } from 'vitest'
import { buildQuestionBankCreatePayload, buildQuestionContent, buildQuestionOptions, courseOptionLabel } from './question-banks-client'
import { canAccessDashboardPath, getDashboardAccess, getDashboardNavItems } from '@/config/dashboard-navigation'

describe('question-bank authoring helpers', () => {
  it('keeps the correct answer attached to its original option when blank rows are removed', () => {
    expect(buildQuestionOptions(['', 'Mercury', 'Venus', ''], 1)).toEqual([
      {
        plain_text: 'Mercury',
        content_blocks: [{ type: 'text', text: 'Mercury' }],
        is_correct: true,
      },
      {
        plain_text: 'Venus',
        content_blocks: [{ type: 'text', text: 'Venus' }],
        is_correct: false,
      },
    ])
  })

  it('builds normalized equation and chemistry blocks', () => {
    expect(buildQuestionContent(' Solve this ', 'equation', ' x^2 = 4 ')).toEqual([
      { type: 'text', text: 'Solve this' },
      { type: 'equation', latex: 'x^2 = 4' },
    ])
    expect(buildQuestionContent('Balance', 'chemistry', String.raw`\ce{H2 + O2 -> H2O}`)[1]).toEqual({
      type: 'chemistry', latex: String.raw`\ce{H2 + O2 -> H2O}`,
    })
    expect(buildQuestionContent('', 'none', '')).toEqual([])
  })

  it('creates a private-by-default bank using only its required name', () => {
    const form = new FormData()
    form.set('name', '  JAMB Physics  ')
    form.set('description', 'Ignored optional setup field')
    expect(buildQuestionBankCreatePayload(form)).toEqual({ name: 'JAMB Physics' })
  })

  it('disambiguates duplicate subjects with their parent programme', () => {
    expect(courseOptionLabel({ id: '1', name: 'Mathematics', programme: { name: 'JAMB 2027' } })).toBe('JAMB 2027 — Mathematics')
    expect(courseOptionLabel({ id: '2', name: 'Mathematics' })).toBe('Mathematics')
  })

  it('keeps question banks open to admins, tutors, and combined admin-tutors', () => {
    // Question banks are not a sidebar item in the redesign (SH-02); the route stays open to staff.
    expect(canAccessDashboardPath('/dashboard/question-banks', { isAdmin: true, isTutor: false })).toBe(true)
    expect(canAccessDashboardPath('/dashboard/question-banks', { isAdmin: false, isTutor: true })).toBe(true)
    expect(canAccessDashboardPath('/dashboard/question-banks', { isAdmin: true, isTutor: true })).toBe(true)
  })

  it('classifies nested dashboard routes using their parent page privileges', () => {
    expect(getDashboardAccess('/dashboard/payments')).toBe('admin')
    expect(getDashboardAccess('/dashboard/mocks/mock-1/results')).toBe('shared')
    expect(getDashboardAccess('/dashboard/assignments/assignment-1/submissions')).toBe('shared')
    expect(canAccessDashboardPath('/dashboard/payments', { isAdmin: false, isTutor: true })).toBe(false)
    expect(canAccessDashboardPath('/dashboard/assignments', { isAdmin: true, isTutor: false })).toBe(true)
    expect(canAccessDashboardPath('/dashboard/assignments', { isAdmin: true, isTutor: true })).toBe(true)
    // The old course files page redirects to Resources, which every staff member reaches (15).
    expect(canAccessDashboardPath('/dashboard/notes', { isAdmin: true, isTutor: false })).toBe(true)
  })

  it('keeps the operational timetable centre-only and out of the sidebar', () => {
    const independent = { isAdmin: true, isTutor: true, organisationType: 'independent' as const }
    const centre = { isAdmin: true, isTutor: false, organisationType: 'centre' as const }
    expect(getDashboardNavItems(independent).some(item => item.href === '/dashboard/timetable')).toBe(false)
    expect(canAccessDashboardPath('/dashboard/timetable', independent)).toBe(false)
    // The owner took Timetable out of the sidebar in step 4b; the page still opens by URL for a centre.
    expect(getDashboardNavItems(centre).some(item => item.href === '/dashboard/timetable')).toBe(false)
    expect(canAccessDashboardPath('/dashboard/timetable', centre)).toBe(true)
  })

  it('keeps a new Admin inside tutoring account setup until a tutoring account is created', () => {
    const onboarding = { isAdmin: true, isTutor: false, setupRequired: true }
    expect(getDashboardNavItems(onboarding).map(item => item.href)).toEqual(['/dashboard/school-setup'])
    expect(canAccessDashboardPath('/dashboard/school-setup', onboarding)).toBe(true)
    expect(canAccessDashboardPath('/dashboard/classes', onboarding)).toBe(false)
  })
})
