import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'
import { installPlanRpc } from '../test/plan-rpc'

const mocks = vi.hoisted(() => ({ db: null as any }))
vi.mock('./supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) } }))

import {
  assemblePlanView,
  copyStructure,
  effectivePlanStatus,
  loadCopySources,
  loadPlanStats,
  loadPlanTree,
  planItemDependencies,
  progressFromStat,
  selectAll,
  snapshotOf,
  type PlanTree,
} from './course-plan'
import type { StatusRow } from './topic-status'

const A = 'account-1'
const COURSE = 'c1'

const tree: PlanTree = {
  modules: [
    { id: 'm2', plan_id: 'p', title: 'Equations', description: null, position: 2 },
    { id: 'm1', plan_id: 'p', title: 'Numbers', description: 'Expressions', position: 1 },
  ],
  topics: [
    { id: 't3', module_id: 'm2', title: 'One-step', position: 1, seed_key: null },
    { id: 't2', module_id: 'm1', title: 'Evaluating', position: 2, seed_key: null },
    { id: 't1', module_id: 'm1', title: 'Order of operations', position: 1, seed_key: null },
    { id: 't4', module_id: 'm2', title: 'Two-step', position: 2, seed_key: null },
  ],
  objectives: [
    { id: 'o2', topic_id: 't1', text: 'Use brackets', position: 2 },
    { id: 'o1', topic_id: 't1', text: 'State the order', position: 1 },
  ],
}

const status = (topic: string, student: string, value: string, over: Partial<StatusRow> = {}): StatusRow => ({
  topic_id: topic, student_id: student, status: value, source: 'by_hand', next_position: value === 'next' ? 1 : null, changed_at: '2026-12-01T10:00:00Z', why: null, ...over,
})

describe('assemblePlanView, one student', () => {
  const statuses = [status('t1', 'alex', 'knows_it'), status('t2', 'alex', 'taught'), status('t3', 'alex', 'next', { next_position: 2 }), status('t4', 'alex', 'next', { next_position: 1 }), status('t1', 'casey', 'needs_work')]

  it('puts modules, topics and objectives in position order, whatever order they were read in', () => {
    const view = assemblePlanView({ tree, statuses, students: [{ id: 'alex' }, { id: 'casey' }], view: 'alex' })
    expect(view.modules.map((m) => m.title)).toEqual(['Numbers', 'Equations'])
    expect(view.modules[0].topics.map((t) => t.title)).toEqual(['Order of operations', 'Evaluating'])
    expect(view.modules[0].topics[0].objectives.map((o) => o.text)).toEqual(['State the order', 'Use brackets'])
  })

  it('shows only the viewed student\'s status with the last change, and none for a topic without one', () => {
    const view = assemblePlanView({ tree, statuses, students: [{ id: 'alex' }, { id: 'casey' }], view: 'alex' })
    const first = view.modules[0].topics[0]
    expect(first.status).toBe('knows_it')
    expect(first.last_change).toEqual({ source: 'by_hand', source_label: 'set by hand', changed_at: '2026-12-01T10:00:00Z', why: null })
    expect(first.statuses).toBeUndefined()
    const casey = assemblePlanView({ tree, statuses, students: [{ id: 'alex' }, { id: 'casey' }], view: 'casey' })
    expect(casey.modules[0].topics.map((t) => t.status)).toEqual(['needs_work', 'none'])
    expect(casey.modules[0].topics[1].last_change).toBeNull()
  })

  it('counts progress for that student only: Taught and Knows it, not Next or Needs work', () => {
    const view = assemblePlanView({ tree, statuses, students: [{ id: 'alex' }, { id: 'casey' }], view: 'alex' })
    expect(view.progress).toMatchObject({ covered: 2, total: 4, percent: 50, students: 1, average: false })
    expect(view.per_student).toEqual([{ student_id: 'alex', covered: 2 }, { student_id: 'casey', covered: 0 }])
  })

  it('marks a module Complete, In progress or Not started for the viewed student', () => {
    const view = assemblePlanView({ tree, statuses, students: [{ id: 'alex' }, { id: 'casey' }], view: 'alex' })
    expect(view.modules.map((m) => [m.state, m.covered_count, m.topic_count])).toEqual([['complete', 2, 2], ['in_progress', 0, 2]])
    const casey = assemblePlanView({ tree, statuses, students: [{ id: 'alex' }, { id: 'casey' }], view: 'casey' })
    expect(casey.modules.map((m) => m.state)).toEqual(['in_progress', 'not_started'])
  })

  it('lists the Next strip in the student\'s own order, then plan order', () => {
    const view = assemblePlanView({ tree, statuses, students: [{ id: 'alex' }], view: 'alex' })
    expect(view.next.map((n) => [n.title, n.module_title])).toEqual([['Two-step', 'Equations'], ['One-step', 'Equations']])
  })

  it('shows at most five Next topics', () => {
    const many: PlanTree = {
      ...tree,
      topics: Array.from({ length: 7 }, (_, i) => ({ id: `n${i}`, module_id: 'm1', title: `Topic ${i}`, position: i + 1, seed_key: null })),
      objectives: [],
    }
    const rows = many.topics.map((t, i) => status(t.id, 'alex', 'next', { next_position: i + 1 }))
    expect(assemblePlanView({ tree: many, statuses: rows, students: [{ id: 'alex' }], view: 'alex' }).next).toHaveLength(5)
  })

  it('ignores the statuses of people who are not on the course', () => {
    const view = assemblePlanView({ tree, statuses: [status('t1', 'gone', 'knows_it')], students: [{ id: 'alex' }], view: 'alex' })
    expect(view.progress.covered).toBe(0)
    expect(view.per_student).toEqual([{ student_id: 'alex', covered: 0 }])
  })
})

describe('assemblePlanView, Everyone', () => {
  const students = [{ id: 'alex' }, { id: 'casey' }, { id: 'dana' }]
  const statuses = [
    status('t1', 'alex', 'knows_it'), status('t1', 'casey', 'taught'), status('t1', 'dana', 'needs_work'),
    status('t2', 'alex', 'taught'), status('t2', 'casey', 'taught'), status('t2', 'dana', 'knows_it'),
    status('t3', 'alex', 'next', { next_position: 1 }), status('t3', 'casey', 'next', { next_position: 2 }), status('t3', 'dana', 'next', { next_position: 1 }),
    status('t4', 'alex', 'next', { next_position: 2 }),
  ]

  it('shows one chip per student and "2 of 3 covered" per topic', () => {
    const view = assemblePlanView({ tree, statuses, students, view: 'everyone' })
    const first = view.modules[0].topics[0]
    expect(first.status).toBeNull()
    expect(first.statuses?.map((s) => [s.student_id, s.status])).toEqual([['alex', 'knows_it'], ['casey', 'taught'], ['dana', 'needs_work']])
    expect([first.covered_count, first.student_count]).toEqual([2, 3])
  })

  it('is Complete only when every topic is covered for every student', () => {
    const view = assemblePlanView({ tree, statuses, students, view: 'everyone' })
    expect(view.modules[0]).toMatchObject({ state: 'in_progress', covered_count: 1 })
    const done = assemblePlanView({ tree, statuses: statuses.map((row) => (row.topic_id === 't1' && row.student_id === 'dana' ? { ...row, status: 'taught' } : row)), students, view: 'everyone' })
    expect(done.modules[0]).toMatchObject({ state: 'complete', covered_count: 2 })
  })

  it('averages the students for the progress bar', () => {
    const view = assemblePlanView({ tree, statuses, students, view: 'everyone' })
    // alex 2, casey 2, dana 1 covered of 4
    expect(view.progress).toMatchObject({ covered: 2, total: 4, students: 3, average: true })
  })

  it('shows in the Next strip only topics that are Next for every student, and says when students differ', () => {
    const view = assemblePlanView({ tree, statuses, students, view: 'everyone' })
    expect(view.next.map((n) => n.title)).toEqual(['One-step'])
    expect(view.next_differs).toBe(true)
    const same = assemblePlanView({ tree, statuses: statuses.filter((row) => row.topic_id !== 't4'), students, view: 'everyone' })
    expect(same.next_differs).toBe(false)
  })

  it('has an empty strip with no students', () => {
    const view = assemblePlanView({ tree, statuses: [], students: [], view: 'everyone' })
    expect(view.next).toEqual([])
    expect(view.progress).toMatchObject({ covered: 0, students: 0 })
  })
})

describe('copying a plan', () => {
  it('copies modules, topics and objectives in order and nothing else', () => {
    const copy = copyStructure({ ...tree, topics: tree.topics.map((t) => ({ ...t, seed_key: 'm1t1' })) })
    expect(copy).toEqual([
      { title: 'Numbers', description: 'Expressions', topics: [{ title: 'Order of operations', objectives: ['State the order', 'Use brackets'] }, { title: 'Evaluating', objectives: [] }] },
      { title: 'Equations', description: null, topics: [{ title: 'One-step', objectives: [] }, { title: 'Two-step', objectives: [] }] },
    ])
    expect(JSON.stringify(copy)).not.toContain('seed_key')
    expect(JSON.stringify(copy)).not.toContain('m1t1')
  })
})

describe('undo snapshot', () => {
  it('keeps a module with its topics and objectives, and where it was', () => {
    expect(snapshotOf(tree, 'module', 'm1')).toEqual({
      parent_id: 'p', position: 1,
      nodes: [{ title: 'Numbers', description: 'Expressions', topics: [{ title: 'Order of operations', objectives: ['State the order', 'Use brackets'] }, { title: 'Evaluating', objectives: [] }] }],
    })
  })

  it('keeps a topic and an objective', () => {
    expect(snapshotOf(tree, 'topic', 't1')).toEqual({ parent_id: 'm1', position: 1, nodes: [{ title: 'Order of operations', objectives: ['State the order', 'Use brackets'] }] })
    expect(snapshotOf(tree, 'objective', 'o2')).toEqual({ parent_id: 't1', position: 2, nodes: ['Use brackets'] })
    expect(snapshotOf(tree, 'topic', 'missing')).toBeNull()
  })
})

describe('plan status', () => {
  it('reads as Archived while the course is archived and as stored otherwise', () => {
    expect(effectivePlanStatus('active', 'archived')).toBe('archived')
    expect(effectivePlanStatus('draft', 'archived')).toBe('archived')
    expect(effectivePlanStatus('draft', 'active')).toBe('draft')
    expect(effectivePlanStatus('active', 'active')).toBe('active')
  })

  it('turns stats into progress, or nothing when there is no plan', () => {
    expect(progressFromStat(undefined)).toBeNull()
    expect(progressFromStat({ course_id: 'c', plan_id: 'p', plan_status: 'active', modules: 1, topics: 10, objectives: 0, students: [{ student_id: 'a', covered: 2 }, { student_id: 'b', covered: 4 }] })).toMatchObject({ covered: 3, total: 10, percent: 30, average: true })
  })
})

describe('reading', () => {
  beforeEach(() => { mocks.db = installPlanRpc(createMemoryDb({})) })

  it('reads every page when a table holds more than 1,000 rows', async () => {
    const rows = Array.from({ length: 2300 }, (_, i) => ({ id: `r${String(i).padStart(5, '0')}`, school_id: A }))
    mocks.db = createMemoryDb({ things: rows })
    const all = await selectAll<{ id: string }>((from, to) => mocks.db.from('things').select('id').eq('school_id', A).order('id', { ascending: true }).range(from, to))
    expect(all).toHaveLength(2300)
    expect(new Set(all.map((row) => row.id)).size).toBe(2300)
  })

  it('stops with the error when a page fails', async () => {
    await expect(selectAll(async () => ({ data: null, error: { code: 'XX000' } }))).rejects.toEqual({ code: 'XX000' })
  })

  it('loads the tree for one plan of one account only', async () => {
    mocks.db = createMemoryDb({
      plan_modules: [{ id: 'm1', school_id: A, plan_id: 'p1', title: 'Mine', description: null, position: 1 }, { id: 'm9', school_id: 'other', plan_id: 'p1', title: 'Theirs', description: null, position: 1 }],
      plan_topics: [{ id: 't1', school_id: A, module_id: 'm1', course_id: COURSE, title: 'Topic', position: 1, seed_key: null }, { id: 't9', school_id: 'other', module_id: 'm9', course_id: COURSE, title: 'Theirs', position: 1, seed_key: null }],
      plan_objectives: [{ id: 'o1', school_id: A, topic_id: 't1', text: 'Mine', position: 1 }, { id: 'o9', school_id: 'other', topic_id: 't1', text: 'Theirs', position: 1 }],
    })
    const loaded = await loadPlanTree(A, { id: 'p1', course_id: COURSE, status: 'active', copied_from_plan_id: null, created_at: 'x' })
    expect(loaded.modules.map((m) => m.title)).toEqual(['Mine'])
    expect(loaded.topics.map((t) => t.title)).toEqual(['Topic'])
    expect(loaded.objectives.map((o) => o.text)).toEqual(['Mine'])
  })

  it('asks the database for stats in groups and keys them by course', async () => {
    const calls: string[][] = []
    mocks.db = createMemoryDb({})
    mocks.db.rpcHandlers.course_plan_stats = (args: any) => { calls.push(args.p_course_ids); return { data: args.p_course_ids.slice(0, 1).map((id: string) => ({ course_id: id, plan_id: 'p', plan_status: 'active', modules: 1, topics: 1, objectives: 1, students: [] })) } }
    const stats = await loadPlanStats(A, Array.from({ length: 150 }, (_, i) => `c${i}`))
    expect(calls.map((part) => part.length)).toEqual([100, 50])
    expect([...stats.keys()]).toEqual(['c0', 'c100'])
  })
})

describe('what removing an item takes with it', () => {
  it('counts the students with a status on a topic, not those cleared to none, and other courses never count', async () => {
    mocks.db = createMemoryDb({
      topic_statuses: [
        { school_id: A, course_id: COURSE, topic_id: 't1', student_id: 'alex', status: 'taught' },
        { school_id: A, course_id: COURSE, topic_id: 't1', student_id: 'casey', status: 'none' },
        { school_id: A, course_id: COURSE, topic_id: 't2', student_id: 'casey', status: 'next' },
        { school_id: A, course_id: 'other-course', topic_id: 't1', student_id: 'dana', status: 'taught' },
        { school_id: 'other', course_id: COURSE, topic_id: 't1', student_id: 'erin', status: 'taught' },
      ],
    })
    expect(await planItemDependencies(A, COURSE, tree, 'topic', 't1')).toEqual({ students: 1, topics_with_statuses: 1, lessons: 0, quiz_questions: 0, in_use: true })
    expect(await planItemDependencies(A, COURSE, tree, 'topic', 't4')).toMatchObject({ students: 0, in_use: false })
  })

  it('adds up the topics of a module', async () => {
    mocks.db = createMemoryDb({
      topic_statuses: [
        { school_id: A, course_id: COURSE, topic_id: 't1', student_id: 'alex', status: 'taught' },
        { school_id: A, course_id: COURSE, topic_id: 't2', student_id: 'alex', status: 'knows_it' },
        { school_id: A, course_id: COURSE, topic_id: 't2', student_id: 'casey', status: 'next' },
        { school_id: A, course_id: COURSE, topic_id: 't3', student_id: 'dana', status: 'taught' },
      ],
    })
    expect(await planItemDependencies(A, COURSE, tree, 'module', 'm1')).toMatchObject({ students: 2, topics_with_statuses: 2, in_use: true })
  })

  it('has nothing to count for an objective', async () => {
    mocks.db = createMemoryDb({})
    expect(await planItemDependencies(A, COURSE, tree, 'objective', 'o1')).toMatchObject({ students: 0, in_use: false })
    expect(mocks.db.calls).toHaveLength(0)
  })
})

describe('plans a course can copy', () => {
  const course = (id: string, over: Record<string, unknown> = {}) => ({ id, school_id: A, kind: 'course', name: `Course ${id}`, subject: 'Maths', level: null, colour: 'indigo', description: null, is_trial: false, status: 'active', is_sample: false, archived_at: null, created_at: `2026-11-0${id.slice(-1)}T00:00:00Z`, created_by: 'u', ...over })
  const plan = (courseId: string, status = 'active') => ({ id: `plan-${courseId}`, school_id: A, course_id: courseId, status })
  const topic = (courseId: string) => ({ id: `t-${courseId}`, school_id: A, course_id: courseId, module_id: 'm', title: 'T', position: 1 })

  function seed() {
    mocks.db = installPlanRpc(createMemoryDb({
      courses: [
        course('c1'), course('c2'), course('c3'), course('c4', { is_sample: true, name: 'Algebra 1 Small Group' }),
        course('c5', { status: 'archived' }), course('c6'), course('c7', { school_id: 'other' }),
      ],
      course_plans: [plan('c1'), plan('c2'), plan('c3'), plan('c4'), plan('c5'), plan('c6', 'draft'), { ...plan('c7'), school_id: 'other' }],
      plan_topics: [topic('c1'), topic('c2'), topic('c4'), topic('c5'), topic('c6'), { ...topic('c7'), school_id: 'other' }],
      tutor_course_assignments: [{ school_id: A, tutor_id: 'tutor', course_id: 'c1' }, { school_id: A, tutor_id: 'tutor', course_id: 'c2' }, { school_id: A, tutor_id: 'tutor', course_id: 'c4' }],
      enrolments: [],
    }))
  }

  it('lists every course of the account with a plan that has a topic, for an admin, the sample last', async () => {
    seed()
    const sources = await loadCopySources(A, { isAdmin: true, userId: 'admin' }, 'c1')
    expect(sources.map((s) => s.course_id)).toEqual(['c2', 'c5', 'c4'])
    expect(sources.find((s) => s.course_id === 'c5')).toMatchObject({ archived: true })
    expect(sources.find((s) => s.course_id === 'c4')).toMatchObject({ is_sample: true })
  })

  it('leaves out the course itself, empty plans, drafts and other accounts', async () => {
    seed()
    const ids = (await loadCopySources(A, { isAdmin: true, userId: 'admin' }, 'c2')).map((s) => s.course_id)
    expect(ids).not.toContain('c2')
    expect(ids).not.toContain('c3')
    expect(ids).not.toContain('c6')
    expect(ids).not.toContain('c7')
  })

  it('gives a tutor only their own courses, and never the sample', async () => {
    seed()
    const sources = await loadCopySources(A, { isAdmin: false, userId: 'tutor' }, 'c1')
    expect(sources.map((s) => s.course_id)).toEqual(['c2'])
  })
})
