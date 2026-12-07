import { describe, expect, it } from 'vitest'
import { fixtureCourse } from './lesson-fixtures'
import {
  clockChangeNotices, courseDefaults, duplicateStart, durationOf, emptyWizardValues, moveStart, nextTopicsLine, prefillValues, repeatOf, seriesStarts, studentTimeRows,
  tickableStudents, toClashInput, toNewLessonInput, toOneOffInput, validateStudentStep, validateTimeStep,
  WIZARD_MESSAGES, wizardIsDirty, type WizardValues,
} from './lesson-wizard-model'

const NOW = new Date('2037-03-01T08:00:00Z')

function values(over: Partial<WizardValues> = {}): WizardValues {
  return { ...emptyWizardValues({ zone: 'Africa/Lagos', minutes: 60, now: NOW, courseId: 'c-1', tutorId: 't-1' }), studentIds: ['s-1'], topic: 'Quadratic equations', ...over }
}

describe('opening values', () => {
  it('starts at the next whole hour in the lesson zone with the account\'s lesson length', () => {
    const open = emptyWizardValues({ zone: 'Africa/Lagos', minutes: 45, now: new Date('2037-03-01T08:20:00Z') })
    expect([open.start, open.end, open.timezone]).toEqual(['2037-03-01T10:00', '2037-03-01T10:45', 'Africa/Lagos'])
    expect(open.weekdays).toEqual([7])
    expect(open.repeat).toBe('none')
  })

  it('takes a slot from the calendar', () => {
    const open = emptyWizardValues({ zone: 'UTC', minutes: 60, now: NOW, date: '2037-03-05', start: '14:30' })
    expect([open.start, open.end, open.weekdays]).toEqual(['2037-03-05T14:30', '2037-03-05T15:30', [4]])
  })

  it('moves Ends with Starts so the length stays (LW-2)', () => {
    expect(moveStart(values({ start: '2037-03-02T10:00', end: '2037-03-02T11:30' }), '2037-03-04T13:00', 'Africa/Lagos')).toEqual({ start: '2037-03-04T13:00', end: '2037-03-04T14:30' })
    expect(durationOf({ start: '2037-03-02T10:00', end: '2037-03-02T11:30' }, 'Africa/Lagos')).toBe(90)
  })

  it('lets a lesson run past midnight: the length counts across the day change', () => {
    expect(durationOf({ start: '2037-03-02T23:00', end: '2037-03-03T01:00' }, 'Africa/Lagos')).toBe(120)
    expect(moveStart(values({ start: '2037-03-02T23:00', end: '2037-03-03T01:00' }), '2037-03-02T23:30', 'Africa/Lagos')).toEqual({ start: '2037-03-02T23:30', end: '2037-03-03T01:30' })
    expect(emptyWizardValues({ zone: 'Africa/Lagos', minutes: 120, now: new Date('2037-03-02T21:20:00Z') })).toMatchObject({ start: '2037-03-02T23:00', end: '2037-03-03T01:00' })
  })
})

describe('lengths across a clock change (London)', () => {
  // London clocks go forward at 01:00 on Sunday 29 March 2037, so 00:00 to 03:00 on the wall is two real hours.
  it('counts real minutes between Starts and Ends', () => {
    expect(durationOf({ start: '2037-03-29T00:00', end: '2037-03-29T03:00' }, 'Europe/London')).toBe(120)
    expect(durationOf({ start: '2037-03-28T23:00', end: '2037-03-29T03:00' }, 'Europe/London')).toBe(180)
    // Clocks go back at 02:00 on Sunday 25 October 2037, so 00:00 to 03:00 is four real hours.
    expect(durationOf({ start: '2037-10-25T00:00', end: '2037-10-25T03:00' }, 'Europe/London')).toBe(240)
  })

  it('keeps the length when Starts moves, and puts Ends where the real time lands', () => {
    expect(moveStart({ start: '2037-03-27T00:00', end: '2037-03-27T02:00' }, '2037-03-29T00:00', 'Europe/London')).toEqual({ start: '2037-03-29T00:00', end: '2037-03-29T03:00' })
    expect(moveStart({ start: '2037-03-29T00:00', end: '2037-03-29T03:00' }, '2037-03-30T10:00', 'Europe/London')).toEqual({ start: '2037-03-30T10:00', end: '2037-03-30T12:00' })
  })

  it('sends the real length to the server', () => {
    const input = toNewLessonInput(values({ timezone: 'Europe/London', start: '2037-03-29T00:00', end: '2037-03-29T03:00' }), false)
    expect(input.duration_minutes).toBe(120)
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

  it('asks for the course with the lesson, then students and a tutor (admins)', () => {
    expect(validateTimeStep(values({ courseId: '' }), NOW)).toEqual({ course: 'Choose a course.' })
    expect(validateStudentStep({ studentIds: [], tutorId: '' }, true)).toEqual({ students: 'Choose at least one student.', tutor: 'Choose a tutor.' })
    expect(validateStudentStep({ studentIds: ['s-1'], tutorId: '' }, false)).toEqual({})
  })

  it('lets a one-off lesson have nobody on it, and start now without a time', () => {
    expect(validateStudentStep({ mode: 'one_off', studentIds: [], tutorId: '' }, false)).toEqual({})
    const now = values({ mode: 'one_off', startNow: true, studentIds: [], start: '2001-01-01T09:00', end: '2001-01-01T10:00' })
    expect(validateTimeStep(now, NOW)).toEqual({})
    expect(toOneOffInput(now, false)).toMatchObject({ allow_empty: true, duration_minutes: 60 })
    expect(toOneOffInput(now, false).starts_at_local > '2001-01-01T09:00').toBe(true)
  })
})

describe('LW-2 topic and time', () => {
  it('requires a topic', () => {
    expect(validateTimeStep(values({ topic: '  ' }), NOW)).toEqual({ topic: 'Add a lesson topic.' })
  })

  it('needs the end after the start, a sensible length and a future time, in the lesson zone', () => {
    expect(validateTimeStep(values({ start: '2037-03-02T10:00', end: '2037-03-02T10:00' }), NOW).time).toBe(WIZARD_MESSAGES.endBeforeStart)
    expect(validateTimeStep(values({ start: '2037-03-02T10:00', end: '2037-03-02T10:10' }), NOW).time).toBe(WIZARD_MESSAGES.length)
    expect(validateTimeStep(values({ start: '2037-03-02T08:00', end: '2037-03-02T13:30' }), NOW).time).toBe(WIZARD_MESSAGES.length)
    expect(validateTimeStep(values({ start: '', end: '' }), NOW).time).toBe(WIZARD_MESSAGES.date)
    expect(validateTimeStep(values({ start: '2037-03-02T10:00', end: '' }), NOW).time).toBe(WIZARD_MESSAGES.endMissing)
    // 08:00 UTC is 09:00 in Lagos, so 08:30 Lagos time is already past and 09:30 is not.
    expect(validateTimeStep(values({ start: '2037-03-01T08:30', end: '2037-03-01T09:30' }), NOW).time).toBe('Choose a time in the future.')
    expect(validateTimeStep(values({ start: '2037-03-01T09:30', end: '2037-03-01T10:30' }), NOW)).toEqual({})
  })

  it('accepts any hour and a lesson that ends the next day, with no time-of-day limit', () => {
    expect(validateTimeStep(values({ start: '2037-03-02T23:00', end: '2037-03-03T01:00' }), NOW)).toEqual({})
    expect(validateTimeStep(values({ start: '2037-03-02T00:00', end: '2037-03-02T01:00' }), NOW)).toEqual({})
    expect(validateTimeStep(values({ start: '2037-03-02T22:00', end: '2037-03-03T02:00' }), NOW)).toEqual({})
    // 15 minutes to 4 hours is the only length rule, and it counts across midnight.
    expect(validateTimeStep(values({ start: '2037-03-02T22:00', end: '2037-03-03T02:30' }), NOW).time).toBe(WIZARD_MESSAGES.length)
    expect(validateTimeStep(values({ start: '2037-03-02T23:00', end: '2037-03-02T01:00' }), NOW).time).toBe(WIZARD_MESSAGES.endBeforeStart)
  })

  it('checks the repeat rule', () => {
    expect(validateTimeStep(values({ repeat: 'weekly', weekdays: [] }), NOW).repeat).toBe(WIZARD_MESSAGES.weekdays)
    expect(validateTimeStep(values({ repeat: 'weekly', after: 53 }), NOW).repeat).toBe(WIZARD_MESSAGES.after)
    expect(validateTimeStep(values({ repeat: 'weekly', after: 0 }), NOW).repeat).toBe(WIZARD_MESSAGES.after)
    expect(validateTimeStep(values({ repeat: 'weekly', endsMode: 'on', until: '' }), NOW).repeat).toBe(WIZARD_MESSAGES.until)
    expect(validateTimeStep(values({ start: '2037-03-02T16:00', end: '2037-03-02T17:00', repeat: 'weekly', endsMode: 'on', until: '2037-03-01' }), NOW).repeat).toBe(WIZARD_MESSAGES.until)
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
    const typed = values({ start: '2037-03-02T16:00', end: '2037-03-02T17:30', planTopicId: 'p-1', planTopicTitle: 'Quadratic equations', studentIds: ['s-1', 's-2'] })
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

describe('what is sent for a lesson that crosses midnight', () => {
  it('sends the start wall time and a length that counts across the day change', () => {
    const late = values({ start: '2037-03-02T23:00', end: '2037-03-03T01:00' })
    expect(toNewLessonInput(late, false)).toMatchObject({ starts_at_local: '2037-03-02T23:00', duration_minutes: 120 })
    expect(toClashInput(late, '')).toMatchObject({ starts_at_local: '2037-03-02T23:00', duration_minutes: 120 })
  })
})

describe('LW-3 student times and clock changes', () => {
  const casey = { id: 's-2', first_name: 'Casey', last_name: 'Davis', timezone: 'Europe/London' }
  const alex = { id: 's-1', first_name: 'Alex', last_name: 'Thompson', timezone: null }
  const lagos = (over: Partial<WizardValues> = {}) => values({ start: '2037-03-24T16:00', end: '2037-03-24T17:00', studentIds: ['s-1', 's-2'], ...over })

  it('names the time for each student whose zone shows another time', () => {
    expect(studentTimeRows(lagos(), [alex, casey])).toEqual(['Casey: 3:00 PM London time.'])
    expect(studentTimeRows(lagos({ studentIds: ['s-1'] }), [alex, casey])).toEqual([])
    // Same clock at that moment, so nothing to say.
    expect(studentTimeRows(lagos({ start: '2037-03-31T15:00', end: '2037-03-31T16:00' }), [{ ...casey, timezone: 'Africa/Lagos' }])).toEqual([])
  })

  it('lists the lessons of a weekly series, a Monday to Sunday week at a time', () => {
    const weekly = lagos({ repeat: 'weekly', weekdays: [2], after: 3 })
    expect(seriesStarts(weekly)).toEqual(['2037-03-24T16:00', '2037-03-31T16:00', '2037-04-07T16:00'])
    expect(seriesStarts(lagos({ repeat: 'biweekly', weekdays: [2, 4], after: 3 }))).toEqual(['2037-03-24T16:00', '2037-03-26T16:00', '2037-04-07T16:00'])
    expect(seriesStarts(lagos())).toEqual(['2037-03-24T16:00'])
  })

  it('warns when London clocks change inside the series (29 Mar 2037)', () => {
    const series = lagos({ repeat: 'weekly', weekdays: [2], after: 4 })
    expect(clockChangeNotices(series, [alex, casey])).toEqual([
      'London clocks change on 29 Mar. From then on this lesson is at 4:00 PM for Casey (it stays 4:00 PM in Lagos).',
    ])
  })

  it('says nothing when the series stays on one side of the change, does not repeat, or the student has no zone', () => {
    expect(clockChangeNotices(lagos({ start: '2037-03-10T16:00', end: '2037-03-10T17:00', repeat: 'weekly', weekdays: [2], after: 2 }), [casey])).toEqual([])
    expect(clockChangeNotices(lagos(), [casey])).toEqual([])
    expect(clockChangeNotices(lagos({ repeat: 'weekly', weekdays: [2], after: 4 }), [alex])).toEqual([])
    expect(clockChangeNotices(lagos({ repeat: 'weekly', weekdays: [2], after: 4, studentIds: ['s-1'] }), [alex, casey])).toEqual([])
  })

  it('names the lesson zone when its clocks are the ones that change', () => {
    const london = values({ timezone: 'Europe/London', start: '2037-03-24T16:00', end: '2037-03-24T17:00', studentIds: ['s-2'], repeat: 'weekly', weekdays: [2], after: 4 })
    expect(clockChangeNotices(london, [{ ...casey, timezone: 'Africa/Lagos' }])).toEqual([
      'London clocks change on 29 Mar. From then on this lesson is at 4:00 PM for Casey (it stays 4:00 PM in London).',
    ])
  })
})

describe('Duplicate prefill (LP-01)', () => {
  it('copies the course, students, tutor, topic and length one week later at the same wall time', () => {
    const next = duplicateStart('2037-03-02T15:00:00.000Z', 'Africa/Lagos', NOW)
    expect(next).toBe('2037-03-09T16:00')
    const prefill = prefillValues({ courseId: 'c-1', studentIds: ['s-1'], tutorId: 't-1', topic: 'Factorising', planTopicId: 'p-1', timezone: 'Africa/Lagos', start: next, minutes: 90 })
    expect(prefill).toMatchObject({ courseId: 'c-1', studentIds: ['s-1'], tutorId: 't-1', topic: 'Factorising', planTopicId: 'p-1', planTopicTitle: 'Factorising', start: '2037-03-09T16:00', end: '2037-03-09T17:30', weekdays: [1] })
    // A series is never copied.
    expect(prefill).not.toHaveProperty('repeat')
  })

  it('keeps the wall time across a clock change and skips ahead when a week later is already past', () => {
    expect(duplicateStart('2037-03-24T16:00:00.000Z', 'Europe/London', NOW)).toBe('2037-03-31T16:00')
    // NOW is 09:00 on Mon 1 Mar in Lagos, so a lesson on 1 Feb moves to 4:00 PM that same Monday, the first week that is not past.
    expect(duplicateStart('2037-02-01T15:00:00.000Z', 'Africa/Lagos', NOW)).toBe('2037-03-01T16:00')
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

describe('Record this lesson', () => {
  const base = () => ({ ...emptyWizardValues({ zone: 'UTC', minutes: 60, mode: 'one_off' }), topic: 'Taster' })
  it('is off unless chosen, and only goes with a free lesson that has nobody on it', () => {
    expect(toOneOffInput(base(), false)).not.toHaveProperty('record')
    expect(toOneOffInput({ ...base(), record: true }, false)).toMatchObject({ record: true })
    expect(toOneOffInput({ ...base(), record: true, studentIds: ['a'] }, false)).not.toHaveProperty('record')
  })
})
