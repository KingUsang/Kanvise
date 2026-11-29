import { describe, expect, it } from 'vitest'
import { canOpenStudent, planProgressText, studentAvatars, studentsLabel, studentStatusLine, subjectLevel, trialName, tutorsLabel } from './courses-format'

const person = (first: string, last = 'Lee') => ({ first_name: first, last_name: last })

describe('course wording', () => {
  it('names the students: the name for one, a count for more, None otherwise', () => {
    expect(studentsLabel([])).toBe('No students')
    expect(studentsLabel([person('Alex', 'Thompson')])).toBe('Alex Thompson')
    expect(studentsLabel([person('A'), person('B')])).toBe('2 students')
    // More students than were sent with the row.
    expect(studentsLabel([person('A')], 5)).toBe('5 students')
  })

  it('writes plan progress, or No plan yet', () => {
    expect(planProgressText(null)).toBe('No plan yet')
    expect(planProgressText({ covered: 12, total: 32 })).toBe('12 of 32 topics covered')
    expect(planProgressText({ covered: 1, total: 1 })).toBe('1 of 1 topic covered')
  })

  it('shows up to 4 avatars and counts the rest', () => {
    const students = ['A', 'B', 'C', 'D', 'E'].map((first) => person(first)) as never
    expect(studentAvatars({ students, student_count: 6 })).toMatchObject({ more: 2 })
    expect(studentAvatars({ students, student_count: 6 }).shown).toHaveLength(4)
    expect(studentAvatars({ students: [], student_count: 0 })).toEqual({ shown: [], more: 0 })
  })

  it('names the tutors: one name, Name +n, or No tutor', () => {
    expect(tutorsLabel([])).toBe('No tutor')
    expect(tutorsLabel([person('Priya', 'Shah')])).toBe('Priya Shah')
    expect(tutorsLabel([person('Priya', 'Shah'), person('Sam'), person('Dana')])).toBe('Priya Shah +2')
  })

  it('shows only Invite not accepted on a student, until the starting check ships', () => {
    expect(studentStatusLine({ state: 'invite_not_accepted' })).toBe('Invite not accepted')
    expect(studentStatusLine({ state: 'enrolled' })).toBeNull()
  })

  it('lets a tutor open only students who joined, an admin anyone real, and nobody open a demo student', () => {
    expect(canOpenStudent({ state: 'enrolled' }, false)).toBe(true)
    expect(canOpenStudent({ state: 'invite_not_accepted' }, false)).toBe(false)
    expect(canOpenStudent({ state: 'invite_not_accepted' }, true)).toBe(true)
    expect(canOpenStudent({ state: 'enrolled', is_demo: true }, true)).toBe(false)
  })

  it('joins subject and level, and names a trial after its student', () => {
    expect(subjectLevel({ subject: 'Mathematics', level: 'High School' })).toBe('Mathematics · High School')
    expect(subjectLevel({ subject: 'Mathematics', level: null })).toBe('Mathematics')
    expect(subjectLevel({ subject: null, level: null })).toBe('')
    expect(trialName(person('Casey', 'Davis'))).toBe('Trial: Casey Davis')
    expect(trialName(undefined)).toBe('Trial')
    expect(trialName(person('x'.repeat(100), 'y')).length).toBeLessThanOrEqual(80)
  })
})
