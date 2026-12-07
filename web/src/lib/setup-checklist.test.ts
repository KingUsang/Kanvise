import { describe, expect, it } from 'vitest'
import { buildSetupChecklist, SETUP_SHIPPED_STEP, type SetupFacts } from './setup-checklist'

const none: SetupFacts = { students: 0, courses: 0, coursePlans: 0, lessons: 0, tutors: 0 }
const build = (overrides: Partial<Parameters<typeof buildSetupChecklist>[0]> = {}) =>
  buildSetupChecklist({ accountType: 'independent', facts: none, skippedSteps: [], ...overrides })

describe('setup checklist', () => {
  it('shows only the rows whose screens have shipped, and none before step 3', () => {
    expect(SETUP_SHIPPED_STEP).toBe(5)
    for (const accountType of ['independent', 'centre'] as const) {
      const checklist = build({ accountType, shippedStep: 2 })
      expect(checklist.rows).toEqual([])
      expect(checklist.total).toBe(0)
      expect(checklist.allDone).toBe(false)
    }
  })

  it('shows Add your students, and for an agency Add a tutor first, with the real step', () => {
    expect(build({ shippedStep: 3 }).rows.map((row) => row.id)).toEqual(['add_students'])
    expect(build({ accountType: 'centre', shippedStep: 3 }).rows.map((row) => row.id)).toEqual(['add_tutor', 'add_students'])
    expect(build({ shippedStep: 3 }).label).toBe('0/1 completed')
    expect(build({ accountType: 'centre', shippedStep: 3 }).label).toBe('0/2 completed')
  })

  it('shows Check your classroom last for an independent tutor, and not for an agency', () => {
    expect(build().rows.map((row) => row.id)).toEqual(['add_students', 'create_course', 'course_plan', 'schedule_lesson', 'check_classroom', 'get_paid'])
    expect(build({ accountType: 'centre' }).rows.map((row) => row.id)).toEqual(['add_tutor', 'add_students', 'create_course', 'course_plan', 'schedule_lesson', 'get_paid'])
    expect(build().label).toBe('0/6 completed')
    expect(build({ accountType: 'centre' }).label).toBe('0/6 completed')
    expect(build().rows.find((row) => row.id === 'schedule_lesson')?.ships).toBeLessThanOrEqual(SETUP_SHIPPED_STEP)
    expect(build().rows.find((row) => row.id === 'check_classroom')?.href).toBe('/class/test')
  })

  it('ticks Get paid once the account has a payout bank account, and it can be skipped', () => {
    const row = (facts: Partial<SetupFacts>, skippedSteps: string[] = []) => build({ facts: { ...none, ...facts }, skippedSteps }).rows.find((item) => item.id === 'get_paid')
    expect(row({})?.state).toBe('todo')
    expect(row({ payoutAccount: true })?.state).toBe('done')
    expect(row({}, ['get_paid'])?.state).toBe('skipped')
    expect(row({})?.opensDialog).toBe(true)
  })

  it('ticks Check your classroom only once the test classroom has been opened', () => {
    const state = (facts: Partial<SetupFacts>) => build({ facts: { ...none, ...facts } }).rows.find((row) => row.id === 'check_classroom')?.state
    expect(state({})).toBe('todo')
    expect(state({ classroomChecked: null })).toBe('todo')
    expect(state({ classroomChecked: true })).toBe('done')
  })

  it('opens the New lesson wizard from Schedule lesson, disabled with a reason until a course exists', () => {
    for (const accountType of ['independent', 'centre'] as const) {
      const row = build({ accountType }).rows.find((item) => item.id === 'schedule_lesson')
      expect(row).toMatchObject({ href: '/dashboard/lessons?new=1', button: 'Schedule lesson', disabledReason: 'Create a course first.' })
      const ready = build({ accountType, facts: { ...none, courses: 1 } }).rows.find((item) => item.id === 'schedule_lesson')
      expect(ready?.disabledReason).toBeNull()
    }
  })

  it('opens the New course wizard from Create course and the Courses page from Build plan, with the reason in text until a course exists', () => {
    const rows = build({ facts: { ...none, students: 1 } }).rows
    expect(rows.find((row) => row.id === 'create_course')).toMatchObject({ href: '/dashboard/courses?new=1', button: 'Create course', disabledReason: null })
    expect(rows.find((row) => row.id === 'course_plan')).toMatchObject({ href: '/dashboard/courses', button: 'Build plan', disabledReason: 'Create a course first.' })
    for (const accountType of ['independent', 'centre'] as const) {
      for (const row of build({ accountType, shippedStep: 5 }).rows) expect(row.href, `${accountType} ${row.id}`).not.toContain('/dashboard/classes')
    }
  })

  it('ticks Create a course for a real course and Build the course plan for a real plan, never for the sample', () => {
    // The API counts only real courses and plans (the sample course is left out), so zero means untouched.
    expect(build({ facts: { ...none, courses: 0, coursePlans: 0 } }).rows.filter((row) => row.state === 'done')).toEqual([])
    const withCourse = build({ facts: { ...none, courses: 1 } }).rows
    expect(withCourse.find((row) => row.id === 'create_course')?.state).toBe('done')
    expect(withCourse.find((row) => row.id === 'course_plan')?.state).toBe('todo')
    const withPlan = build({ facts: { ...none, courses: 1, coursePlans: 1 } }).rows
    expect(withPlan.find((row) => row.id === 'course_plan')?.state).toBe('done')
    // A plan count the API has not reported yet leaves the row unticked.
    expect(build({ facts: { ...none, courses: 1, coursePlans: null } }).rows.find((row) => row.id === 'course_plan')?.state).toBe('todo')
  })

  it('says Add me as a tutor, never I teach too, and offers it beside Add tutor (19 TM-10)', () => {
    const [tutor] = build({ accountType: 'centre' }).rows
    expect(tutor.button).toBe('Add tutor')
    expect(tutor.secondary).toEqual({ label: 'Add me as a tutor', href: '/dashboard/tutors?add=me' })
    expect(tutor.reason).not.toMatch(/I teach too/i)
    expect(tutor.href).toBe('/dashboard/tutors?add=tutor')
  })

  it('counts n of the rows shown, not of six', () => {
    const checklist = build({ shippedStep: 3, facts: { ...none, students: 2 } })
    expect(checklist.label).toBe('1/1 completed')
    expect(checklist.allDone).toBe(true)
    const partial = build({ accountType: 'centre', shippedStep: 3, facts: { ...none, tutors: 1 } })
    expect(partial.label).toBe('1/2 completed')
    expect(partial.rows.map((row) => [row.id, row.state, row.next])).toEqual([['add_tutor', 'done', false], ['add_students', 'todo', true]])
  })

  it('lists six rows for each account type once every step has shipped', () => {
    expect(build({ shippedStep: 5 }).rows.map((row) => row.id)).toEqual(['add_students', 'create_course', 'course_plan', 'schedule_lesson', 'check_classroom', 'get_paid'])
    expect(build({ accountType: 'centre', shippedStep: 5 }).rows.map((row) => row.id)).toEqual(['add_tutor', 'add_students', 'create_course', 'course_plan', 'schedule_lesson', 'get_paid'])
    expect(build({ shippedStep: 5 }).label).toBe('0/6 completed')
  })

  it('marks the first unfinished row Next and explains disabled buttons in text', () => {
    const checklist = build({ shippedStep: 5, facts: { ...none, students: 1 } })
    expect(checklist.rows.filter((row) => row.next).map((row) => row.id)).toEqual(['create_course'])
    expect(checklist.rows.find((row) => row.id === 'course_plan')?.disabledReason).toBe('Create a course first.')
    expect(checklist.rows.find((row) => row.id === 'schedule_lesson')?.disabledReason).toBe('Create a course first.')
    const withCourse = build({ shippedStep: 5, facts: { ...none, students: 1, courses: 1 } })
    expect(withCourse.rows.find((row) => row.id === 'course_plan')?.disabledReason).toBeNull()
  })

  it('counts a skipped course plan as complete, and only that step can be skipped', () => {
    const checklist = build({ shippedStep: 5, facts: { ...none, courses: 1 }, skippedSteps: ['course_plan', 'add_students'] })
    expect(checklist.rows.find((row) => row.id === 'course_plan')?.state).toBe('skipped')
    expect(checklist.rows.find((row) => row.id === 'add_students')?.state).toBe('todo')
    expect(checklist.completed).toBe(2)
  })

  it('leaves a row unticked when its count could not be read', () => {
    const checklist = build({ shippedStep: 3, facts: { ...none, students: null } })
    expect(checklist.rows[0].state).toBe('todo')
  })

  it('does not mention join links before the classroom ships (step 5)', () => {
    const checklist = build({ shippedStep: 5, facts: none })
    for (const row of checklist.rows) expect(`${row.title} ${row.reason} ${row.button}`).not.toMatch(/join/i)
  })
})
