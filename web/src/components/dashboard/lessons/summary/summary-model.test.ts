import { describe, expect, it } from 'vitest'
import { fixtureComplete, fixtureSummary } from './summary-fixtures'
import {
  COMPLETE_PROBLEM, draftFrom, inputFrom, markKey, outcomeFor, pendingChangeCount, sameDraft, summaryAsText, summaryProblem, viewFor, viewFromStudent,
} from './summary-model'

describe('the first draft', () => {
  it('starts with only the topics ticked in the classroom, and nothing else ticked (00 section 17)', () => {
    const draft = draftFrom(fixtureSummary({ ticked_in_lesson_topic_ids: ['p-1'] }))
    expect(draft.topicIds).toEqual(['p-1'])
    expect(draft.marks).toEqual({})
    expect(draftFrom(fixtureSummary()).topicIds).toEqual([])
  })

  it('uses the saved summary instead once there is one, even if the classroom ticks differ', () => {
    const draft = draftFrom(fixtureComplete({ ticked_in_lesson_topic_ids: ['p-2'], topic_ids: ['p-1'] }))
    expect(draft.topicIds).toEqual(['p-1'])
    expect(draft.wentWell).toBe('Set up both equations without help.')
    expect(draft.extra).toEqual(['Checking by substitution'])
    expect(draft.marks[markKey('p-1', 's-1')]).toBe('needs_more_work')
  })
})

describe('what is saved', () => {
  it('leaves out marks for topics that are no longer ticked and students with nothing in them', () => {
    const draft = { ...draftFrom(fixtureSummary()), topicIds: ['p-1'], extra: [' Checking ', ' '], marks: { [markKey('p-1', 's-1')]: 'got_it' as const, [markKey('p-2', 's-1')]: 'got_it' as const }, students: { 's-1': { went_well: '', work_on: ' Slow down ', include_anyway: false }, 's-2': { went_well: '', work_on: '', include_anyway: false } } }
    expect(inputFrom(draft)).toMatchObject({
      topic_ids: ['p-1'], extra_covered: ['Checking'],
      marks: [{ topic_id: 'p-1', student_id: 's-1', mark: 'got_it' }],
      students: [{ student_id: 's-1', went_well: null, work_on: 'Slow down', include_anyway: false }],
    })
  })

  it('knows when nothing changed', () => {
    const draft = draftFrom(fixtureComplete())
    expect(sameDraft(draft, { ...draft })).toBe(true)
    expect(sameDraft(draft, { ...draft, workOn: 'something else' })).toBe(false)
  })
})

describe('validation on Complete (08 SM-01)', () => {
  const base = draftFrom(fixtureSummary())
  it('needs a ticked item and a comment', () => {
    expect(summaryProblem(base)).toEqual({ message: COMPLETE_PROBLEM, covered: false, comment: false })
    expect(summaryProblem({ ...base, topicIds: ['p-1'] })).toMatchObject({ covered: true, comment: false })
    expect(summaryProblem({ ...base, wentWell: 'Good' })).toMatchObject({ covered: false, comment: true })
    expect(summaryProblem({ ...base, topicIds: ['p-1'], wentWell: '   ', workOn: '' })).not.toBeNull()
  })
  it('accepts either comment, a free-text line, or a per-student comment', () => {
    expect(summaryProblem({ ...base, topicIds: ['p-1'], workOn: 'Signs' })).toBeNull()
    expect(summaryProblem({ ...base, extra: ['Checking'], wentWell: 'Good' })).toBeNull()
    expect(summaryProblem({ ...base, topicIds: ['p-1'], students: { 's-1': { went_well: '', work_on: 'Signs', include_anyway: false } } })).toBeNull()
  })
})

describe('what the student sees', () => {
  const draft = draftFrom(fixtureComplete())

  it('has the sections, the student\'s own choice, and never the lesson notes', () => {
    const view = viewFor(draft, fixtureComplete(), 's-1', 'Factorising', 'Mon 2 Mar')
    expect(view.covered).toEqual([{ title: 'Factorising', mark: 'needs_more_work', topicId: 'p-1' }, { title: 'Graphs', mark: null, topicId: 'p-2' }])
    const text = summaryAsText(view)
    expect(text).toBe([
      'Factorising, Mon 2 Mar',
      'What we covered\n- Factorising (Needs more work)\n- Graphs\n- Checking by substitution',
      'What went well\nSet up both equations without help.',
      'What to work on\nSigns when subtracting (questions 3 and 5).',
    ].join('\n\n'))
    expect(text).not.toContain('PRIVATE')
  })

  it("lets a student's own text win over the shared text", () => {
    const own = { ...draft, students: { 's-1': { went_well: '', work_on: 'Alex: slow down', include_anyway: false } } }
    const view = viewFor(own, fixtureComplete(), 's-1', 'T', 'D')
    expect(view.workOn).toBe('Alex: slow down')
    expect(view.wentWell).toBe('Set up both equations without help.')
    expect(viewFor(own, fixtureComplete(), 's-2', 'T', 'D').workOn).toBe('Signs when subtracting (questions 3 and 5).')
  })

  it('reads the same shape from the API answer for a student', () => {
    const view = viewFromStudent({ completed_at: 'x', edited_at: null, went_well: ' Good ', work_on: '', covered: [{ topic_id: 'p-1', title: 'Factorising', mark: 'got_it' }], extra_covered: [], homework: null }, 'Factorising', 'Mon 2 Mar')
    expect(summaryAsText(view)).toBe('Factorising, Mon 2 Mar\n\nWhat we covered\n- Factorising (Got it)\n\nWhat went well\nGood')
  })
})

describe('the chip beside a topic on the Summary tab', () => {
  const data = fixtureComplete()
  it('says Waiting for review while a row is open, else the accepted status', () => {
    expect(outcomeFor(data, 'p-1')).toBe('waiting')
    expect(outcomeFor(data, 'p-2')).toBe('knows_it')
    expect(outcomeFor(data, 'nope')).toBeNull()
    expect(pendingChangeCount(data)).toBe(1)
  })
  it('prefers Needs work over Taught when students differ', () => {
    expect(outcomeFor({ outcomes: [{ topic_id: 't', student_id: 'a', proposed_status: 'taught', state: 'accepted' }, { topic_id: 't', student_id: 'b', proposed_status: 'needs_work', state: 'accepted' }] }, 't')).toBe('needs_work')
  })
})
