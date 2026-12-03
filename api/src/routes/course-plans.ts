import { Hono } from 'hono'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import { reachProductCourse } from '../lib/course-reach'
import { loadCoursePeople, loadTutorCards, rethrow, UUID_PATTERN, type CourseRow, type PersonCard } from '../lib/product-courses'
import {
  assemblePlanView,
  copyStructure,
  effectivePlanStatus,
  loadCopySources,
  loadPlan,
  loadPlanTree,
  loadStatusRows,
  planItemDependencies,
  PLAN_LIMITS,
  snapshotOf,
  type ItemKind,
  type PlanRow,
  type PlanTree,
} from '../lib/course-plan'
import {
  acceptProposals,
  describeProposals,
  dismissProposals,
  loadReviewableProposals,
} from '../lib/topic-status-proposals'
import {
  ensureSamplePlan,
  sampleProposalRows,
  SAMPLE_STUDENTS,
  sampleStatusRows,
} from '../lib/sample-course'
import { lastChange, NEXT_LIMIT, orderProposals, TOPIC_STATUSES, type StatusRow } from '../lib/topic-status'
import { regenerateUntouchedModulesDraftSchema } from '../kavi/contracts'
import { applyConfirmedModuleReplacements, SupabaseCoursePlanDataSource } from '../kavi/features/course-plan'
import { KaviConflictError } from '../kavi/service'
import type { AccountContext, TenantUser, TenantVariables } from '../types'

/*
 * Course plans (04 CRS-04, CRS-06, CRS-08): the plan of a course, the
 * statuses each student has on its topics, and the changes waiting for the
 * tutor to review. Mounted at /course-hub next to the course routes.
 *
 * | Who                                  | Plan and statuses                         |
 * |--------------------------------------|-------------------------------------------|
 * | admin, independent owner             | every course of the account               |
 * | tutor assigned to the course         | that course                               |
 * | tutor not on the course, other account | 404, as if the course did not exist     |
 * | student                              | 403: the student view is a separate route |
 *
 * The sample course keeps its plan as real rows, so the owner can try editing
 * it. Its students' statuses and review rows come from a fixture and are never
 * written; changing them answers 409 SAMPLE_COURSE.
 *
 * Undo after removing something nobody uses: the removal answers with the
 * removed item and where it was (`undo`); POST /plan/restore puts it back.
 * The server keeps nothing between the two calls, the web app keeps the
 * answer for the 10 seconds the toast shows. Restoring creates new rows.
 */

export const coursePlansRouter = new Hono<{ Variables: TenantVariables }>()

coursePlansRouter.use('*', jwtVerificationMiddleware, profileResolutionMiddleware, accountContextMiddleware)

const staff = requireMembershipRole('admin', 'tutor')

const db = supabase as any
const uuid = z.string().regex(UUID_PATTERN)
const accountOf = (c: any) => c.get('account') as AccountContext
const dbCode = (error: unknown) => String((error as any)?.message || '')

function failed(c: any, error: unknown, what: string) {
  console.error(`[course-plans] ${what} failed`, { message: error instanceof Error ? error.message : (error as any)?.message || 'unknown', code: (error as any)?.code })
  return c.json({ error: `We couldn't ${what}. Try again.`, code: 'COURSE_PLAN_UNAVAILABLE' }, 503)
}

const invalid = (c: any, field: string, message: string) => c.json({ error: message, code: 'VALIDATION_ERROR', details: { field } }, 400)
const notFound = (c: any, what = 'Course') => c.json({ error: `${what} not found`, code: 'NOT_FOUND' }, 404)
const sampleBlocked = (c: any) => c.json({ error: 'This is a sample course. Create your own course to do that.', code: 'SAMPLE_COURSE' }, 409)
const archivedBlocked = (c: any) => c.json({ error: 'Restore this course before you change its plan.', code: 'COURSE_ARCHIVED' }, 409)
const noPlan = (c: any) => c.json({ error: 'This course has no plan yet.', code: 'PLAN_NOT_FOUND' }, 404)

function firstIssue(c: any, error: z.ZodError, messages: Record<string, string> = {}) {
  const field = String(error.issues[0]?.path[0] ?? 'body')
  return invalid(c, field, messages[field] || 'Check what you entered and try again.')
}

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((value) => (value ? value : null))
/** Everyone, a student of the course, or one of the sample course's demo students. */
const studentRef = z.union([z.literal('everyone'), uuid, z.string().regex(/^sample-[a-z]{1,20}$/)])

type Reached = { course: CourseRow } | { response: Response }

async function reach(c: any): Promise<Reached> {
  const course = await reachProductCourse(c, c.req.param('id') as string)
  return course ? { course } : { response: notFound(c) as Response }
}

type ViewPerson = { id: string; first_name: string; last_name: string; is_demo?: true }

/** The students whose progress the plan shows: enrolled students, or the sample's demo students. */
async function planStudents(accountId: string, course: CourseRow): Promise<ViewPerson[]> {
  if (course.is_sample) return SAMPLE_STUDENTS.map((student) => ({ id: student.id, first_name: student.first_name, last_name: student.last_name, is_demo: true as const }))
  const people = await loadCoursePeople(accountId, [course.id])
  return (people.students.get(course.id) || []).filter((student) => student.state === 'enrolled').map((student) => ({ id: student.id, first_name: student.first_name, last_name: student.last_name }))
}

async function loadPlanFor(accountId: string, course: CourseRow): Promise<PlanRow | null> {
  const plan = await loadPlan(accountId, course.id)
  if (plan || !course.is_sample) return plan
  await ensureSamplePlan(accountId, course)
  return loadPlan(accountId, course.id)
}

const topicIdsByKey = (tree: PlanTree) => new Map(tree.topics.filter((topic) => topic.seed_key).map((topic) => [topic.seed_key as string, topic.id]))

/** Each student's status rows: stored for a real course, the fixture for the sample. */
async function statusRowsFor(accountId: string, course: CourseRow, tree: PlanTree): Promise<StatusRow[]> {
  return course.is_sample ? sampleStatusRows(topicIdsByKey(tree)) : loadStatusRows(accountId, course.id)
}

async function proposalRowsFor(accountId: string, course: CourseRow, tree: PlanTree) {
  if (course.is_sample) return sampleProposalRows(topicIdsByKey(tree))
  return (await loadReviewableProposals(accountId, course.id)).rows
}

// ---------------------------------------------------------------------------
// GET /course-hub/:id/plan
// ---------------------------------------------------------------------------

const viewQuerySchema = z.object({ student_id: studentRef.optional() })

async function planPayload(c: any, course: CourseRow, requestedView?: string) {
  const account = accountOf(c)
  const students = await planStudents(account.id, course)
  const view = requestedView ?? (students.length === 1 ? students[0].id : 'everyone')
  if (view !== 'everyone' && !students.some((student) => student.id === view)) {
    return { problem: invalid(c, 'student_id', 'That student is not on this course.') as Response }
  }
  const plan = await loadPlanFor(account.id, course)
  const header = {
    course: { id: course.id, name: course.name, subject: course.subject, level: course.level, colour: course.colour, status: course.status, is_sample: course.is_sample },
    students,
    view: { student_id: view, one_to_one: students.length === 1 },
  }
  if (!plan) {
    return {
      data: {
        ...header,
        plan: null,
        can: { edit_plan: course.status === 'active', set_status: false },
        modules: [],
        next: [],
        next_differs: false,
        progress: { covered: 0, total: 0, percent: 0, students: students.length, average: students.length > 1 },
        per_student: [],
        pending_proposals: 0,
      },
    }
  }
  const tree = await loadPlanTree(account.id, plan)
  const statuses = await statusRowsFor(account.id, course, tree)
  const assembled = assemblePlanView({ tree, statuses, students, view })
  const status = effectivePlanStatus(plan.status, course.status)
  const waiting = orderProposals(await proposalRowsFor(account.id, course, tree)).filter((row) => !row.superseded).length
  return {
    data: {
      ...header,
      plan: {
        id: plan.id,
        status,
        counts: { modules: tree.modules.length, topics: tree.topics.length, objectives: tree.objectives.length },
        created_at: plan.created_at,
      },
      can: { edit_plan: course.status === 'active', set_status: course.status === 'active' && !course.is_sample && status === 'active' },
      ...assembled,
      pending_proposals: waiting,
    },
  }
}

coursePlansRouter.get('/:id/plan', staff, async (c) => {
  const parsed = viewQuerySchema.safeParse(Object.fromEntries(new URL(c.req.url).searchParams))
  if (!parsed.success) return invalid(c, 'student_id', 'Choose Everyone or a student of this course.')
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const result = await planPayload(c, found.course, parsed.data.student_id)
    if ('problem' in result) return result.problem
    return c.json({ data: result.data })
  } catch (error) {
    return failed(c, error, 'load this course plan')
  }
})

coursePlansRouter.get('/:id/plan-topics', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const account = accountOf(c)
    const plan = await loadPlanFor(account.id, found.course)
    if (!plan) return c.json({ data: [] })
    const tree = await loadPlanTree(account.id, plan)
    const moduleOrder = new Map(tree.modules.map((m, idx) => [m.id, { title: m.title, order: m.position ?? idx }]))
    const rows = [...tree.topics]
      .sort((a, b) => {
        const ma = moduleOrder.get(a.module_id)?.order ?? 0
        const mb = moduleOrder.get(b.module_id)?.order ?? 0
        return ma !== mb ? ma - mb : (a.position ?? 0) - (b.position ?? 0)
      })
      .map((topic) => ({
        id: topic.id,
        title: topic.title,
        module_title: moduleOrder.get(topic.module_id)?.title ?? '',
      }))
    return c.json({ data: rows })
  } catch (error) {
    return failed(c, error, 'load course plan topics')
  }
})

// ---------------------------------------------------------------------------
// Starting a plan: Start blank, Copy plan from another course, Use this plan
// ---------------------------------------------------------------------------

coursePlansRouter.post('/:id/plan/start-blank', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const { course } = found
    if (course.status === 'archived') return archivedBlocked(c)
    const { error } = await db.rpc('create_course_plan', {
      p_school_id: accountOf(c).id,
      p_course_id: course.id,
      p_created_by: (c.get('user') as TenantUser).id,
      p_status: 'active',
      p_modules: [],
      p_copied_from: null,
    })
    if (error) {
      if (dbCode(error) === 'PLAN_EXISTS') return c.json({ error: 'This course already has a plan.', code: 'PLAN_EXISTS' }, 409)
      throw error
    }
    const result = await planPayload(c, course)
    if ('problem' in result) return result.problem
    return c.json({ data: result.data }, 201)
  } catch (error) {
    return failed(c, error, 'start this plan')
  }
})

/** The sample's plan is made on demand, so an admin who has never opened it still sees it in the list. */
async function readySources(c: any, course: CourseRow) {
  const account = accountOf(c)
  const isAdmin = account.role === 'admin'
  if (isAdmin) {
    const sample = rethrow(await db.from('courses').select('id, created_by').eq('school_id', account.id).eq('kind', 'course').eq('is_sample', true).maybeSingle()) as { id: string; created_by: string } | null
    if (sample && sample.id !== course.id) await ensureSamplePlan(account.id, sample)
  }
  return loadCopySources(account.id, { isAdmin, userId: (c.get('user') as TenantUser).id }, course.id)
}

coursePlansRouter.get('/:id/plan/sources', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    return c.json({ data: await readySources(c, found.course) })
  } catch (error) {
    return failed(c, error, 'load the plans you can copy')
  }
})

const copyBodySchema = z.object({ source_course_id: uuid }).strict()

coursePlansRouter.post('/:id/plan/copy-from', staff, async (c) => {
  const parsed = copyBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'source_course_id', 'Choose a course to copy the plan from.')
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const { course } = found
    const account = accountOf(c)
    if (course.status === 'archived') return archivedBlocked(c)
    if (await loadPlan(account.id, course.id)) return c.json({ error: 'This course already has a plan.', code: 'PLAN_EXISTS' }, 409)
    const source = (await readySources(c, course)).find((row) => row.course_id === parsed.data.source_course_id)
    if (!source) return c.json({ error: "That plan isn't available to copy.", code: 'SOURCE_NOT_FOUND' }, 404)
    const sourcePlan = await loadPlan(account.id, source.course_id)
    if (!sourcePlan) return c.json({ error: "That plan isn't available to copy.", code: 'SOURCE_NOT_FOUND' }, 404)
    const modules = copyStructure(await loadPlanTree(account.id, sourcePlan))
    const { error } = await db.rpc('create_course_plan', {
      p_school_id: account.id,
      p_course_id: course.id,
      p_created_by: (c.get('user') as TenantUser).id,
      p_status: 'active',
      p_modules: modules,
      p_copied_from: sourcePlan.id,
    })
    if (error) {
      if (dbCode(error) === 'PLAN_EXISTS') return c.json({ error: 'This course already has a plan.', code: 'PLAN_EXISTS' }, 409)
      if (dbCode(error) === 'SOURCE_NOT_FOUND') return c.json({ error: "That plan isn't available to copy.", code: 'SOURCE_NOT_FOUND' }, 404)
      throw error
    }
    const result = await planPayload(c, course)
    if ('problem' in result) return result.problem
    return c.json({ data: result.data, message: `Plan copied from ${source.name}.` }, 201)
  } catch (error) {
    return failed(c, error, 'copy this plan')
  }
})

// Use this plan: a Draft (from Kavi, step 10) becomes Active. No endpoint makes a Draft in 4a.
coursePlansRouter.post('/:id/plan/use', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const { course } = found
    const account = accountOf(c)
    if (course.status === 'archived') return archivedBlocked(c)
    const plan = await loadPlan(account.id, course.id)
    if (!plan) return noPlan(c)
    if (plan.status !== 'draft') return c.json({ error: 'Only a draft plan can be used.', code: 'NOT_A_DRAFT' }, 409)
    const now = new Date().toISOString()
    rethrow(await db.from('course_plans').update({ status: 'active', activated_at: now, updated_at: now })
      .eq('school_id', account.id).eq('id', plan.id).eq('status', 'draft'))
    const result = await planPayload(c, course)
    if ('problem' in result) return result.problem
    return c.json({ data: result.data })
  } catch (error) {
    return failed(c, error, 'use this plan')
  }
})

// Delete the entire course plan (modules, topics cascade; lessons/summaries stay).
coursePlansRouter.delete('/:id/plan', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    if (found.course.is_sample) return sampleBlocked(c)
    const ready = await planToEdit(c, found.course)
    if ('response' in ready) return ready.response
    const account = accountOf(c)
    rethrow(
      await db
        .from('course_plans')
        .delete()
        .eq('school_id', account.id)
        .eq('course_id', found.course.id)
        .eq('id', ready.plan.id),
    )
    return c.json({ data: { deleted: true } })
  } catch (error) {
    return failed(c, error, 'delete this course plan')
  }
})

const kaviPlanBodySchema = z.object({
  draft_id: uuid,
  modules: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    description: optionalText(300),
    why_this_order: optionalText(500),
    topics: z.array(z.object({
      title: z.string().trim().min(1).max(160),
      objectives: z.array(z.string().trim().min(1).max(300)).max(PLAN_LIMITS.objectives).default([]),
    }).strict()).max(PLAN_LIMITS.topics).default([]),
  }).strict()).min(1).max(PLAN_LIMITS.modules),
}).strict()

coursePlansRouter.post('/:id/plan/from-kavi', staff, async (c) => {
  const parsed = kaviPlanBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return firstIssue(c, parsed.error, { modules: 'Add at least one module.' })
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const { course } = found
    const account = accountOf(c)
    if (course.status === 'archived') return archivedBlocked(c)
    if (await loadPlan(account.id, course.id)) {
      return c.json({ error: 'This course already has a plan.', code: 'PLAN_EXISTS' }, 409)
    }
    const { error } = await db.rpc('create_course_plan', {
      p_school_id: account.id,
      p_course_id: course.id,
      p_created_by: (c.get('user') as TenantUser).id,
      p_status: 'draft',
      p_modules: parsed.data.modules.map((m) => ({
        title: m.title,
        description: m.description,
        topics: m.topics,
      })),
      p_copied_from: null,
    })
    if (error) {
      if (dbCode(error) === 'PLAN_EXISTS') return c.json({ error: 'This course already has a plan.', code: 'PLAN_EXISTS' }, 409)
      if (dbCode(error) === 'LIMIT_REACHED') return c.json({ error: 'This plan has too many items.', code: 'PLAN_LIMIT' }, 409)
      throw error
    }
    const createdPlan = await loadPlan(account.id, course.id)
    if (createdPlan) {
      const now = new Date().toISOString()
      for (const [index, mod] of parsed.data.modules.entries()) {
        if (!mod.why_this_order) continue
        await db.from('plan_modules')
          .update({ why_this_order: mod.why_this_order, is_edited: false, updated_at: now })
          .eq('school_id', account.id)
          .eq('plan_id', createdPlan.id)
          .eq('position', index + 1)
      }
    }
    await db.from('kavi_drafts')
      .update({ status: 'used' })
      .eq('school_id', account.id)
      .eq('id', parsed.data.draft_id)
      .eq('related_id', course.id)
    const result = await planPayload(c, course)
    if ('problem' in result) return result.problem
    return c.json({ data: result.data }, 201)
  } catch (error) {
    return failed(c, error, 'save this draft plan')
  }
})

const applyReplacementsBodySchema = z.object({
  draft_id: uuid,
  decisions: z.array(z.object({
    source_module_id: uuid,
    decision: z.enum(['replace', 'keep']),
  }).strict()).min(1).max(PLAN_LIMITS.modules),
}).strict()

coursePlansRouter.post('/:id/plan/apply-kavi-replacements', staff, async (c) => {
  const parsed = applyReplacementsBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'decisions', 'Choose Replace or Keep explicitly for every module.')
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const ready = await planToEdit(c, found.course)
    if ('response' in ready) return ready.response
    const account = accountOf(c)

    const { data: draftRow, error: draftErr } = await db.from('kavi_drafts')
      .select('id, output')
      .eq('school_id', account.id)
      .eq('id', parsed.data.draft_id)
      .eq('feature', 'regenerate_untouched_modules')
      .eq('related_id', found.course.id)
      .maybeSingle()
    if (draftErr) throw draftErr
    if (!draftRow) return notFound(c, 'Kavi draft')

    const parsedDraft = regenerateUntouchedModulesDraftSchema.safeParse(draftRow.output)
    if (!parsedDraft.success) return notFound(c, 'Kavi draft')

    const kaviSource = new SupabaseCoursePlanDataSource(db)
    const currentModules = await kaviSource.getCoursePlanModules(account.id, found.course.id)
    let applied
    try {
      applied = applyConfirmedModuleReplacements({
        currentModules,
        draft: parsedDraft.data,
        confirm: parsed.data,
      })
    } catch (err) {
      if (err instanceof KaviConflictError) {
        return c.json({ error: err.message, code: err.code }, 409)
      }
      throw err
    }

    const currentById = new Map(currentModules.map((m) => [m.id, m]))
    const replacements = applied.modules
      .filter((item): item is Extract<typeof item, { kind: 'replaced_by_kavi' }> => item.kind === 'replaced_by_kavi')
      .sort((a, b) => (currentById.get(a.sourceModuleId)?.position ?? 0) - (currentById.get(b.sourceModuleId)?.position ?? 0))

    const now = new Date().toISOString()
    for (const item of replacements) {
      const liveMod = currentById.get(item.sourceModuleId)
      if (!liveMod) continue
      const { error: rmError } = await db.rpc('plan_remove_item', {
        p_school_id: account.id,
        p_kind: 'module',
        p_item_id: item.sourceModuleId,
        p_force: true,
      })
      if (rmError) throw rmError

      const { data: insertedIds, error: insError } = await db.rpc('plan_insert_nodes', {
        p_school_id: account.id,
        p_kind: 'module',
        p_parent_id: ready.plan.id,
        p_position: liveMod.position,
        p_nodes: [{
          title: item.replacement.title.slice(0, 120),
          description: item.replacement.description?.slice(0, 300) ?? null,
          topics: item.replacement.topics.map((t) => ({
            title: t.title.slice(0, 160),
            objectives: t.objectives.map((o) => o.slice(0, 300)),
          })),
        }],
      })
      if (insError) throw insError

      const insertedId = Array.isArray(insertedIds) ? insertedIds[0] : null
      if (typeof insertedId === 'string') {
        await db.from('plan_modules')
          .update({
            why_this_order: item.replacement.why_this_order?.slice(0, 500) ?? null,
            is_edited: false,
            updated_at: now,
          })
          .eq('school_id', account.id)
          .eq('id', insertedId)
      }
    }

    await db.from('kavi_drafts')
      .update({ status: applied.draftStatus })
      .eq('school_id', account.id)
      .eq('id', parsed.data.draft_id)

    const result = await planPayload(c, found.course)
    if ('problem' in result) return result.problem
    return c.json({
      data: result.data,
      replaced_count: applied.replacedCount,
      kept_count: applied.keptProposalCount,
    })
  } catch (error) {
    return failed(c, error, 'apply Kavi module replacements')
  }
})

// ---------------------------------------------------------------------------
// Editing modules, topics and objectives
// ---------------------------------------------------------------------------

type KindConfig = {
  kind: ItemKind
  table: string
  columns: string
  label: string
  limit: number
}

const KINDS: Record<'modules' | 'topics' | 'objectives', KindConfig> = {
  modules: { kind: 'module', table: 'plan_modules', columns: 'id, plan_id, title, description, why_this_order, is_edited, position', label: 'module', limit: PLAN_LIMITS.modules },
  topics: { kind: 'topic', table: 'plan_topics', columns: 'id, module_id, title, position', label: 'topic', limit: PLAN_LIMITS.topics },
  objectives: { kind: 'objective', table: 'plan_objectives', columns: 'id, topic_id, text, position', label: 'objective', limit: PLAN_LIMITS.objectives },
}

const position = z.number().int().min(1).max(1000)

const createBodies = {
  modules: z.object({ title: z.string().trim().min(1).max(120), description: optionalText(300), position: position.optional() }).strict(),
  topics: z.object({ title: z.string().trim().min(1).max(160), position: position.optional() }).strict(),
  objectives: z.object({ text: z.string().trim().min(1).max(300), position: position.optional() }).strict(),
}
const patchBodies = {
  modules: z.object({ title: z.string().trim().min(1).max(120), description: optionalText(300), why_this_order: optionalText(500) }).partial().strict().refine((value) => Object.keys(value).length > 0),
  topics: z.object({ title: z.string().trim().min(1).max(160) }).strict(),
  objectives: z.object({ text: z.string().trim().min(1).max(300) }).strict(),
}
const fieldMessages: Record<string, string> = {
  title: 'Give it a name of up to 120 characters.',
  text: 'Write up to 300 characters.',
  description: 'Keep the line to 300 characters.',
  why_this_order: 'Keep the ordering note to 500 characters.',
  position: 'Choose a place in the list.',
}

/** The plan to change, or the response to send: no plan, or an archived course. */
async function planToEdit(c: any, course: CourseRow): Promise<{ plan: PlanRow } | { response: Response }> {
  if (course.status === 'archived') return { response: archivedBlocked(c) as Response }
  const plan = await loadPlanFor(accountOf(c).id, course)
  return plan ? { plan } : { response: noPlan(c) as Response }
}

type Row = Record<string, any>
type Item = { row: Row; parentId: string }

async function loadItem(accountId: string, plan: PlanRow, kind: ItemKind, itemId: string): Promise<Item | null> {
  if (!UUID_PATTERN.test(itemId)) return null
  if (kind === 'module') {
    const row = rethrow(await db.from('plan_modules').select(KINDS.modules.columns).eq('school_id', accountId).eq('plan_id', plan.id).eq('id', itemId).maybeSingle()) as Row | null
    return row ? { row, parentId: plan.id } : null
  }
  if (kind === 'topic') {
    const row = rethrow(await db.from('plan_topics').select(KINDS.topics.columns).eq('school_id', accountId).eq('course_id', plan.course_id).eq('id', itemId).maybeSingle()) as Row | null
    return row ? { row, parentId: row.module_id } : null
  }
  const row = rethrow(await db.from('plan_objectives').select(KINDS.objectives.columns).eq('school_id', accountId).eq('id', itemId).maybeSingle()) as Row | null
  if (!row) return null
  const topic = rethrow(await db.from('plan_topics').select('id').eq('school_id', accountId).eq('course_id', plan.course_id).eq('id', row.topic_id).maybeSingle())
  return topic ? { row, parentId: row.topic_id } : null
}

/** A module of this plan, or a topic of this course, that new children go under. */
async function parentExists(accountId: string, plan: PlanRow, kind: ItemKind, parentId: string) {
  if (!UUID_PATTERN.test(parentId)) return false
  if (kind === 'module') return parentId === plan.id
  if (kind === 'topic') return Boolean(rethrow(await db.from('plan_modules').select('id').eq('school_id', accountId).eq('plan_id', plan.id).eq('id', parentId).maybeSingle()))
  return Boolean(rethrow(await db.from('plan_topics').select('id').eq('school_id', accountId).eq('course_id', plan.course_id).eq('id', parentId).maybeSingle()))
}

const limitReached = (c: any, config: KindConfig) =>
  c.json({ error: `A ${config.kind === 'module' ? 'plan' : config.kind === 'topic' ? 'module' : 'topic'} holds up to ${config.limit} ${config.label}s.`, code: 'PLAN_LIMIT', details: { limit: config.limit } }, 409)

function removalMessage(label: string, deps: { students: number; lessons: number; quiz_questions: number }) {
  const parts: string[] = []
  if (deps.students > 0) parts.push(`has statuses for ${deps.students} ${deps.students === 1 ? 'student' : 'students'}`)
  const links: string[] = []
  if (deps.lessons > 0) links.push(`${deps.lessons} ${deps.lessons === 1 ? 'lesson' : 'lessons'}`)
  if (deps.quiz_questions > 0) links.push(`${deps.quiz_questions} quiz ${deps.quiz_questions === 1 ? 'question' : 'questions'}`)
  if (links.length) parts.push(`is linked to ${links.join(' and ')}`)
  return `This ${label} ${parts.join(' and ')}. Removing it removes those links.`
}

for (const [segment, config] of Object.entries(KINDS) as Array<[keyof typeof KINDS, KindConfig]>) {
  // Create: POST /:id/plan/modules, /:id/plan/modules/:parentId/topics, /:id/plan/topics/:parentId/objectives
  const parentSegment = config.kind === 'module' ? null : config.kind === 'topic' ? 'modules' : 'topics'
  const createPath = parentSegment ? `/:id/plan/${parentSegment}/:parentId/${segment}` : `/:id/plan/${segment}`

  coursePlansRouter.post(createPath, staff, async (c) => {
    const parsed = createBodies[segment].safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return firstIssue(c, parsed.error, fieldMessages)
    try {
      const found = await reach(c)
      if ('response' in found) return found.response
      const ready = await planToEdit(c, found.course)
      if ('response' in ready) return ready.response
      const account = accountOf(c)
      const parentId = parentSegment ? (c.req.param('parentId') as string) : ready.plan.id
      if (!(await parentExists(account.id, ready.plan, config.kind, parentId))) return notFound(c, parentSegment === 'modules' ? 'Module' : parentSegment === 'topics' ? 'Topic' : 'Plan')
      const body = parsed.data as Record<string, any>
      const node = config.kind === 'module'
        ? { title: body.title, description: body.description ?? null, topics: [] }
        : config.kind === 'topic' ? { title: body.title, objectives: [] } : body.text
      const { data, error } = await db.rpc('plan_insert_nodes', {
        p_school_id: account.id,
        p_kind: config.kind,
        p_parent_id: parentId,
        p_position: body.position ?? null,
        p_nodes: [node],
      })
      if (error) {
        if (dbCode(error) === 'LIMIT_REACHED') return limitReached(c, config)
        if (dbCode(error) === 'PARENT_NOT_FOUND') return notFound(c, 'Parent')
        throw error
      }
      const created = rethrow(await db.from(config.table).select(config.columns).eq('school_id', account.id).eq('id', (data as string[])[0]).maybeSingle()) as Row | null
      return c.json({ data: { kind: config.kind, ...created } }, 201)
    } catch (error) {
      return failed(c, error, `add this ${config.label}`)
    }
  })

  // Edit in place.
  coursePlansRouter.patch(`/:id/plan/${segment}/:itemId`, staff, async (c) => {
    const parsed = patchBodies[segment].safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return firstIssue(c, parsed.error, fieldMessages)
    try {
      const found = await reach(c)
      if ('response' in found) return found.response
      const ready = await planToEdit(c, found.course)
      if ('response' in ready) return ready.response
      const account = accountOf(c)
      const item = await loadItem(account.id, ready.plan, config.kind, c.req.param('itemId') as string)
      if (!item) return notFound(c, config.label[0].toUpperCase() + config.label.slice(1))
      rethrow(await db.from(config.table).update({
        ...(parsed.data as Record<string, unknown>),
        ...(config.kind === 'module' ? { is_edited: true } : {}),
        updated_at: new Date().toISOString(),
      })
        .eq('school_id', account.id).eq('id', item.row.id))
      const fresh = rethrow(await db.from(config.table).select(config.columns).eq('school_id', account.id).eq('id', item.row.id).maybeSingle()) as Row | null
      return c.json({ data: { kind: config.kind, ...fresh } })
    } catch (error) {
      return failed(c, error, `save this ${config.label}`)
    }
  })

  // Reorder: drag, or Move up / Move down, or arrow keys. Either a place or a direction.
  const moveSchema = z.union([
    z.object({ position }).strict(),
    z.object({ direction: z.enum(['up', 'down']) }).strict(),
  ])
  coursePlansRouter.post(`/:id/plan/${segment}/:itemId/move`, staff, async (c) => {
    const parsed = moveSchema.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return invalid(c, 'position', 'Choose a place in the list, or up or down.')
    try {
      const found = await reach(c)
      if ('response' in found) return found.response
      const ready = await planToEdit(c, found.course)
      if ('response' in ready) return ready.response
      const account = accountOf(c)
      const item = await loadItem(account.id, ready.plan, config.kind, c.req.param('itemId') as string)
      if (!item) return notFound(c, config.label[0].toUpperCase() + config.label.slice(1))
      const body = parsed.data as { position?: number; direction?: 'up' | 'down' }
      const target = body.position ?? (body.direction === 'up' ? item.row.position - 1 : item.row.position + 1)
      const { data, error } = await db.rpc('plan_move_item', { p_school_id: account.id, p_kind: config.kind, p_item_id: item.row.id, p_position: target })
      if (error) throw error
      if (data === null || data === undefined) return notFound(c, config.label[0].toUpperCase() + config.label.slice(1))
      return c.json({ data: { kind: config.kind, id: item.row.id, position: Number(data) } })
    } catch (error) {
      return failed(c, error, `move this ${config.label}`)
    }
  })

  // What removing it would take with it (statuses; lessons and quiz questions are 0 until 4b and step 7).
  if (config.kind !== 'objective') {
    coursePlansRouter.get(`/:id/plan/${segment}/:itemId/dependencies`, staff, async (c) => {
      try {
        const found = await reach(c)
        if ('response' in found) return found.response
        const account = accountOf(c)
        const plan = await loadPlanFor(account.id, found.course)
        if (!plan) return noPlan(c)
        const item = await loadItem(account.id, plan, config.kind, c.req.param('itemId') as string)
        if (!item) return notFound(c, config.label[0].toUpperCase() + config.label.slice(1))
        const tree = await loadPlanTree(account.id, plan)
        const deps = await planItemDependencies(account.id, found.course.id, tree, config.kind, item.row.id)
        return c.json({ data: { ...deps, message: deps.in_use ? removalMessage(config.label, deps) : null } })
      } catch (error) {
        return failed(c, error, `check this ${config.label}`)
      }
    })
  }

  // Remove. Used items need ?confirm=true; unused ones go at once and come back with an undo.
  coursePlansRouter.delete(`/:id/plan/${segment}/:itemId`, staff, async (c) => {
    try {
      const found = await reach(c)
      if ('response' in found) return found.response
      const ready = await planToEdit(c, found.course)
      if ('response' in ready) return ready.response
      const account = accountOf(c)
      const item = await loadItem(account.id, ready.plan, config.kind, c.req.param('itemId') as string)
      if (!item) return notFound(c, config.label[0].toUpperCase() + config.label.slice(1))
      const confirmed = new URL(c.req.url).searchParams.get('confirm') === 'true'
      const tree = await loadPlanTree(account.id, ready.plan)
      const deps = await planItemDependencies(account.id, found.course.id, tree, config.kind, item.row.id)
      if (deps.in_use && !confirmed) {
        return c.json({ error: removalMessage(config.label, deps), code: 'PLAN_ITEM_IN_USE', details: deps }, 409)
      }
      const snapshot = snapshotOf(tree, config.kind, item.row.id)
      const { data, error } = await db.rpc('plan_remove_item', { p_school_id: account.id, p_kind: config.kind, p_item_id: item.row.id, p_force: confirmed })
      if (error) throw error
      if (data?.result === 'not_found') return notFound(c, config.label[0].toUpperCase() + config.label.slice(1))
      if (data?.result === 'in_use') {
        // A status was set between the check and the removal.
        return c.json({ error: removalMessage(config.label, { students: Number(data.students) || 0, lessons: 0, quiz_questions: 0 }), code: 'PLAN_ITEM_IN_USE', details: { ...deps, students: Number(data.students) || 0, in_use: true } }, 409)
      }
      return c.json({ data: { removed: true, kind: config.kind, id: item.row.id, undo: deps.in_use || !snapshot ? null : { kind: config.kind, ...snapshot } } })
    } catch (error) {
      return failed(c, error, `remove this ${config.label}`)
    }
  })
}

// Undo: puts back what a removal returned in `undo`. New rows, the same content, at the same place.
const nodeSchemas = {
  module: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    description: optionalText(300),
    topics: z.array(z.object({ title: z.string().trim().min(1).max(160), objectives: z.array(z.string().trim().min(1).max(300)).max(PLAN_LIMITS.objectives) }).strict()).max(PLAN_LIMITS.topics),
  }).strict()).length(1),
  topic: z.array(z.object({ title: z.string().trim().min(1).max(160), objectives: z.array(z.string().trim().min(1).max(300)).max(PLAN_LIMITS.objectives) }).strict()).length(1),
  objective: z.array(z.string().trim().min(1).max(300)).length(1),
}
const restoreSchema = z.object({
  kind: z.enum(['module', 'topic', 'objective']),
  parent_id: uuid,
  position,
  nodes: z.unknown(),
}).strict()

coursePlansRouter.post('/:id/plan/restore', staff, async (c) => {
  const parsed = restoreSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'kind', 'There is nothing to put back.')
  const nodes = nodeSchemas[parsed.data.kind].safeParse(parsed.data.nodes)
  if (!nodes.success) return invalid(c, 'nodes', 'There is nothing to put back.')
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const ready = await planToEdit(c, found.course)
    if ('response' in ready) return ready.response
    const account = accountOf(c)
    if (!(await parentExists(account.id, ready.plan, parsed.data.kind, parsed.data.parent_id))) return notFound(c, 'Parent')
    const { data, error } = await db.rpc('plan_insert_nodes', {
      p_school_id: account.id,
      p_kind: parsed.data.kind,
      p_parent_id: parsed.data.parent_id,
      p_position: parsed.data.position,
      p_nodes: nodes.data,
    })
    if (error) {
      if (dbCode(error) === 'LIMIT_REACHED') return c.json({ error: 'There is no room to put it back.', code: 'PLAN_LIMIT' }, 409)
      throw error
    }
    return c.json({ data: { kind: parsed.data.kind, ids: data } }, 201)
  } catch (error) {
    return failed(c, error, 'put this back')
  }
})

// ---------------------------------------------------------------------------
// Statuses by hand, the Next strip and the history
// ---------------------------------------------------------------------------

const statusBodySchema = z.object({
  student_id: studentRef,
  status: z.enum(TOPIC_STATUSES),
  why: optionalText(200),
}).strict()

type TopicRef = { id: string; title: string }

/** A course whose statuses can be changed: not the sample, not archived, with an Active plan. */
async function statusContext(c: any, course: CourseRow): Promise<{ plan: PlanRow } | { response: Response }> {
  if (course.is_sample) return { response: sampleBlocked(c) as Response }
  if (course.status === 'archived') return { response: archivedBlocked(c) as Response }
  const plan = await loadPlan(accountOf(c).id, course.id)
  if (!plan) return { response: noPlan(c) as Response }
  if (plan.status !== 'active') return { response: c.json({ error: 'Use this plan before you set statuses.', code: 'PLAN_NOT_ACTIVE' }, 409) as Response }
  return { plan }
}

async function loadTopic(accountId: string, courseId: string, topicId: string): Promise<TopicRef | null> {
  if (!UUID_PATTERN.test(topicId)) return null
  return rethrow(await db.from('plan_topics').select('id, title').eq('school_id', accountId).eq('course_id', courseId).eq('id', topicId).maybeSingle()) as TopicRef | null
}

/** The students a change applies to: one student of the course, or all of them. */
async function targetStudents(c: any, course: CourseRow, ref: string): Promise<{ ids: string[] } | { response: Response }> {
  const enrolled = (await planStudents(accountOf(c).id, course)).map((student) => student.id)
  if (ref === 'everyone') {
    return enrolled.length ? { ids: enrolled } : { response: invalid(c, 'student_id', 'This course has no students yet.') as Response }
  }
  return enrolled.includes(ref) ? { ids: [ref] } : { response: invalid(c, 'student_id', 'That student is not on this course.') as Response }
}

function statusError(c: any, error: unknown) {
  const code = dbCode(error)
  if (code === 'NEXT_FULL') return c.json({ error: `Next holds up to ${NEXT_LIMIT} topics. Take one off first.`, code: 'NEXT_FULL', details: { limit: NEXT_LIMIT } }, 409)
  if (code === 'TOPIC_NOT_FOUND') return notFound(c, 'Topic')
  if (code === 'STUDENT_NOT_ON_COURSE') return invalid(c, 'student_id', 'That student is not on this course.')
  if (code === 'NOT_NEXT') return c.json({ error: 'That topic is not in Next.', code: 'NOT_NEXT' }, 409)
  return null
}

async function topicStatuses(accountId: string, courseId: string, topicId: string) {
  const rows = (rethrow(await db.from('topic_statuses').select('student_id, status, source, changed_at, why')
    .eq('school_id', accountId).eq('course_id', courseId).eq('topic_id', topicId)) as Array<{ student_id: string; status: string; source: string; changed_at: string; why: string | null }> | null) || []
  return rows.map((row) => ({ student_id: row.student_id, status: row.status, last_change: lastChange(row) }))
}

/** Sets one status for one student or everyone, by hand, and answers with the topic's statuses. */
async function setByHand(c: any, course: CourseRow, topicId: string, studentRef: string, status: string, why: string | null, onlyIf?: 'next') {
  const account = accountOf(c)
  const ready = await statusContext(c, course)
  if ('response' in ready) return ready.response
  const topic = await loadTopic(account.id, course.id, topicId)
  if (!topic) return notFound(c, 'Topic')
  const target = await targetStudents(c, course, studentRef)
  if ('response' in target) return target.response
  let ids = target.ids
  if (onlyIf === 'next') {
    const current = (rethrow(await db.from('topic_statuses').select('student_id').eq('school_id', account.id).eq('course_id', course.id).eq('topic_id', topic.id).eq('status', 'next')) as Array<{ student_id: string }> | null) || []
    ids = ids.filter((id) => current.some((row) => row.student_id === id))
    if (!ids.length) return c.json({ error: 'That topic is not in Next.', code: 'NOT_NEXT' }, 409)
  }
  const { data, error } = await db.rpc('apply_topic_status_changes', {
    p_school_id: account.id,
    p_course_id: course.id,
    p_actor: (c.get('user') as TenantUser).id,
    p_changes: ids.map((id) => ({ topic_id: topic.id, student_id: id, status, source: 'by_hand', source_id: null, why })),
  })
  if (error) {
    const mapped = statusError(c, error)
    if (mapped) return mapped
    throw error
  }
  return c.json({ data: { topic_id: topic.id, changed: Number(data?.changed) || 0, statuses: await topicStatuses(account.id, course.id, topic.id) } })
}

coursePlansRouter.put('/:id/topics/:topicId/status', staff, async (c) => {
  const parsed = statusBodySchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return firstIssue(c, parsed.error, { why: 'Keep the reason to 200 characters.', status: 'Choose a status.', student_id: 'Choose a student, or Everyone.' })
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    return await setByHand(c, found.course, c.req.param('topicId') as string, parsed.data.student_id, parsed.data.status, parsed.data.why)
  } catch (error) {
    return failed(c, error, 'save this status')
  }
})

const nextAddSchema = z.object({ student_id: studentRef, topic_id: uuid }).strict()

coursePlansRouter.post('/:id/next', staff, async (c) => {
  const parsed = nextAddSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return firstIssue(c, parsed.error, { topic_id: 'Choose a topic.', student_id: 'Choose a student, or Everyone.' })
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    return await setByHand(c, found.course, parsed.data.topic_id, parsed.data.student_id, 'next', null)
  } catch (error) {
    return failed(c, error, 'add this topic to Next')
  }
})

// Remove from the Next strip: the topic goes back to no status.
coursePlansRouter.delete('/:id/next/:topicId', staff, async (c) => {
  const student = studentRef.safeParse(new URL(c.req.url).searchParams.get('student_id') ?? undefined)
  if (!student.success) return invalid(c, 'student_id', 'Choose a student, or Everyone.')
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    return await setByHand(c, found.course, c.req.param('topicId') as string, student.data, 'none', null, 'next')
  } catch (error) {
    return failed(c, error, 'take this topic off Next')
  }
})

const nextOrderSchema = z.object({ student_id: studentRef, topic_ids: z.array(uuid).min(1).max(NEXT_LIMIT) }).strict()

coursePlansRouter.put('/:id/next/order', staff, async (c) => {
  const parsed = nextOrderSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return firstIssue(c, parsed.error, { topic_ids: `Choose up to ${NEXT_LIMIT} topics.`, student_id: 'Choose a student, or Everyone.' })
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const ready = await statusContext(c, found.course)
    if ('response' in ready) return ready.response
    const target = await targetStudents(c, found.course, parsed.data.student_id)
    if ('response' in target) return target.response
    const { error } = await db.rpc('set_next_order', {
      p_school_id: accountOf(c).id,
      p_course_id: found.course.id,
      p_student_ids: target.ids,
      p_topic_ids: [...new Set(parsed.data.topic_ids)],
    })
    if (error) {
      const mapped = statusError(c, error)
      if (mapped) return mapped
      throw error
    }
    return c.json({ data: { ordered: true } })
  } catch (error) {
    return failed(c, error, 'reorder Next')
  }
})

// History: every change to a topic's status, newest first.
coursePlansRouter.get('/:id/topics/:topicId/history', staff, async (c) => {
  const student = studentRef.optional().safeParse(new URL(c.req.url).searchParams.get('student_id') ?? undefined)
  if (!student.success) return invalid(c, 'student_id', 'Choose a student, or Everyone.')
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const { course } = found
    const account = accountOf(c)
    if (course.is_sample) return c.json({ data: [] })
    const topic = await loadTopic(account.id, course.id, c.req.param('topicId') as string)
    if (!topic) return notFound(c, 'Topic')
    let query = db.from('topic_status_events')
      .select('id, student_id, event_type, old_status, new_status, source, source_id, changed_by, changed_at, why')
      .eq('school_id', account.id).eq('course_id', course.id).eq('topic_id', topic.id)
    if (student.data && student.data !== 'everyone') query = query.eq('student_id', student.data)
    const events = (rethrow(await query.order('changed_at', { ascending: false }).order('id', { ascending: false }).limit(100)) as Array<Record<string, any>> | null) || []
    const people = await loadTutorCards(account.id, [...new Set(events.map((event) => event.changed_by).filter(Boolean))])
    const label = (card: PersonCard | undefined) => (card ? { id: card.id, first_name: card.first_name, last_name: card.last_name } : null)
    return c.json({
      data: events.map((event) => ({
        id: event.id,
        student_id: event.student_id,
        event_type: event.event_type,
        old_status: event.old_status,
        new_status: event.new_status,
        ...lastChange(event as any),
        changed_by: event.changed_by ? label(people.get(event.changed_by)) : null,
      })),
    })
  } catch (error) {
    return failed(c, error, 'load the history')
  }
})

// ---------------------------------------------------------------------------
// Review changes (CRS-08)
// ---------------------------------------------------------------------------

coursePlansRouter.get('/:id/proposals', staff, async (c) => {
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const { course } = found
    const account = accountOf(c)
    const plan = await loadPlanFor(account.id, course)
    if (!plan) return c.json({ data: [], pending_count: 0 })
    const tree = await loadPlanTree(account.id, plan)
    const statuses = await statusRowsFor(account.id, course, tree)
    const rows = await proposalRowsFor(account.id, course, tree)
    const students = await planStudents(account.id, course)
    const people = new Map<string, PersonCard>(students.map((student) => [student.id, { id: student.id, first_name: student.first_name, last_name: student.last_name, has_email: true }]))
    const described = describeProposals(rows, tree, statuses, people).map((row) => (course.is_sample ? { ...row, is_demo: true as const } : row))
    return c.json({ data: described, pending_count: described.filter((row) => !row.superseded).length })
  } catch (error) {
    return failed(c, error, 'load the changes to review')
  }
})

const idsSchema = z.object({ ids: z.array(uuid).min(1).max(200) }).strict()

coursePlansRouter.post('/:id/proposals/accept', staff, async (c) => {
  const parsed = idsSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'ids', 'Tick the changes you want.')
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const ready = await statusContext(c, found.course)
    if ('response' in ready) return ready.response
    try {
      const result = await acceptProposals(accountOf(c).id, found.course.id, (c.get('user') as TenantUser).id, parsed.data.ids)
      return c.json({ data: result, message: 'Course plan updated' })
    } catch (error) {
      const mapped = statusError(c, error)
      if (mapped) return mapped
      throw error
    }
  } catch (error) {
    return failed(c, error, 'update the course plan')
  }
})

// "Not now" only closes the sheet and has no call. This closes rows for good (a row the tutor does not want).
coursePlansRouter.post('/:id/proposals/dismiss', staff, async (c) => {
  const parsed = idsSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return invalid(c, 'ids', 'Choose the changes to dismiss.')
  try {
    const found = await reach(c)
    if ('response' in found) return found.response
    const ready = await statusContext(c, found.course)
    if ('response' in ready) return ready.response
    const dismissed = await dismissProposals(accountOf(c).id, found.course.id, (c.get('user') as TenantUser).id, parsed.data.ids)
    return c.json({ data: { dismissed } })
  } catch (error) {
    return failed(c, error, 'dismiss these changes')
  }
})
