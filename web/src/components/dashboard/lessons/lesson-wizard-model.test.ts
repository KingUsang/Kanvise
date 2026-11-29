import { describe, expect, it } from 'vitest'
import { fixtureCourse } from './lesson-fixtures'
import {
  courseDefaults, durationOf, emptyWizardValues, moveStart, nextTopicsLine, repeatOf, tickableStudents, toClashInput, toNewLessonInput, validateCourseStep, validateTimeStep,
  WIZARD_MESSAGES, wizardIsDirty, type WizardValues,
} from './lesson-wizard-model'

const NOW = new Date('2037-03-01T08:00:00Z')

function values(over: Partial<WizardValues> = {}): WizardValues {
  return { ...emptyWizardValues({ zone: 'Africa/Lagos', minutes: 60, now: NOW, courseId: 'c-1', tutorId: 't-1' }), studentIds: ['s-1'], topic: 'Quadratic equations', ...over }
}

describe('opening values', () => {
  it('starts at the next whole hour in the lesson zone with the account\'s lesson length', () => {
    const open = emptyWizardValues({ zone: 'Africa/Lagos', minutes: 45, now: new Date('2037-03-01T08:20:00Z') })
    expect([open.date, open.start, open.end, open.timezone]).toEqual(['2037-03-01', '10:00', '10:45', 'Africa/Lagos'])
    expect(open.weekdays).toEqual([7])
    expect(open.repeat).toBe('none')
  })

  it('takes a slot from the calendar', () => {
    const open = emptyWizardValues({ zone: 'UTC', minutes: 60, now: NOW, date: '2037-03-05', start: '14:30' })
    expect([open.date, open.start, open.end, open.weekdays]).toEqual(['2037-03-05', '14:30', '15:30', [4]])
  })

  it('moves Ends with Starts so the length stays (LW-2)', () => {
    expect(moveStart(values({ start: '10:00', end: '11:30' }), '13:00')).toEqual({ start: '13:00', end: '14:30' })
    expect(durationOf({ start: '10:00', end: '11:30' })).toBe(90)
  })
})

describe('LW-1 course and students', () => {
  const course = fixtureCourse()

  it('ticks everyone who has joined and leaves the invited person unticked', () => {
    expect(tickableStudents(course).map((student) => student.id)).toEqual(['s-1', 's-2'])
    expect(courseDefaults(course, 't-1', 't-1')).toEqual({ studentIds: ['s-1', 's-2'], tutorId: 't-1' })
  })

  it('keeps the tutor already chosen, else the person\'s own, else the first on the course', () => {
    expect(courseDefaults(course, 't-2', 't-1').tutorId).toBe('t-2')
    expect(courseDefaults(course, 'gone', 't-2').tutorId).toBe('t-2')
    expect(courseDefaults(course, 'gone', 'also-gone').tutorId).toBe('t-1')
    expect(courseDefaults(fixtureCourse({ tutors: [] }), '', 't-1').tutorId).toBe('')
    expect(courseDefaults(undefined, 't-1', 't-1')).toEqual({ studentIds: [], tutorId: '' })
  })

  it('asks for a course, then students, then a tutor (admins), with the spec words', () => {
    expect(validateCourseStep({ courseId: '', studentIds: [], tutorId: '' }, true)).toEqual({ course: 'Choose a course.' })
    expect(validateCourseStep({ courseId: 'c-1', studentIds: [], tutorId: '' }, true)).toEqual({ students: 'Choose at least one student.', tutor: 'Choose a tutor.' })
    expect(validateCourseStep({ courseId: 'c-1', studentIds: ['s-1'], tutorId: '' }, false)).toEqual({})
    expect(validateCourseStep({ courseId: 'c-1', studentIds: ['s-1'], tutorId: 't-1' }, true)).toEqual({})
  })
})

describe('LW-2 topic and time', () => {
  it('requires a topic', () => {
    expect(validateTimeStep(values({ topic: '  ' }), NOW)).toEqual({ topic: 'Add a lesson topic.' })
  })

  it('needs the end after the start, a sensible length and a future time, in the lesson zone', () => {
    expect(validateTimeStep(values({ date: '2037-03-02', start: '10:00', end: '10:00' }), NOW).time).toBe(WIZARD_MESSAGES.endBeforeStart)
    expect(validateTimeStep(values({ date: '2037-03-02', start: '10:00', end: '10:10' }), NOW).time).toBe(WIZARD_MESSAGES.length)
    expect(validateTimeStep(values({ date: '2037-03-02', start: '08:00', end: '13:30' }), NOW).time).toBe(WIZARD_MESSAGES.length)
    expect(validateTimeStep(values({ date: '', start: '10:00', end: '11:00' }), NOW).time).toBe(WIZARD_MESSAGES.date)
    // 08:00 UTC is 09:00 in Lagos, so 08:30 Lagos time is already past and 09:30 is not.
    expect(validateTimeStep(values({ date: '2037-03-01', start: '08:30', end: '09:30' }), NOW).time).toBe('Choose a time in the future.')
    expect(validateTimeStep(values({ date: '2037-03-01', start: '09:30', end: '10:30' }), NOW)).toEqual({})
  })

  it('checks the repeat rule', () => {
    expect(validateTimeStep(values({ repeat: 'weekly', weekdays: [] }), NOW).repeat).toBe(WIZARD_MESSAGES.weekdays)
    expect(validateTimeStep(values({ repeat: 'weekly', after: 53 }), NOW).repeat).toBe(WIZARD_MESSAGES.after)
    expect(validateTimeStep(values({ repeat: 'weekly', after: 0 }), NOW).repeat).toBe(WIZARD_MESSAGES.after)
    expect(validateTimeStep(values({ repeat: 'weekly', endsMode: 'on', until: '' }), NOW).repeat).toBe(WIZARD_MESSAGES.until)
    expect(validateTimeStep(values({ date: '2037-03-02', repeat: 'weekly', endsMode: 'on', until: '2037-03-01' }), NOW).repeat).toBe(WIZARD_MESSAGES.until)
    expect(validateTimeStep(values({ repeat: 'weekly', after: 52 }), NOW)).toEqual({})
  })

  it('turns the repeat choice into the API rule', () => {
    expect(repeatOf(values())).toBeNull()
    expect(repeatOf(values({ repeat: 'weekly', weekdays: [3, 1], after: 10 }))).toEqual({ weekdays: [1, 3], every_weeks: 1, after: 10 })
    expect(repeatOf(values({ repeat: 'biweekly', weekdays: [1], endsMode: 'on', until: '2037-06-01' }))).toEqual({ weekdays: [1], every_weeks: 2, until: '2037-06-01' })
    expect(repeatOf(values({ repeat: 'custom', everyWeeks: 3, weekdays: [5], after: 4 }))).toEqual({ weekdays: [5], every_weeks: 3, after: 4 })
  })
})

describe('what is sent', () => {
  it('sends wall time, the zone, the length, the link and the students; the tutor only when an admin chose one', () => {
    const typed = values({ date: '2037-03-02', start: '16:00', end: '17:30', planTopicId: 'p-1', planTopicTitle: 'Quadratic equations', studentIds: ['s-1', 's-2'] })
    expect(toNewLessonInput(typed, true)).toEqual({
      course_id: 'c-1', tutor_id: 't-1', title: 'Quadratic equations', plan_topic_id: 'p-1', student_ids: ['s-1', 's-2'],
      timezone: 'Africa/Lagos', starts_at_local: '2037-03-02T16:00', duration_minutes: 90, repeat: null,
    })
    expect(toNewLessonInput(typed, false)).not.toHaveProperty('tutor_id')
    expect(toNewLessonInput(values({ topic: '  Indices  ' }), false).title).toBe('Indices')
    expect(toClashInput(typed, '')).not.toHaveProperty('tutor_id')
    expect(toClashInput(typed, 't-2')).toMatchObject({ course_id: 'c-1', tutor_id: 't-2', duration_minutes: 90, starts_at_local: '2037-03-02T16:00' })
  })
})

describe('Next topics and discard', () => {
  const people = [{ id: 's-1', first_name: 'Casey', last_name: 'Davis' }, { id: 's-2', first_name: 'Alex', last_name: 'Thompson' }]

  it('names each student\'s Next topic only when they differ', () => {
    const next = [{ title: 'Factorising', student_ids: ['s-1'] }, { title: 'Indices', student_ids: ['s-2'] }]
    expect(nextTopicsLine(next, people, ['s-1', 's-2'])).toBe("Casey's next topic is Factorising; Alex's is Indices.")
    expect(nextTopicsLine(next, people, ['s-1'])).toBe('')
    expect(nextTopicsLine([{ title: 'Factorising', student_ids: ['s-1', 's-2'] }], people, ['s-1', 's-2'])).toBe('')
  })

  it('is dirty once a step was passed, a course picked, a topic typed or a student changed', () => {
    const start = values({ courseId: '', studentIds: [], topic: '' })
    expect(wizardIsDirty(start, start, 0)).toBe(false)
    expect(wizardIsDirty(start, start, 1)).toBe(true)
    expect(wizardIsDirty({ ...start, courseId: 'c-1' }, start, 0)).toBe(true)
    expect(wizardIsDirty({ ...start, topic: 'x' }, start, 0)).toBe(true)
    expect(wizardIsDirty({ ...start, studentIds: ['s-1'] }, start, 0)).toBe(true)
  })
})
