import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'
import { installPlanRpc } from '../test/plan-rpc'

const mocks = vi.hoisted(() => ({ db: null as any }))
vi.mock('./supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) } }))

import {
  absentProposalIds,
  acceptProposals,
  createTopicStatusProposals,
  describeProposals,
  dismissProposals,
  expireStaleProposals,
  loadReviewableProposals,
  planAcceptance,
  planDismissal,
  type ProposalRow,
} from './topic-status-proposals'

const A = 'account-1'
const COURSE = 'c1'
const ADMIN = 'admin-1'
const day = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString()

const proposal = (id: string, over: Partial<ProposalRow> = {}): ProposalRow => ({
  id, topic_id: 't1', student_id: 'alex', proposed_status: 'knows_it', source: 'quiz', source_id: null, created_at: day(1), ...over,
})

describe('planAcceptance', () => {
  it('accepts a proposal as one change that names it', () => {
    const plan = planAcceptance([proposal('p1')], new Set(), ['p1'])
    expect(plan.skipped).toEqual([])
    expect(plan.changes).toEqual([{ topic_id: 't1', student_id: 'alex', status: 'knows_it', source: 'quiz', source_id: null, why: null, proposal_ids: ['p1'], withdraw_ids: [] }])
  })

  it('makes one change from two proposals for the same topic and student: the newest wins and the older is withdrawn', () => {
    const pending = [proposal('old', { proposed_status: 'taught', source: 'lesson_summary', created_at: day(3) }), proposal('new', { proposed_status: 'knows_it', created_at: day(1) })]
    const plan = planAcceptance(pending, new Set(), ['old', 'new'])
    expect(plan.changes).toHaveLength(1)
    expect(plan.changes[0]).toMatchObject({ status: 'knows_it', source: 'quiz', proposal_ids: ['new'], withdraw_ids: ['old'] })
    expect(plan.skipped).toEqual([])
  })

  it('skips an older proposal asked for on its own, because its newer one is still waiting', () => {
    const pending = [proposal('old', { created_at: day(3) }), proposal('new')]
    expect(planAcceptance(pending, new Set(), ['old'])).toEqual({ changes: [], skipped: [{ id: 'old', reason: 'superseded' }] })
  })

  it('keeps different topics and students as separate changes', () => {
    const pending = [proposal('a'), proposal('b', { topic_id: 't2' }), proposal('c', { student_id: 'casey' })]
    expect(planAcceptance(pending, new Set(), ['a', 'b', 'c']).changes.map((c) => [c.topic_id, c.student_id])).toEqual([['t1', 'alex'], ['t2', 'alex'], ['t1', 'casey']])
  })

  it('never changes a student who was absent, and says so', () => {
    const pending = [proposal('a', { source: 'lesson_summary', source_id: 'lesson-1' }), proposal('b', { student_id: 'casey', source: 'lesson_summary', source_id: 'lesson-1' })]
    const plan = planAcceptance(pending, new Set(['a']), ['a', 'b'])
    expect(plan.changes.map((c) => c.student_id)).toEqual(['casey'])
    expect(plan.skipped).toEqual([{ id: 'a', reason: 'absent' }])
  })

  it('skips an id that is not waiting (already decided, expired, another course, unknown)', () => {
    expect(planAcceptance([proposal('p1')], new Set(), ['nope', 'p1']).skipped).toEqual([{ id: 'nope', reason: 'not_pending' }])
  })

  it('treats a repeated id once', () => {
    expect(planAcceptance([proposal('p1')], new Set(), ['p1', 'p1']).changes).toHaveLength(1)
  })
})

describe('planDismissal', () => {
  it('closes the dismissed row and the older ones listed under it', () => {
    const pending = [proposal('old', { created_at: day(3) }), proposal('new'), proposal('other', { topic_id: 't2' })]
    expect(planDismissal(pending, new Set(), ['new']).sort()).toEqual(['new', 'old'])
  })

  it('closes only an older row when only that one is asked for, and nothing for an absent student', () => {
    const pending = [proposal('old', { created_at: day(3) }), proposal('new'), proposal('gone', { student_id: 'casey', source: 'lesson_summary', source_id: 'l1' })]
    expect(planDismissal(pending, new Set(['gone']), ['old', 'gone'])).toEqual(['old'])
  })
})

describe('absent students (04 Groups and absence)', () => {
  beforeEach(() => {
    mocks.db = createMemoryDb({
      lesson_presence: [
        { school_id: A, lesson_id: 'lesson-1', person_id: 'alex', role: 'student' },
        { school_id: A, lesson_id: 'lesson-1', person_id: 'alex', role: 'student' },
        { school_id: 'other', lesson_id: 'lesson-2', person_id: 'alex', role: 'student' },
        // The tutor's stay is not a student's attendance.
        { school_id: A, lesson_id: 'lesson-1', person_id: 'tutor-1', role: 'tutor' },
      ],
    })
  })

  const rows = [
    proposal('p1', { source: 'lesson_summary', source_id: 'lesson-1', student_id: 'alex' }),
    proposal('p2', { source: 'lesson_summary', source_id: 'lesson-1', student_id: 'casey' }),
    proposal('p3', { source: 'lesson_summary', source_id: 'lesson-3', student_id: 'casey' }),
    proposal('p4', { source: 'quiz', source_id: 'lesson-1', student_id: 'casey' }),
    proposal('p5', { source: 'lesson_summary', source_id: 'lesson-2', student_id: 'casey' }),
  ]

  it('is absent when the lesson has attendance and the student has no row, and only then', async () => {
    const absent = await absentProposalIds(A, rows)
    // p1 was there; p3 has no attendance recorded at all; p4 is not a lesson summary; p5's attendance belongs to another account.
    expect([...absent]).toEqual(['p2'])
  })

  it('asks for nothing when no proposal comes from a lesson summary', async () => {
    mocks.db.calls.length = 0
    expect([...await absentProposalIds(A, [proposal('q', { source: 'homework', source_id: 'h1' })])]).toEqual([])
    expect(mocks.db.calls).toHaveLength(0)
  })
})

describe('creating proposals (the call steps 6 to 8 make)', () => {
  beforeEach(() => { mocks.db = installPlanRpc(createMemoryDb({})) })

  it('sends rows to the database function in batches of 200, with a null source id when none is given', async () => {
    const calls: any[] = []
    mocks.db.rpcHandlers.create_topic_status_proposals = (args: any) => { calls.push(args); return { data: args.p_rows.length } }
    const rows = Array.from({ length: 450 }, (_, i) => ({ topic_id: `t${i}`, student_id: 'alex', status: 'taught' as const, source: 'lesson_summary' as const }))
    expect(await createTopicStatusProposals(A, COURSE, rows)).toBe(450)
    expect(calls.map((call) => call.p_rows.length)).toEqual([200, 200, 50])
    expect(calls[0]).toMatchObject({ p_school_id: A, p_course_id: COURSE })
    expect(calls[0].p_rows[0]).toEqual({ topic_id: 't0', student_id: 'alex', status: 'taught', source: 'lesson_summary', source_id: null })
  })

  it('refuses to propose Next or none, or an unknown source, before it calls the database', async () => {
    await expect(createTopicStatusProposals(A, COURSE, [{ topic_id: 't', student_id: 's', status: 'next' as any, source: 'quiz' }])).rejects.toThrow('cannot be next')
    await expect(createTopicStatusProposals(A, COURSE, [{ topic_id: 't', student_id: 's', status: 'none' as any, source: 'quiz' }])).rejects.toThrow('cannot be none')
    await expect(createTopicStatusProposals(A, COURSE, [{ topic_id: 't', student_id: 's', status: 'taught', source: 'by_hand' as any }])).rejects.toThrow('Unknown proposal source')
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('stores a proposal that the tutor can then see, once per source row', async () => {
    mocks.db = installPlanRpc(createMemoryDb({
      plan_topics: [{ id: 't1', school_id: A, course_id: COURSE, module_id: 'm1', title: 'Topic', position: 1 }],
      enrolments: [{ school_id: A, student_id: 'alex', course_id: COURSE }],
    }))
    const row = { topic_id: 't1', student_id: 'alex', status: 'knows_it' as const, source: 'quiz' as const, source_id: 'quiz-1' }
    expect(await createTopicStatusProposals(A, COURSE, [row])).toBe(1)
    expect(await createTopicStatusProposals(A, COURSE, [row])).toBe(0)
    expect(mocks.db.rows('topic_status_proposals')).toHaveLength(1)
    expect(mocks.db.rows('topic_status_proposals')[0]).toMatchObject({ state: 'pending', proposed_status: 'knows_it', source: 'quiz', school_id: A, course_id: COURSE })
  })

  it('passes the database\'s refusal on', async () => {
    await expect(createTopicStatusProposals(A, COURSE, [{ topic_id: 'missing', student_id: 'alex', status: 'taught', source: 'quiz' }])).rejects.toMatchObject({ message: 'TOPIC_NOT_FOUND' })
  })
})

describe('30 day expiry', () => {
  function seed() {
    mocks.db = installPlanRpc(createMemoryDb({
      plan_topics: [{ id: 't1', school_id: A, course_id: COURSE, module_id: 'm1', title: 'Topic one', position: 1 }],
      topic_statuses: [{ topic_id: 't1', student_id: 'alex', school_id: A, course_id: COURSE, status: 'next', source: 'by_hand', next_position: 1 }],
      topic_status_proposals: [
        { id: 'old', school_id: A, course_id: COURSE, topic_id: 't1', student_id: 'alex', proposed_status: 'taught', source: 'homework', source_id: null, state: 'pending', created_at: day(31) },
        { id: 'fresh', school_id: A, course_id: COURSE, topic_id: 't1', student_id: 'alex', proposed_status: 'taught', source: 'quiz', source_id: null, state: 'pending', created_at: day(29) },
        { id: 'elsewhere', school_id: 'other', course_id: COURSE, topic_id: 't1', student_id: 'alex', proposed_status: 'taught', source: 'quiz', source_id: null, state: 'pending', created_at: day(40) },
      ],
    }))
  }

  it('drops a proposal older than 30 days, keeps a newer one, and notes Not reviewed in the history', async () => {
    seed()
    expect(await expireStaleProposals(A, COURSE)).toBe(1)
    const states = Object.fromEntries(mocks.db.rows('topic_status_proposals').map((row: any) => [row.id, row.state]))
    expect(states).toEqual({ old: 'expired', fresh: 'pending', elsewhere: 'pending' })
    expect(mocks.db.rows('topic_status_events')).toEqual([expect.objectContaining({ event_type: 'not_reviewed', topic_title: 'Topic one', source: 'homework', old_status: 'next', new_status: 'next' })])
  })

  it('runs before the sheet reads, so an expired row is never listed', async () => {
    seed()
    const { rows } = await loadReviewableProposals(A, COURSE)
    expect(rows.map((row) => row.id)).toEqual(['fresh'])
  })
})

describe('describing the sheet rows', () => {
  const tree = {
    modules: [{ id: 'm1', plan_id: 'p', title: 'Numbers', description: null, position: 1 }],
    topics: [{ id: 't1', module_id: 'm1', title: 'Evaluating', position: 1, seed_key: null }],
    objectives: [],
  }
  const people = new Map([['alex', { id: 'alex', first_name: 'Alex', last_name: 'T', has_email: true }]])

  it('shows the current and proposed status, the source and the module', () => {
    const rows = describeProposals([proposal('p1', { source: 'starting_check', proposed_status: 'needs_work' })], tree, [], people)
    expect(rows[0]).toMatchObject({ id: 'p1', topic_title: 'Evaluating', module_title: 'Numbers', student: { first_name: 'Alex', last_name: 'T' }, current_status: 'none', proposed_status: 'needs_work', source: 'starting_check', source_label: 'from the starting check', replaces_hand_choice: false, superseded: false })
  })

  it('flags a row that replaces a hand choice, with its date', () => {
    const statuses = [{ topic_id: 't1', student_id: 'alex', status: 'needs_work', source: 'by_hand', next_position: null, changed_at: '2026-12-03T09:00:00Z', why: null }]
    const [row] = describeProposals([proposal('p1')], tree, statuses, people)
    expect(row).toMatchObject({ current_status: 'needs_work', replaces_hand_choice: true, replaces_since: '2026-12-03T09:00:00Z' })
  })

  it('does not flag a row that replaces a status a proposal set', () => {
    const statuses = [{ topic_id: 't1', student_id: 'alex', status: 'taught', source: 'lesson_summary', next_position: null, changed_at: '2026-12-03T09:00:00Z', why: null }]
    expect(describeProposals([proposal('p1')], tree, statuses, people)[0].replaces_hand_choice).toBe(false)
  })

  it('lists the older proposal under the newest as superseded, and leaves out a topic that was removed', () => {
    const rows = describeProposals([proposal('old', { created_at: day(3) }), proposal('new'), proposal('gone', { topic_id: 'removed' })], tree, [], people)
    expect(rows.map((row) => [row.id, row.superseded, row.superseded_by])).toEqual([['new', false, null], ['old', true, 'new']])
  })
})

describe('accepting and dismissing against the database', () => {
  function seed(extra: Record<string, any[]> = {}) {
    mocks.db = installPlanRpc(createMemoryDb({
      plan_topics: [
        { id: 't1', school_id: A, course_id: COURSE, module_id: 'm1', title: 'One', position: 1 },
        { id: 't2', school_id: A, course_id: COURSE, module_id: 'm1', title: 'Two', position: 2 },
      ],
      enrolments: [{ school_id: A, student_id: 'alex', course_id: COURSE }, { school_id: A, student_id: 'casey', course_id: COURSE }],
      topic_statuses: [{ topic_id: 't1', student_id: 'alex', school_id: A, course_id: COURSE, status: 'needs_work', source: 'by_hand', next_position: null, changed_at: '2026-12-03T09:00:00Z' }],
      topic_status_proposals: [
        { id: 'older', school_id: A, course_id: COURSE, topic_id: 't1', student_id: 'alex', proposed_status: 'taught', source: 'lesson_summary', source_id: null, state: 'pending', created_at: day(3) },
        { id: 'newer', school_id: A, course_id: COURSE, topic_id: 't1', student_id: 'alex', proposed_status: 'knows_it', source: 'quiz', source_id: null, state: 'pending', created_at: day(1) },
        { id: 'other-student', school_id: A, course_id: COURSE, topic_id: 't2', student_id: 'casey', proposed_status: 'taught', source: 'homework', source_id: null, state: 'pending', created_at: day(1) },
        { id: 'other-account', school_id: 'other', course_id: COURSE, topic_id: 't2', student_id: 'casey', proposed_status: 'taught', source: 'homework', source_id: null, state: 'pending', created_at: day(1) },
      ],
      ...extra,
    }))
  }
  const stateOf = (id: string) => mocks.db.rows('topic_status_proposals').find((row: any) => row.id === id).state

  it('writes the newest status over a hand choice, records the history with its source, withdraws the older one', async () => {
    seed()
    const result = await acceptProposals(A, COURSE, ADMIN, ['newer', 'older', 'other-student'])
    expect(result).toEqual({ accepted: 2, skipped: [] })
    const alex = mocks.db.rows('topic_statuses').find((row: any) => row.topic_id === 't1' && row.student_id === 'alex')
    expect(alex).toMatchObject({ status: 'knows_it', source: 'quiz', changed_by: ADMIN })
    expect(mocks.db.rows('topic_status_events')).toEqual(expect.arrayContaining([
      expect.objectContaining({ topic_title: 'One', student_id: 'alex', old_status: 'needs_work', new_status: 'knows_it', source: 'quiz', changed_by: ADMIN }),
      expect.objectContaining({ topic_title: 'Two', student_id: 'casey', old_status: 'none', new_status: 'taught', source: 'homework' }),
    ]))
    expect([stateOf('newer'), stateOf('older'), stateOf('other-student')]).toEqual(['accepted', 'withdrawn', 'accepted'])
    expect(stateOf('other-account')).toBe('pending')
  })

  it('will not accept another account\'s proposal', async () => {
    seed()
    const result = await acceptProposals(A, COURSE, ADMIN, ['other-account'])
    expect(result).toEqual({ accepted: 0, skipped: [{ id: 'other-account', reason: 'not_pending' }] })
    expect(mocks.db.rpcCalls.some((call: any) => call.name === 'apply_topic_status_changes')).toBe(false)
  })

  it('accepts nothing for a student who was absent from the lesson', async () => {
    seed({
      topic_status_proposals: [
        { id: 'summary', school_id: A, course_id: COURSE, topic_id: 't2', student_id: 'casey', proposed_status: 'taught', source: 'lesson_summary', source_id: 'lesson-1', state: 'pending', created_at: day(1) },
      ],
      lesson_presence: [{ school_id: A, lesson_id: 'lesson-1', person_id: 'alex', role: 'student' }],
    })
    const result = await acceptProposals(A, COURSE, ADMIN, ['summary'])
    expect(result).toEqual({ accepted: 0, skipped: [{ id: 'summary', reason: 'absent' }] })
    expect(mocks.db.rows('topic_statuses').some((row: any) => row.student_id === 'casey')).toBe(false)
    expect(stateOf('summary')).toBe('pending')
  })

  it('dismisses a row and the older one under it, and nothing else', async () => {
    seed()
    mocks.db.calls.length = 0
    expect(await dismissProposals(A, COURSE, ADMIN, ['newer'])).toBe(2)
    expect([stateOf('newer'), stateOf('older'), stateOf('other-student')]).toEqual(['dismissed', 'dismissed', 'pending'])
    expect(mocks.db.rows('topic_status_proposals').find((row: any) => row.id === 'newer')).toMatchObject({ decided_by: ADMIN })
    expect(mocks.db.rows('topic_statuses').find((row: any) => row.topic_id === 't1').status).toBe('needs_work')
  })
})
