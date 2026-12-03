import type { SupabaseClient } from '@supabase/supabase-js'
import {
  type CoursePlanInput,
  type CoursePlanModuleDraft,
  type KaviDraftStatus,
  type ModuleReplacementConfirm,
  type RegenerateUntouchedModulesDraft,
  type RegenerateUntouchedModulesInput,
  checkCoursePlanPromptEnough,
  checkUntouchedModulesEnough,
  validateExplicitModuleDecisions,
} from '../contracts'
import {
  type ContextBuildResult,
  type KaviActor,
  KaviAccessError,
  KaviConflictError,
  type KaviContextBuilder,
} from '../service'

export interface CoursePlanCourseRecord {
  readonly id: string
  readonly schoolId: string
  readonly name: string
  readonly subject: string | null
  readonly description: string | null
  readonly level: string | null
  readonly status: 'active' | 'archived'
}

export interface StoredPlanTopic {
  readonly id: string
  readonly title: string
  readonly objectives: readonly string[]
  readonly hasAnyStudentStatus: boolean
  readonly hasLinkedLesson: boolean
}

export interface StoredPlanModule {
  readonly id: string
  readonly title: string
  readonly description: string | null
  readonly whyThisOrder: string | null
  readonly position: number
  readonly isEdited: boolean
  readonly topics: readonly StoredPlanTopic[]
}

export interface AccountTeachingContext {
  readonly teachingMode: 'solo' | 'team'
  readonly audience: 'children_teens' | 'adults' | 'both'
  readonly classFormat: 'one_to_one' | 'small_groups' | 'both'
  readonly subjects: readonly string[]
}

export interface CoursePlanDataSource {
  getCourse(schoolId: string, courseId: string): Promise<CoursePlanCourseRecord | null>
  isTutorAssignedToCourse(schoolId: string, courseId: string, tutorId: string): Promise<boolean>
  getAccountTeachingContext(schoolId: string): Promise<AccountTeachingContext | null>
  getCoursePlanModules(schoolId: string, courseId: string): Promise<readonly StoredPlanModule[]>
}

/**
 * Pure untouched-module filter (`04 CRS-04`, F-60):
 * A module is eligible for Kavi regeneration ONLY when:
 * 1. `isEdited === false` (not edited by hand),
 * 2. NO topic in the module has a status for any student, and
 * 3. NO lesson is linked to any topic in the module.
 */
export function isModuleUntouched(mod: StoredPlanModule): boolean {
  if (mod.isEdited) return false
  for (const topic of mod.topics) {
    if (topic.hasAnyStudentStatus || topic.hasLinkedLesson) {
      return false
    }
  }
  return true
}

export function partitionPlanModulesForRegeneration(modules: readonly StoredPlanModule[]): {
  readonly untouched: StoredPlanModule[]
  readonly keptInUse: StoredPlanModule[]
} {
  const ordered = [...modules].sort((a, b) => a.position - b.position)
  const untouched: StoredPlanModule[] = []
  const keptInUse: StoredPlanModule[] = []
  for (const mod of ordered) {
    if (isModuleUntouched(mod)) {
      untouched.push(mod)
    } else {
      keptInUse.push(mod)
    }
  }
  return { untouched, keptInUse }
}

async function authorizeCourseForPlanEditing(
  dataSource: CoursePlanDataSource,
  actor: KaviActor,
  courseId: string,
): Promise<CoursePlanCourseRecord> {
  const course = await dataSource.getCourse(actor.schoolId, courseId)
  if (!course || course.schoolId !== actor.schoolId) {
    throw new KaviAccessError(404, 'NOT_FOUND', 'Course not found.')
  }
  if (course.status === 'archived') {
    throw new KaviConflictError(
      'COURSE_ARCHIVED',
      'Archived courses are read-only and cannot have their plan redrafted.',
    )
  }
  if (actor.role === 'tutor') {
    const assigned = await dataSource.isTutorAssignedToCourse(
      actor.schoolId,
      courseId,
      actor.personId,
    )
    if (!assigned) {
      throw new KaviAccessError(
        403,
        'FORBIDDEN',
        'You can only draft or edit course plans for courses you teach.',
      )
    }
  }
  return course
}

export function createCoursePlanContextBuilder(
  dataSource: CoursePlanDataSource,
): KaviContextBuilder<'course_plan'> {
  return async ({ actor, input }): Promise<ContextBuildResult> => {
    const typedInput: CoursePlanInput = input
    const course = await authorizeCourseForPlanEditing(dataSource, actor, typedInput.course_id)

    const promptCheck = checkCoursePlanPromptEnough(typedInput.prompt)
    if (!promptCheck.ok) {
      return {
        kind: 'not_enough',
        relatedType: 'course',
        relatedId: course.id,
        reason_code: promptCheck.reason_code,
      }
    }

    const teaching = await dataSource.getAccountTeachingContext(actor.schoolId)
    const effectiveLevel = typedInput.level ?? course.level ?? null
    const effectiveSubject = course.subject?.trim() || course.name

    return {
      kind: 'ready',
      relatedType: 'course',
      relatedId: course.id,
      promptContext: {
        course_id: course.id,
        course_name: course.name,
        course_subject: effectiveSubject,
        course_description: course.description,
        level: effectiveLevel,
        tutor_prompt: typedInput.prompt.trim(),
        teaching_context: teaching
          ? {
              audience: teaching.audience,
              class_format: teaching.classFormat,
              account_subjects: teaching.subjects,
            }
          : null,
      },
      fixtureHints: {
        courseId: course.id,
      },
    }
  }
}

export function createRegenerateUntouchedModulesContextBuilder(
  dataSource: CoursePlanDataSource,
): KaviContextBuilder<'regenerate_untouched_modules'> {
  return async ({ actor, input }): Promise<ContextBuildResult> => {
    const typedInput: RegenerateUntouchedModulesInput = input
    const course = await authorizeCourseForPlanEditing(dataSource, actor, typedInput.course_id)

    const allModules = await dataSource.getCoursePlanModules(actor.schoolId, course.id)
    const { untouched, keptInUse } = partitionPlanModulesForRegeneration(allModules)

    const enoughCheck = checkUntouchedModulesEnough(untouched.length)
    if (!enoughCheck.ok) {
      return {
        kind: 'not_enough',
        relatedType: 'course',
        relatedId: course.id,
        reason_code: enoughCheck.reason_code,
      }
    }

    const untouchedIds = untouched.map((m) => m.id)
    const effectiveSubject = course.subject?.trim() || course.name

    return {
      kind: 'ready',
      relatedType: 'course',
      relatedId: course.id,
      promptContext: {
        course_id: course.id,
        course_name: course.name,
        course_subject: effectiveSubject,
        level: course.level,
        kept_module_count: keptInUse.length,
        kept_in_use_modules: keptInUse.map((m) => ({
          title: m.title,
          topics: m.topics.map((t) => t.title),
        })),
        untouched_module_ids: untouchedIds,
        untouched_modules: untouched.map((m) => ({
          id: m.id,
          title: m.title,
          description: m.description,
          topics: m.topics.map((t) => ({
            title: t.title,
            objectives: t.objectives,
          })),
        })),
        guidance: typedInput.guidance ?? null,
      },
      fixtureHints: {
        courseId: course.id,
        keptModuleCount: keptInUse.length,
        untouchedModuleIds: untouchedIds,
      },
    }
  }
}

export interface AppliedModuleReplacementResult {
  readonly modules: ReadonlyArray<
    | { readonly kind: 'kept_existing'; readonly module: StoredPlanModule }
    | {
        readonly kind: 'replaced_by_kavi'
        readonly sourceModuleId: string
        readonly replacement: CoursePlanModuleDraft
      }
  >
  readonly replacedCount: number
  readonly keptProposalCount: number
  readonly draftStatus: Extract<KaviDraftStatus, 'used' | 'partly_used' | 'discarded'>
}

/**
 * Confirm-time safety merger for `04 CRS-04` ("Regenerate untouched modules", DM-25, F-60):
 * 1. Rejects confirm payloads missing an explicit `'replace' | 'keep'` choice for any proposed module.
 * 2. Re-verifies that no module marked `'replace'` became in-use (gained a student topic status,
 *    linked lesson, or manual edit) since the preview opened!
 */
export function applyConfirmedModuleReplacements(params: {
  currentModules: readonly StoredPlanModule[]
  draft: RegenerateUntouchedModulesDraft
  confirm: ModuleReplacementConfirm
}): AppliedModuleReplacementResult {
  const proposedIds = params.draft.modules.map((m) => m.source_module_id)
  if (!validateExplicitModuleDecisions(proposedIds, params.confirm)) {
    throw new KaviConflictError(
      'INVALID_MODULE_DECISIONS',
      'Choose Replace or Keep explicitly for every redrafted module.',
    )
  }

  const decisionByModuleId = new Map(
    params.confirm.decisions.map((d) => [d.source_module_id, d.decision]),
  )
  const proposalByModuleId = new Map(
    params.draft.modules.map((p) => [p.source_module_id, p.replacement]),
  )

  const ordered = [...params.currentModules].sort((a, b) => a.position - b.position)
  const currentById = new Map(ordered.map((m) => [m.id, m]))

  for (const [modId, decision] of decisionByModuleId.entries()) {
    if (decision !== 'replace') continue
    const liveMod = currentById.get(modId)
    if (!liveMod) {
      throw new KaviConflictError(
        'MODULE_NO_LONGER_EXISTS',
        'One of the modules selected for replacement was removed.',
      )
    }
    if (!isModuleUntouched(liveMod)) {
      throw new KaviConflictError(
        'MODULE_NOW_IN_USE',
        `Module "${liveMod.title}" is now in use or edited and cannot be overwritten.`,
      )
    }
  }

  let replacedCount = 0
  let keptProposalCount = 0

  const merged = ordered.map((mod) => {
    const decision = decisionByModuleId.get(mod.id)
    if (decision === 'replace') {
      replacedCount += 1
      return {
        kind: 'replaced_by_kavi' as const,
        sourceModuleId: mod.id,
        replacement: proposalByModuleId.get(mod.id)!,
      }
    }
    if (decision === 'keep') {
      keptProposalCount += 1
    }
    return {
      kind: 'kept_existing' as const,
      module: mod,
    }
  })

  const draftStatus: Extract<KaviDraftStatus, 'used' | 'partly_used' | 'discarded'> =
    replacedCount === 0
      ? 'discarded'
      : keptProposalCount === 0
        ? 'used'
        : 'partly_used'

  return {
    modules: merged,
    replacedCount,
    keptProposalCount,
    draftStatus,
  }
}

/**
 * Deterministic in-memory `CoursePlanDataSource` for unit & route integration tests.
 */
export class InMemoryCoursePlanDataSource implements CoursePlanDataSource {
  private readonly courses = new Map<string, CoursePlanCourseRecord>()
  private readonly tutorAssignments = new Set<string>()
  private readonly teachingContexts = new Map<string, AccountTeachingContext>()
  private readonly planModules = new Map<string, StoredPlanModule[]>()

  seedCourse(course: CoursePlanCourseRecord): void {
    this.courses.set(`${course.schoolId}:${course.id}`, course)
  }

  assignTutor(schoolId: string, courseId: string, tutorId: string): void {
    this.tutorAssignments.add(`${schoolId}:${courseId}:${tutorId}`)
  }

  seedTeachingContext(schoolId: string, ctx: AccountTeachingContext): void {
    this.teachingContexts.set(schoolId, ctx)
  }

  seedPlanModules(schoolId: string, courseId: string, modules: readonly StoredPlanModule[]): void {
    this.planModules.set(`${schoolId}:${courseId}`, [...modules])
  }

  async getCourse(schoolId: string, courseId: string): Promise<CoursePlanCourseRecord | null> {
    return this.courses.get(`${schoolId}:${courseId}`) ?? null
  }

  async isTutorAssignedToCourse(
    schoolId: string,
    courseId: string,
    tutorId: string,
  ): Promise<boolean> {
    return this.tutorAssignments.has(`${schoolId}:${courseId}:${tutorId}`)
  }

  async getAccountTeachingContext(schoolId: string): Promise<AccountTeachingContext | null> {
    return this.teachingContexts.get(schoolId) ?? null
  }

  async getCoursePlanModules(
    schoolId: string,
    courseId: string,
  ): Promise<readonly StoredPlanModule[]> {
    return this.planModules.get(`${schoolId}:${courseId}`) ?? []
  }
}

/**
 * Production Supabase-backed `CoursePlanDataSource`.
 * Compatible both with today's `courses` / `tutor_course_assignments` / `account_onboarding_answers`
 * tables on `staging` and with the extended `DM-03` / `DM-04` / `DM-05` columns once migrated.
 */
export class SupabaseCoursePlanDataSource implements CoursePlanDataSource {
  private readonly db: SupabaseClient<any>

  constructor(client: SupabaseClient<any>) {
    this.db = client
  }

  async getCourse(schoolId: string, courseId: string): Promise<CoursePlanCourseRecord | null> {
    const { data, error } = await this.db
      .from('courses')
      .select('*')
      .eq('school_id', schoolId)
      .eq('id', courseId)
      .maybeSingle()

    if (error) {
      throw new Error(`Failed to load course (${error.code ?? 'db_error'})`)
    }
    if (!data) return null

    return {
      id: String(data.id),
      schoolId: String(data.school_id),
      name: String(data.name ?? ''),
      subject: typeof data.subject === 'string' ? data.subject : null,
      description: typeof data.description === 'string' ? data.description : null,
      level: typeof data.level === 'string' ? data.level : null,
      status: data.status === 'archived' ? 'archived' : 'active',
    }
  }

  async isTutorAssignedToCourse(
    schoolId: string,
    courseId: string,
    tutorId: string,
  ): Promise<boolean> {
    const { data, error } = await this.db
      .from('tutor_course_assignments')
      .select('*')
      .eq('school_id', schoolId)
      .eq('course_id', courseId)
      .eq('tutor_id', tutorId)

    if (error) {
      throw new Error(`Failed to verify tutor course assignment (${error.code ?? 'db_error'})`)
    }
    const rows = Array.isArray(data) ? data : []
    // Respect `ended_at IS NULL` once DM-03 adds history column; today rows are deleted on unassign.
    return rows.some((row) => row.ended_at === undefined || row.ended_at === null)
  }

  async getAccountTeachingContext(schoolId: string): Promise<AccountTeachingContext | null> {
    const { data, error } = await this.db
      .from('account_onboarding_answers')
      .select('teaching_mode, audience, class_format, subjects')
      .eq('school_id', schoolId)
      .maybeSingle()

    if (error) {
      throw new Error(`Failed to load account teaching context (${error.code ?? 'db_error'})`)
    }
    if (!data) return null

    return {
      teachingMode: data.teaching_mode === 'team' ? 'team' : 'solo',
      audience:
        data.audience === 'children_teens' || data.audience === 'adults'
          ? data.audience
          : 'both',
      classFormat:
        data.class_format === 'one_to_one' || data.class_format === 'small_groups'
          ? data.class_format
          : 'both',
      subjects: Array.isArray(data.subjects)
        ? data.subjects.filter((s: unknown): s is string => typeof s === 'string')
        : [],
    }
  }

  async getCoursePlanModules(
    schoolId: string,
    courseId: string,
  ): Promise<readonly StoredPlanModule[]> {
    const { data: plan, error: planErr } = await this.db
      .from('course_plans')
      .select('id')
      .eq('school_id', schoolId)
      .eq('course_id', courseId)
      .neq('status', 'archived')
      .maybeSingle()

    if (planErr || !plan) return []

    const [modulesRes, statusesRes, lessonsRes] = await Promise.all([
      this.db
        .from('plan_modules')
        .select('id, title, description, why_this_order, position, is_edited')
        .eq('school_id', schoolId)
        .eq('plan_id', plan.id)
        .order('position', { ascending: true }),
      this.db
        .from('topic_statuses')
        .select('topic_id')
        .eq('school_id', schoolId)
        .eq('course_id', courseId),
      this.db
        .from('live_classes')
        .select('plan_topic_id')
        .eq('school_id', schoolId)
        .eq('course_id', courseId)
        .not('plan_topic_id', 'is', null),
    ])

    const moduleRows: any[] = Array.isArray(modulesRes.data) ? modulesRes.data : []
    if (moduleRows.length === 0) return []

    const moduleIds = moduleRows.map((m) => m.id)
    const { data: topicRowsRaw } = await this.db
      .from('plan_topics')
      .select('id, module_id, title, position')
      .eq('school_id', schoolId)
      .in('module_id', moduleIds)
      .order('position', { ascending: true })

    const topicRows: any[] = Array.isArray(topicRowsRaw) ? topicRowsRaw : []
    const topicIds = topicRows.map((t) => t.id)

    const { data: objRowsRaw } =
      topicIds.length > 0
        ? await this.db
            .from('plan_objectives')
            .select('topic_id, text, position')
            .eq('school_id', schoolId)
            .in('topic_id', topicIds)
            .order('position', { ascending: true })
        : { data: [] }

    const statusTopicSet = new Set<string>(
      (Array.isArray(statusesRes.data) ? statusesRes.data : [])
        .map((r: any) => r?.topic_id)
        .filter((v): v is string => typeof v === 'string'),
    )
    const linkedTopicSet = new Set<string>(
      (Array.isArray(lessonsRes.data) ? lessonsRes.data : [])
        .map((r: any) => r?.plan_topic_id)
        .filter((v): v is string => typeof v === 'string'),
    )

    const objectivesByTopic = new Map<string, string[]>()
    for (const row of Array.isArray(objRowsRaw) ? objRowsRaw : []) {
      if (typeof row?.topic_id !== 'string' || typeof row?.text !== 'string') continue
      const list = objectivesByTopic.get(row.topic_id) ?? []
      list.push(row.text)
      objectivesByTopic.set(row.topic_id, list)
    }

    const topicsByModule = new Map<string, StoredPlanTopic[]>()
    for (const t of topicRows) {
      const list = topicsByModule.get(t.module_id) ?? []
      list.push({
        id: String(t.id),
        title: String(t.title ?? ''),
        objectives: objectivesByTopic.get(t.id) ?? [],
        hasAnyStudentStatus: statusTopicSet.has(t.id),
        hasLinkedLesson: linkedTopicSet.has(t.id),
      })
      topicsByModule.set(t.module_id, list)
    }

    return moduleRows.map((m, idx) => ({
      id: String(m.id),
      title: String(m.title ?? ''),
      description: typeof m.description === 'string' ? m.description : null,
      whyThisOrder: typeof m.why_this_order === 'string' ? m.why_this_order : null,
      position: typeof m.position === 'number' ? m.position : idx,
      isEdited: Boolean(m.is_edited),
      topics: topicsByModule.get(m.id) ?? [],
    }))
  }
}
