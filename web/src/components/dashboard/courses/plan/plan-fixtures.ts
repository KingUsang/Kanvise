import type { CoursePlan, PlanModule, PlanSource, PlanStudent, PlanTopic, ProposalRow, TopicStatus } from '@/lib/course-plan-api'

/*
 * Sample plans for the design preview pages and the tests. Nothing here is
 * used by the app itself.
 */

export const CASEY: PlanStudent = { id: 's-2', first_name: 'Casey', last_name: 'Davis' }
export const ALEX: PlanStudent = { id: 's-1', first_name: 'Alex', last_name: 'Thompson' }
export const DANA: PlanStudent = { id: 's-3', first_name: 'Dana', last_name: 'Lee' }

const change = (source_label: string, changed_at = '2026-11-26T09:00:00Z') => ({ source: 'starting_check' as const, source_label, changed_at, why: null })

const topic = (id: string, title: string, position: number, objectives: string[], statuses: Record<string, TopicStatus> = {}, viewed: string | null = null): PlanTopic => {
  const entries = Object.entries(statuses)
  const covered = entries.filter(([, status]) => status === 'taught' || status === 'knows_it').length
  const status = viewed ? (statuses[viewed] ?? 'none') : null
  return {
    id, title, position,
    objectives: objectives.map((text, index) => ({ id: `${id}-o${index + 1}`, text, position: index + 1 })),
    status,
    last_change: status && status !== 'none' ? change('from the starting check') : null,
    statuses: viewed ? undefined : [CASEY, ALEX, DANA].map((student) => ({ student_id: student.id, status: statuses[student.id] ?? 'none', last_change: null })),
    covered_count: viewed ? undefined : covered,
    student_count: viewed ? undefined : 3,
  }
}

type Spec = { id: string; title: string; description: string | null; topics: Array<[string, string, string[], Record<string, TopicStatus>]> }

const SPECS: Spec[] = [
  {
    id: 'm-1', title: 'Linear equations', description: 'Solving and graphing equations with one unknown.',
    topics: [
      ['t-1', 'One-step equations', ['Solve x + 5 = 12', 'Check a solution by substitution'], { 's-1': 'knows_it', 's-2': 'taught', 's-3': 'taught' }],
      ['t-2', 'Two-step equations', ['Solve 3x - 4 = 11'], { 's-1': 'taught', 's-2': 'needs_work', 's-3': 'next' }],
      ['t-3', 'Graphing lines', ['Plot a line from a table of values'], { 's-1': 'next', 's-2': 'next' }],
    ],
  },
  {
    id: 'm-2', title: 'Quadratics', description: null,
    topics: [
      ['t-4', 'Factorising', ['Factorise x^2 + 5x + 6'], {}],
      ['t-5', 'The quadratic formula', [], {}],
    ],
  },
  { id: 'm-3', title: 'Functions', description: 'Notation, domain and range.', topics: [] },
]

const buildModules = (viewed: string | null, specs = SPECS): PlanModule[] => specs.map((spec, index) => {
  const topics = spec.topics.map(([id, title, objectives, statuses], position) => topic(id, title, position + 1, objectives, statuses, viewed))
  const covered = topics.filter((entry) => (viewed ? entry.status === 'taught' || entry.status === 'knows_it' : (entry.covered_count ?? 0) === 3)).length
  return {
    id: spec.id, title: spec.title, description: spec.description, position: index + 1,
    state: covered === 0 ? (topics.some((entry) => (viewed ? (entry.status ?? 'none') !== 'none' : (entry.statuses ?? []).some((item) => item.status !== 'none'))) ? 'in_progress' : 'not_started') : covered === topics.length ? 'complete' : 'in_progress',
    topic_count: topics.length, covered_count: covered, topics,
  }
})

const count = (modules: PlanModule[]) => ({
  modules: modules.length,
  topics: modules.reduce((sum, module) => sum + module.topics.length, 0),
  objectives: modules.reduce((sum, module) => sum + module.topics.reduce((inner, entry) => inner + entry.objectives.length, 0), 0),
})

const base = (over: Partial<CoursePlan>): CoursePlan => ({
  course: { id: 'c-1', name: 'Algebra 1 Small Group', subject: 'Mathematics', level: 'High School', colour: 'teal', status: 'active', is_sample: false },
  students: [CASEY, ALEX, DANA],
  view: { student_id: 'everyone', one_to_one: false },
  plan: { id: 'p-1', status: 'active', counts: { modules: 0, topics: 0, objectives: 0 }, created_at: '2026-11-01T00:00:00Z' },
  can: { edit_plan: true, set_status: true },
  modules: [], next: [], next_differs: false,
  progress: { covered: 0, total: 0, percent: 0, students: 3, average: true }, per_student: [], pending_proposals: 0,
  ...over,
})

/** A group course, Everyone view: three students with different next topics. */
export function groupPlan(over: Partial<CoursePlan> = {}): CoursePlan {
  const modules = buildModules(null)
  return base({
    modules, plan: { id: 'p-1', status: 'active', counts: count(modules), created_at: '2026-11-01T00:00:00Z' },
    next: [
      { topic_id: 't-3', title: 'Graphing lines', module_id: 'm-1', module_title: 'Linear equations' },
      { topic_id: 't-2', title: 'Two-step equations', module_id: 'm-1', module_title: 'Linear equations' },
    ],
    next_differs: true,
    progress: { covered: 1, total: 5, percent: 20, students: 3, average: true },
    ...over,
  })
}

/** A group course seen as one student. */
export function studentPlan(student: PlanStudent = CASEY, over: Partial<CoursePlan> = {}): CoursePlan {
  const modules = buildModules(student.id)
  return base({
    modules, plan: { id: 'p-1', status: 'active', counts: count(modules), created_at: '2026-11-01T00:00:00Z' },
    view: { student_id: student.id, one_to_one: false },
    next: [{ topic_id: 't-3', title: 'Graphing lines', module_id: 'm-1', module_title: 'Linear equations' }],
    progress: { covered: 1, total: 5, percent: 20, students: 1, average: false },
    ...over,
  })
}

/** A one-to-one course: the single student, no selector. */
export function oneToOnePlan(over: Partial<CoursePlan> = {}): CoursePlan {
  return studentPlan(CASEY, {
    course: { id: 'c-1', name: 'Casey: Algebra', subject: 'Mathematics', level: null, colour: 'teal', status: 'active', is_sample: false },
    students: [CASEY], view: { student_id: CASEY.id, one_to_one: true },
    ...over,
  })
}

/** An Active plan with no module yet: Start blank lands here. */
export const emptyPlan = (over: Partial<CoursePlan> = {}): CoursePlan => base({ ...over })

/** A course with no plan at all: the Build the course plan card. */
export const noPlan = (over: Partial<CoursePlan> = {}): CoursePlan => base({ plan: null, ...over })

export const SOURCES: PlanSource[] = [
  { course_id: 'c-9', name: 'Algebra 2 Evening', subject: 'Mathematics', level: null, colour: 'rose', is_sample: false, archived: false, modules: 8, topics: 32, objectives: 96 },
  { course_id: 'c-8', name: 'Physics Foundations', subject: 'Physics', level: null, colour: 'amber', is_sample: false, archived: false, modules: 1, topics: 1, objectives: 0 },
  { course_id: 'sample-course', name: 'Algebra 1 Small Group', subject: 'Mathematics', level: 'High School', colour: 'teal', is_sample: true, archived: false, modules: 8, topics: 32, objectives: 96 },
]

export const SOURCE_PREVIEW: PlanModule[] = buildModules(null, SPECS.slice(0, 2))

const proposal = (over: Partial<ProposalRow>): ProposalRow => ({
  id: 'pr-1', topic_id: 't-2', topic_title: 'Two-step equations', module_title: 'Linear equations', student_id: 's-2',
  student: { first_name: 'Casey', last_name: 'Davis' }, current_status: 'taught', proposed_status: 'needs_work', source: 'starting_check', source_label: 'from the starting check',
  source_id: null, created_at: '2026-12-02T09:00:00Z', replaces_hand_choice: false, replaces_since: null, superseded: false, superseded_by: null, ...over,
})

export const PROPOSALS: ProposalRow[] = [
  proposal({ id: 'pr-1' }),
  proposal({ id: 'pr-2', topic_id: 't-1', topic_title: 'One-step equations', current_status: 'none', proposed_status: 'knows_it', replaces_hand_choice: true, replaces_since: '2026-12-03T09:00:00Z' }),
  proposal({ id: 'pr-3', topic_id: 't-3', topic_title: 'Graphing lines', student_id: 's-1', student: { first_name: 'Alex', last_name: 'Thompson' }, current_status: 'next', proposed_status: 'taught', source: 'lesson_summary' }),
  proposal({ id: 'pr-4', topic_id: 't-3', topic_title: 'Graphing lines', student_id: 's-1', student: { first_name: 'Alex', last_name: 'Thompson' }, current_status: 'next', proposed_status: 'needs_work', source: 'homework', superseded: true, superseded_by: 'pr-3', created_at: '2026-11-28T09:00:00Z' }),
]
