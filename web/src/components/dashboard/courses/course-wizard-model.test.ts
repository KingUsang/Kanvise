import { describe, expect, it } from 'vitest'
import { courseColors } from '@/components/ui/course-swatch'
import {
  effectiveName, emptyWizardValues, filterByName, pickStartColour, selectedLabel, startsOneToOne, subjectOptions, toNewCourseInput,
  validateNameStep, validatePeopleStep, WIZARD_MESSAGES, wizardIsDirty, type WizardStudent, type WizardValues,
} from './course-wizard-model'

const base = (over: Partial<WizardValues> = {}): WizardValues => ({ ...emptyWizardValues('teal'), ...over })
const students: WizardStudent[] = [
  { id: 's1', name: 'Alex Thompson', hasEmail: true },
  { id: 's2', name: 'Casey Davis', hasEmail: false },
]

describe('wizard validation (04 CW-1, CW-2)', () => {
  it('asks for a name and a subject in the words of the spec', () => {
    expect(validateNameStep({ name: '', subject: '', isTrial: false })).toEqual({ name: 'Add a course name.', subject: 'Choose a subject.' })
    expect(WIZARD_MESSAGES.name).toBe('Add a course name.')
    expect(WIZARD_MESSAGES.subject).toBe('Choose a subject.')
  })

  it('needs 2 to 80 characters, and counts spaces as nothing', () => {
    expect(validateNameStep({ name: 'A', subject: 'Maths', isTrial: false }).name).toBe('Add a course name.')
    expect(validateNameStep({ name: '   ', subject: 'Maths', isTrial: false }).name).toBe('Add a course name.')
    expect(validateNameStep({ name: 'Al', subject: 'Maths', isTrial: false })).toEqual({})
  })

  it('lets a trial leave the name empty, but not a single letter', () => {
    expect(validateNameStep({ name: '', subject: 'Maths', isTrial: true })).toEqual({})
    expect(validateNameStep({ name: 'A', subject: 'Maths', isTrial: true }).name).toBe('Add a course name.')
  })

  it('needs a student, and for an agency admin a tutor too', () => {
    expect(validatePeopleStep({ studentIds: [], tutorIds: [] }, false)).toEqual({ students: 'Choose at least one student.' })
    expect(validatePeopleStep({ studentIds: [], tutorIds: [] }, true)).toEqual({ students: 'Choose at least one student.', tutors: 'Choose at least one tutor.' })
    expect(validatePeopleStep({ studentIds: ['s1'], tutorIds: [] }, false)).toEqual({})
    expect(validatePeopleStep({ studentIds: ['s1'], tutorIds: ['t1'] }, true)).toEqual({})
  })
})

describe('start colour (CW-1)', () => {
  it('has 11 colours and none of them is orange', () => {
    expect(courseColors).toHaveLength(11)
    expect(courseColors.some((colour) => /orange/.test(colour))).toBe(false)
  })

  it('picks at random among the colours no course uses', () => {
    const used = ['indigo', 'teal', 'purple', 'pink', 'amber', 'green', 'blue', 'slate']
    expect(pickStartColour(used, () => 0)).toBe('rose')
    expect(pickStartColour(used, () => 0.5)).toBe('cyan')
    expect(pickStartColour(used, () => 0.99)).toBe('lime')
    for (let index = 0; index < 20; index += 1) expect(['rose', 'cyan', 'lime']).toContain(pickStartColour(used))
  })

  it('falls back to the least used colours when every colour is taken, and ignores colours it does not know', () => {
    const all = courseColors.flatMap((colour) => (colour === 'lime' ? [] : [colour, colour]))
    expect(pickStartColour([...all, 'not-a-colour', null], () => 0.5)).toBe('lime')
    expect(courseColors).toContain(pickStartColour([], () => 0.3))
  })
})

describe('subject list (CW-1)', () => {
  it('puts the onboarding subjects first, then subjects in use, then the common ones, without repeats', () => {
    const options = subjectOptions(['Physics', 'Latin'], ['mathematics', 'Physics'])
    expect(options.slice(0, 3)).toEqual(['Physics', 'Latin', 'mathematics'])
    expect(options.filter((subject) => subject.toLowerCase() === 'mathematics')).toHaveLength(1)
    expect(options).toContain('English')
    expect(new Set(options.map((subject) => subject.toLowerCase())).size).toBe(options.length)
  })
})

describe('one-to-one default (ONB-04)', () => {
  it('starts with the single picker only for one-to-one teaching', () => {
    expect(startsOneToOne('one_to_one')).toBe(true)
    for (const other of ['small_groups', 'both', null, undefined]) expect(startsOneToOne(other)).toBe(false)
  })
})

describe('what the wizard sends', () => {
  it('names a trial after its first student when the name is empty', () => {
    expect(effectiveName(base({ isTrial: true, studentIds: ['s2', 's1'] }), students)).toBe('Trial: Casey Davis')
    expect(effectiveName(base({ isTrial: true, name: 'First lesson', studentIds: ['s1'] }), students)).toBe('First lesson')
    expect(effectiveName(base({ isTrial: false, name: '  Algebra 1 ' }), students)).toBe('Algebra 1')
  })

  it('builds the create request, and sends no tutors for an independent tutor', () => {
    const values = base({ name: 'Algebra 1', subject: ' Mathematics ', description: '  ', studentIds: ['s1'], tutorIds: ['t1'], colour: 'rose' })
    expect(toNewCourseInput(values, students, true)).toEqual({
      name: 'Algebra 1', subject: 'Mathematics', description: null, colour: 'rose', is_trial: false, student_ids: ['s1'], tutor_ids: ['t1'],
    })
    expect(toNewCourseInput(values, students, false).tutor_ids).toEqual([])
  })
})

describe('closing the wizard', () => {
  const start = base()
  it('asks only when something was typed or chosen', () => {
    expect(wizardIsDirty(base(), start, 0)).toBe(false)
    expect(wizardIsDirty(base({ name: 'A' }), start, 0)).toBe(true)
    expect(wizardIsDirty(base({ description: 'x' }), start, 0)).toBe(true)
    expect(wizardIsDirty(base({ subject: 'Maths' }), start, 0)).toBe(true)
    expect(wizardIsDirty(base({ isTrial: true }), start, 0)).toBe(true)
    expect(wizardIsDirty(base({ colour: 'rose' }), start, 0)).toBe(true)
    expect(wizardIsDirty(base({ studentIds: ['s1'] }), start, 1)).toBe(true)
    expect(wizardIsDirty(base(), start, 1)).toBe(true)
  })
})

describe('student list helpers', () => {
  it('filters by name without case', () => {
    expect(filterByName(students, 'CASEY').map((student) => student.id)).toEqual(['s2'])
    expect(filterByName(students, '  ')).toHaveLength(2)
  })
  it('reads 0 of 12 selected', () => {
    expect(selectedLabel(0, 12)).toBe('0 of 12 selected')
  })
})
