import { describe, expect, it } from 'vitest'
import { isCovered, lastChange, moduleState, orderProposals, progressOf, replacesHandChoice, SOURCE_LABELS } from './topic-status'

describe('covered topics', () => {
  it('counts Taught and Knows it, and nothing else', () => {
    expect(['none', 'next', 'taught', 'needs_work', 'knows_it'].map(isCovered)).toEqual([false, false, true, false, true])
    expect(isCovered(null)).toBe(false)
  })
})

describe('progress (04 Progress)', () => {
  it('is the student\'s own count for one student', () => {
    expect(progressOf([12], 32)).toEqual({ covered: 12, total: 32, percent: 38, students: 1, average: false })
  })

  it('is the average of the students for a group, rounded to a whole topic', () => {
    expect(progressOf([6, 18], 32)).toMatchObject({ covered: 12, percent: 38, students: 2, average: true })
    expect(progressOf([1, 2], 10)).toMatchObject({ covered: 2, percent: 15 })
    expect(progressOf([0, 0, 1], 9)).toMatchObject({ covered: 0, percent: 4, students: 3 })
  })

  it('is zero with no students or no topics, never more than the total', () => {
    expect(progressOf([], 32)).toMatchObject({ covered: 0, percent: 0, students: 0 })
    expect(progressOf([3], 0)).toMatchObject({ covered: 0, total: 0, percent: 0 })
    expect(progressOf([40], 32).covered).toBe(32)
  })
})

describe('module chip', () => {
  it('is Complete when every topic is covered, In progress once any topic has a status', () => {
    expect(moduleState(4, 4, 4)).toBe('complete')
    expect(moduleState(4, 3, 4)).toBe('in_progress')
    expect(moduleState(4, 0, 1)).toBe('in_progress')
    expect(moduleState(4, 0, 0)).toBe('not_started')
    expect(moduleState(0, 0, 0)).toBe('not_started')
  })
})

describe('last change line', () => {
  it('names the source in the words of the spec', () => {
    expect(lastChange({ source: 'starting_check', changed_at: '2026-11-26T10:00:00Z', why: null })).toEqual({
      source: 'starting_check', source_label: 'from the starting check', changed_at: '2026-11-26T10:00:00Z', why: null,
    })
    expect(Object.values(SOURCE_LABELS)).toEqual(['set by hand', 'from a lesson summary', 'from the starting check', 'from homework', 'from a quiz'])
  })

  it('reads an unknown source as set by hand rather than inventing a label', () => {
    expect(lastChange({ source: 'something_new', changed_at: 'x' }).source_label).toBe('set by hand')
  })
})

describe('proposal order (CRS-08 rule 3)', () => {
  const row = (id: string, created_at: string, topic = 't1', student = 's1') => ({ id, topic_id: topic, student_id: student, created_at })

  it('lists the newest proposal for a topic and student first and marks the older ones superseded', () => {
    const ordered = orderProposals([row('old', '2026-12-01'), row('new', '2026-12-03'), row('mid', '2026-12-02')])
    expect(ordered.map((item) => [item.id, item.superseded, item.superseded_by])).toEqual([
      ['new', false, null], ['mid', true, 'new'], ['old', true, 'new'],
    ])
  })

  it('keeps different topics and different students apart, newest group first', () => {
    const ordered = orderProposals([row('a', '2026-12-01', 't1', 's1'), row('b', '2026-12-05', 't2', 's1'), row('c', '2026-12-03', 't1', 's2'), row('d', '2026-12-02', 't1', 's1')])
    expect(ordered.map((item) => item.id)).toEqual(['b', 'c', 'd', 'a'])
    expect(ordered.filter((item) => !item.superseded).map((item) => item.id)).toEqual(['b', 'c', 'd'])
  })

  it('breaks a tie on time by id, so the order never flips between reads', () => {
    expect(orderProposals([row('a', '2026-12-01'), row('b', '2026-12-01')]).map((item) => item.id)).toEqual(['b', 'a'])
  })
})

describe('replacing a hand choice (CRS-08 rule 1)', () => {
  it('flags a proposal that would replace a status the tutor set by hand, with the date', () => {
    expect(replacesHandChoice({ status: 'needs_work', source: 'by_hand', changed_at: '2026-12-03T09:00:00Z' }, 'knows_it')).toEqual({ replaces: true, since: '2026-12-03T09:00:00Z' })
  })

  it('does not flag a status that came from an earlier proposal, an empty status, or the same status', () => {
    expect(replacesHandChoice({ status: 'taught', source: 'quiz', changed_at: 'x' }, 'knows_it').replaces).toBe(false)
    expect(replacesHandChoice(undefined, 'knows_it')).toEqual({ replaces: false, since: null })
    expect(replacesHandChoice({ status: 'knows_it', source: 'by_hand', changed_at: 'x' }, 'knows_it').replaces).toBe(false)
  })

  it('flags a status the tutor cleared by hand too', () => {
    expect(replacesHandChoice({ status: 'none', source: 'by_hand', changed_at: 'x' }, 'taught').replaces).toBe(true)
  })
})
