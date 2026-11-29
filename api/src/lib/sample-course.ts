import { supabase } from './supabase'
import type { StatusRow } from './topic-status'

/*
 * The sample course (04, 02 ONB-06, 03 DB-02): Algebra 1 Small Group, a
 * ready-made course so a new owner can see Kanvise working before real
 * students arrive.
 *
 * What is stored: one `courses` row per account with is_sample = true (and, once
 * course plans exist, its plan). What is never stored: its students, its tutor
 * and their topic statuses. They live in this file and are built on demand, each
 * marked as demo data. Nothing can leak into a real list, count, search,
 * invitation, email or notification because no row exists for it. The ids
 * ("sample-alex") are not UUIDs, so no write can accept them.
 *
 * The plan content is general algebra with no exam board (00 section 13).
 */

export const SAMPLE_NAME = 'Algebra 1 Small Group'
export const SAMPLE_SUBJECT = 'Mathematics'
export const SAMPLE_LEVEL = 'High School'
export const SAMPLE_COLOUR = 'teal'
export const SAMPLE_DESCRIPTION = 'Weekly paired algebra sessions for two grade 9 students, building from linear equations to quadratics.'
const SAMPLE_SLUG = 'algebra-1-small-group-sample'

export type SamplePlanModule = {
  key: string
  title: string
  description: string
  topics: Array<{ key: string; title: string; objectives: [string, string, string] }>
}

type ModuleSource = { title: string; description: string; topics: Array<[string, [string, string, string]]> }

const MODULES: ModuleSource[] = [
  {
    title: 'Numbers and Expressions',
    description: 'Read, write and simplify algebraic expressions.',
    topics: [
      ['Order of operations', ['State the order in which operations are done', 'Evaluate expressions with brackets and powers', 'Spot and fix common order mistakes']],
      ['Evaluating expressions', ['Substitute values for variables', 'Evaluate expressions with negative numbers', 'Write a rule for a pattern as an expression']],
      ['Simplifying expressions', ['Identify like terms', 'Combine like terms', 'Simplify expressions with several variables']],
      ['The distributive property', ['Expand a single bracket', 'Expand and then simplify', 'Use the property to calculate mentally']],
    ],
  },
  {
    title: 'Linear Equations',
    description: 'Solve equations in one variable and check the answers.',
    topics: [
      ['Solving one-step equations', ['Use inverse operations', 'Solve equations with addition and subtraction', 'Solve equations with multiplication and division']],
      ['Solving two-step equations', ['Choose the order of inverse operations', 'Solve equations with a negative coefficient', 'Solve equations with fractions']],
      ['Variables on both sides', ['Collect variable terms on one side', 'Solve equations with brackets', 'Recognise equations with no solution or many']],
      ['Checking solutions', ['Substitute a solution back in', 'Explain why a solution is wrong', 'Write and solve an equation for a word problem']],
    ],
  },
  {
    title: 'Inequalities',
    description: 'Describe and solve ranges of values.',
    topics: [
      ['Writing inequalities', ['Use the symbols <, >, \u2264 and \u2265', 'Translate sentences into inequalities', 'Read inequalities aloud']],
      ['One-step inequalities', ['Solve by inverse operations', 'Explain why the sign flips when multiplying by a negative', 'Check a solution with a test value']],
      ['Multi-step inequalities', ['Solve inequalities with two steps', 'Solve inequalities with variables on both sides', 'Solve a word problem with an inequality']],
      ['Graphing on a number line', ['Draw open and closed circles', 'Graph a solution set', 'Write an inequality from a graph']],
    ],
  },
  {
    title: 'Linear Functions',
    description: 'Understand lines, slope and how to write their equations.',
    topics: [
      ['Coordinates and graphs', ['Plot points in all four quadrants', 'Make a table of values', 'Draw a line from a table']],
      ['Slope', ['Describe slope as rise over run', 'Calculate slope from two points', 'Tell positive, negative, zero and undefined slopes apart']],
      ['Slope-intercept form', ['Read slope and intercept from y = mx + b', 'Graph a line from its equation', 'Rewrite an equation in slope-intercept form']],
      ['Writing linear equations', ['Write an equation from a slope and a point', 'Write an equation from two points', 'Model a real situation with a line']],
    ],
  },
  {
    title: 'Systems of Linear Equations',
    description: 'Find where two lines meet, in three different ways.',
    topics: [
      ['Solving by graphing', ['Graph two lines on one grid', 'Read the intersection point', 'Explain what no solution and many solutions look like']],
      ['Solving by substitution', ['Isolate a variable', 'Substitute into the other equation', 'Check the solution in both equations']],
      ['Solving by elimination', ['Add or subtract equations to remove a variable', 'Multiply an equation to match coefficients', 'Choose between substitution and elimination']],
      ['Systems in word problems', ['Define two variables', 'Write a system from a situation', 'Interpret the solution in context']],
    ],
  },
  {
    title: 'Exponents and Polynomials',
    description: 'Work with powers and add, subtract and multiply polynomials.',
    topics: [
      ['Laws of exponents', ['Multiply and divide powers with the same base', 'Raise a power to a power', 'Explain zero and negative exponents']],
      ['Scientific notation', ['Write large numbers in scientific notation', 'Write small numbers in scientific notation', 'Multiply numbers in scientific notation']],
      ['Adding and subtracting polynomials', ['Name the parts of a polynomial', 'Add polynomials', 'Subtract polynomials']],
      ['Multiplying polynomials', ['Multiply a monomial by a polynomial', 'Multiply two binomials', 'Use an area model to check']],
    ],
  },
  {
    title: 'Factoring',
    description: 'Break expressions into products and use that to solve equations.',
    topics: [
      ['Common factors', ['Find the greatest common factor', 'Factor it out of an expression', 'Check by expanding']],
      ['Factoring trinomials', ['Factor when the leading coefficient is 1', 'Factor when the leading coefficient is not 1', 'Recognise a trinomial that does not factor']],
      ['Difference of squares', ['Recognise a difference of squares', 'Factor it', 'Combine with a common factor']],
      ['Solving by factoring', ['Use the zero product property', 'Solve a quadratic equation by factoring', 'Check both solutions']],
    ],
  },
  {
    title: 'Quadratic Functions',
    description: 'Graph parabolas and solve quadratic equations.',
    topics: [
      ['Graphing parabolas', ['Identify the vertex and axis of symmetry', 'Find the intercepts', 'Sketch a parabola from its equation']],
      ['Completing the square', ['Complete the square for a simple expression', 'Solve an equation by completing the square', 'Write a quadratic in vertex form']],
      ['The quadratic formula', ['State the quadratic formula', 'Substitute the coefficients correctly', 'Use the discriminant to count solutions']],
      ['Quadratics in context', ['Model a falling object', 'Find a maximum or minimum', 'Choose the best solving method']],
    ],
  },
]

/** 8 modules, 32 topics, 96 objectives (04 CRS-04). */
export const SAMPLE_PLAN: SamplePlanModule[] = MODULES.map((module, moduleIndex) => ({
  key: `m${moduleIndex + 1}`,
  title: module.title,
  description: module.description,
  topics: module.topics.map(([title, objectives], topicIndex) => ({
    key: `m${moduleIndex + 1}t${topicIndex + 1}`,
    title,
    objectives,
  })),
}))

export type SamplePerson = { id: string; first_name: string; last_name: string; has_email: boolean; is_demo: true }

export const SAMPLE_STUDENTS: SamplePerson[] = [
  { id: 'sample-alex', first_name: 'Alex', last_name: 'Thompson', has_email: false, is_demo: true },
  { id: 'sample-casey', first_name: 'Casey', last_name: 'Davis', has_email: true, is_demo: true },
]

export const SAMPLE_TUTOR: SamplePerson = { id: 'sample-tutor', first_name: 'Michael', last_name: 'Chen', has_email: true, is_demo: true }

export type SampleTopicStatus = 'taught' | 'knows_it' | 'needs_work' | 'next'

/**
 * The fixed statuses the sample students have, by topic key. Alex has covered
 * 6 topics (module 1 and the start of module 2) and Casey 18 (modules 1 to 4
 * and the start of module 5), so the group's bar, the average of the two, is
 * "12 of 32 topics covered". Next, Needs work and Taught all appear, so the
 * chips and the Review changes sheet can be seen on the sample.
 */
export function sampleTopicStatuses(): Record<string, Record<string, SampleTopicStatus>> {
  const alex: Record<string, SampleTopicStatus> = {}
  const casey: Record<string, SampleTopicStatus> = {}
  SAMPLE_PLAN.forEach((module, moduleIndex) => {
    module.topics.forEach((topic, topicIndex) => {
      if (moduleIndex === 0) {
        alex[topic.key] = topicIndex === 3 ? 'taught' : 'knows_it'
      } else if (moduleIndex === 1) {
        if (topicIndex === 0) alex[topic.key] = 'knows_it'
        else if (topicIndex === 1) alex[topic.key] = 'taught'
        else if (topicIndex === 2) alex[topic.key] = 'needs_work'
        else alex[topic.key] = 'next'
      } else if (moduleIndex === 2 && topicIndex < 2) {
        alex[topic.key] = 'next'
      }
      if (moduleIndex < 4) {
        casey[topic.key] = 'knows_it'
      } else if (moduleIndex === 4) {
        if (topicIndex < 2) casey[topic.key] = 'taught'
        else if (topicIndex === 2) casey[topic.key] = 'next'
      }
    })
  })
  return { 'sample-alex': alex, 'sample-casey': casey }
}

const COVERED = new Set<string>(['taught', 'knows_it'])

/** When a sample status was last set, and by what: fixed, so the same line shows every time. */
export function sampleLastChange(status: SampleTopicStatus) {
  if (status === 'needs_work') return { source: 'starting_check' as const, changed_at: '2026-11-26T10:00:00.000Z', why: null }
  if (status === 'next') return { source: 'by_hand' as const, changed_at: '2026-12-01T10:00:00.000Z', why: null }
  return { source: 'lesson_summary' as const, changed_at: '2026-11-30T10:00:00.000Z', why: null }
}

/**
 * Topics covered by each sample student, among the topic keys that are still in
 * the plan (an owner who removes a topic lowers the numbers, as for a real course).
 */
export function sampleCoveredPerStudent(presentKeys: Iterable<string>) {
  const keys = new Set(presentKeys)
  const statuses = sampleTopicStatuses()
  return SAMPLE_STUDENTS.map((student) => ({
    student_id: student.id,
    covered: Object.entries(statuses[student.id] || {}).filter(([key, status]) => keys.has(key) && COVERED.has(status)).length,
  }))
}

/** The plan as the JSON the plan-creating database function takes; each topic keeps its fixture key. */
export function samplePlanJson() {
  return SAMPLE_PLAN.map((module) => ({
    title: module.title,
    description: module.description,
    topics: module.topics.map((topic) => ({ title: topic.title, seed_key: topic.key, objectives: topic.objectives })),
  }))
}

/**
 * The sample students' statuses as database-shaped rows, given the topic id of
 * each fixture key (a topic the owner removed is simply absent). Next places
 * follow the fixture order per student.
 */
export function sampleStatusRows(topicIdByKey: Map<string, string>): StatusRow[] {
  const rows: StatusRow[] = []
  for (const [studentId, byTopic] of Object.entries(sampleTopicStatuses())) {
    let place = 0
    for (const [key, status] of Object.entries(byTopic)) {
      const topicId = topicIdByKey.get(key)
      if (!topicId) continue
      const change = sampleLastChange(status)
      rows.push({
        topic_id: topicId,
        student_id: studentId,
        status,
        source: change.source,
        next_position: status === 'next' ? (place += 1) : null,
        changed_at: change.changed_at,
        why: change.why,
      })
    }
  }
  return rows
}

export type SampleProposal = {
  id: string
  student_id: string
  topic_key: string
  proposed_status: 'taught' | 'needs_work' | 'knows_it'
  source: 'lesson_summary' | 'homework' | 'quiz'
  days_ago: number
}

/**
 * Review changes rows the sample shows (CRS-08): Alex has a lesson summary and
 * an older quiz result on one topic (so the older one shows as replaced by the
 * newer), a homework result, and Casey has a lesson summary that would replace
 * a status the tutor set by hand. Never stored; accepting is refused.
 */
export const SAMPLE_PROPOSALS: SampleProposal[] = [
  { id: 'sample-proposal-1', student_id: 'sample-alex', topic_key: 'm2t4', proposed_status: 'taught', source: 'lesson_summary', days_ago: 1 },
  { id: 'sample-proposal-2', student_id: 'sample-alex', topic_key: 'm2t4', proposed_status: 'knows_it', source: 'quiz', days_ago: 3 },
  { id: 'sample-proposal-3', student_id: 'sample-alex', topic_key: 'm2t3', proposed_status: 'knows_it', source: 'homework', days_ago: 2 },
  { id: 'sample-proposal-4', student_id: 'sample-casey', topic_key: 'm5t3', proposed_status: 'taught', source: 'lesson_summary', days_ago: 1 },
]

/** The proposals above as database-shaped rows (never stored), dated relative to now. */
export function sampleProposalRows(topicIdByKey: Map<string, string>, now = new Date()) {
  return SAMPLE_PROPOSALS.flatMap((proposal) => {
    const topicId = topicIdByKey.get(proposal.topic_key)
    if (!topicId) return []
    return [{
      id: proposal.id,
      topic_id: topicId,
      student_id: proposal.student_id,
      proposed_status: proposal.proposed_status,
      source: proposal.source,
      source_id: null,
      created_at: new Date(now.getTime() - proposal.days_ago * 86_400_000).toISOString(),
    }]
  })
}

const db = supabase as any
const SAMPLE_COLUMNS = 'id, name, subject, level, colour, description, status, is_trial, is_sample, created_at'

export type SampleCourseRow = {
  id: string
  name: string
  subject: string | null
  level: string | null
  colour: string | null
  description: string | null
  status: string
  is_trial: boolean
  is_sample: boolean
  created_at: string
}

export async function findSampleCourse(accountId: string): Promise<SampleCourseRow | null> {
  const { data, error } = await db.from('courses').select(SAMPLE_COLUMNS)
    .eq('school_id', accountId).eq('kind', 'course').eq('is_sample', true).maybeSingle()
  if (error) throw error
  return data ?? null
}

/** True once the owner deleted the sample: it is never created again for that account. */
async function sampleWasDismissed(accountId: string) {
  const { data, error } = await db.from('account_onboarding_answers').select('sample_dismissed_at').eq('school_id', accountId).maybeSingle()
  if (error) throw error
  return Boolean(data?.sample_dismissed_at)
}

/**
 * The account's sample course, created if it does not exist and was not
 * deleted before. Safe to call twice at once: the second insert loses to the
 * one-sample-per-account index and reads the first.
 */
export async function ensureSampleCourse(accountId: string, createdBy: string): Promise<SampleCourseRow | null> {
  const existing = await findSampleCourse(accountId)
  if (existing) return existing
  if (await sampleWasDismissed(accountId)) return null
  const { data, error } = await db.from('courses').insert({
    school_id: accountId,
    kind: 'course',
    is_sample: true,
    name: SAMPLE_NAME,
    slug: SAMPLE_SLUG,
    subject: SAMPLE_SUBJECT,
    level: SAMPLE_LEVEL,
    colour: SAMPLE_COLOUR,
    description: SAMPLE_DESCRIPTION,
    is_published: false,
    created_by: createdBy,
  }).select(SAMPLE_COLUMNS).single()
  if (error) {
    if (error.code === '23505') return findSampleCourse(accountId)
    throw error
  }
  return data
}

/** Deletes the sample course and remembers that it was deleted ("Delete sample data"). */
export async function deleteSampleCourse(accountId: string) {
  const { error } = await db.from('courses').delete().eq('school_id', accountId).eq('kind', 'course').eq('is_sample', true)
  if (error) throw error
  const dismissed = await db.from('account_onboarding_answers')
    .update({ sample_dismissed_at: new Date().toISOString() }).eq('school_id', accountId)
  if (dismissed.error) throw dismissed.error
}

/**
 * Gives the sample course its plan (8 modules, 32 topics, 96 objectives) when
 * it has none. The plan is real rows, so the owner can try editing it; only
 * the students' progress stays fixed. Safe to call twice at once: the second
 * call loses to the one-plan-per-course rule and does nothing.
 */
export async function ensureSamplePlan(accountId: string, course: { id: string; created_by: string }) {
  const { error } = await db.rpc('create_course_plan', {
    p_school_id: accountId,
    p_course_id: course.id,
    p_created_by: course.created_by,
    p_status: 'active',
    p_modules: samplePlanJson(),
    p_copied_from: null,
  })
  if (error && !String(error.message || '').includes('PLAN_EXISTS')) throw error
}

/** The fixture keys of the sample topics still in its plan. */
export async function sampleKeysInPlan(accountId: string, courseId: string): Promise<string[]> {
  const { data, error } = await db.from('plan_topics').select('seed_key').eq('school_id', accountId).eq('course_id', courseId).not('seed_key', 'is', null)
  if (error) throw error
  return ((data || []) as Array<{ seed_key: string }>).map((row) => row.seed_key)
}
