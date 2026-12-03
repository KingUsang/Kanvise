import type { SupabaseClient } from '@supabase/supabase-js'
import {
  type QuizQuestionsInput,
  type SkippedTopic,
  type StartingCheckQuestionsInput,
  type SuggestedTopicOrderInput,
  isTopicDetailedEnoughForQuestions,
} from '../contracts'
import {
  type ContextBuildResult,
  type KaviActor,
  KaviAccessError,
  KaviConflictError,
  type KaviContextBuilder,
} from '../service'

export interface AssessmentTopicRecord {
  readonly id: string
  readonly moduleTitle: string
  readonly modulePosition: number
  readonly position: number
  readonly title: string
  readonly objectives: readonly string[]
}

export interface StartingCheckTopicOutcome {
  readonly topicId: string
  readonly topicTitle: string
  readonly modulePosition: number
  readonly topicPosition: number
  readonly result: 'knew' | 'didnt_know' | 'not_sure_yet' | 'skipped'
}

export interface StartingCheckAttemptSnapshot {
  readonly startingCheckId: string
  readonly attemptId: string
  readonly schoolId: string
  readonly courseId: string
  readonly courseSubject: string
  readonly courseLevel: string | null
  readonly status: 'sent' | 'started' | 'finished' | 'cancelled'
  readonly outcomes: readonly StartingCheckTopicOutcome[]
}

export interface AssessmentsDataSource {
  authorizeCourseAccess(actor: KaviActor, courseId: string): Promise<{
    courseId: string
    name: string
    subject: string
    level: string | null
    status: 'active' | 'archived'
  }>
  getCourseTopicsByIds(
    schoolId: string,
    courseId: string,
    topicIds: readonly string[],
  ): Promise<readonly AssessmentTopicRecord[]>
  getStartingCheckAttempt(
    schoolId: string,
    startingCheckId: string,
    attemptId: string,
  ): Promise<StartingCheckAttemptSnapshot | null>
}

function splitDetailedVsSkippedTopics(topics: readonly AssessmentTopicRecord[]): {
  readonly detailed: AssessmentTopicRecord[]
  readonly skipped: SkippedTopic[]
} {
  const detailed: AssessmentTopicRecord[] = []
  const skipped: SkippedTopic[] = []

  for (const topic of topics) {
    if (isTopicDetailedEnoughForQuestions(topic)) {
      detailed.push(topic)
    } else {
      skipped.push({
        topic_id: topic.id,
        topic_title: topic.title,
        reason_code: 'topic_lacks_detail',
      })
    }
  }
  return { detailed, skipped }
}

/**
 * 3. Starting check questions (`04 DIAG-D, DIAG-P`).
 * Privacy invariant: NEVER reads student data, student names, or private notes.
 */
export function createStartingCheckQuestionsContextBuilder(
  dataSource: AssessmentsDataSource,
): KaviContextBuilder<'starting_check_questions'> {
  return async ({ actor, input }): Promise<ContextBuildResult> => {
    const typed: StartingCheckQuestionsInput = input
    const course = await dataSource.authorizeCourseAccess(actor, typed.course_id)
    if (course.status === 'archived') {
      throw new KaviConflictError(
        'COURSE_ARCHIVED',
        'Cannot generate starting check questions for an archived course.',
      )
    }

    const targetIds = typed.regenerate_single
      ? [typed.regenerate_single.topic_id]
      : typed.topic_ids

    const foundTopics = await dataSource.getCourseTopicsByIds(
      actor.schoolId,
      course.courseId,
      targetIds,
    )
    if (foundTopics.length !== targetIds.length) {
      throw new KaviAccessError(
        404,
        'NOT_FOUND',
        'One or more chosen topics do not belong to this course plan.',
      )
    }

    const { detailed, skipped } = splitDetailedVsSkippedTopics(foundTopics)
    if (detailed.length === 0) {
      return {
        kind: 'not_enough',
        relatedType: 'course',
        relatedId: course.courseId,
        reason_code: typed.regenerate_single ? 'topic_lacks_detail' : 'all_topics_lack_detail',
      }
    }

    const allowedIds = detailed.map((t) => t.id)

    return {
      kind: 'ready',
      relatedType: 'course',
      relatedId: course.courseId,
      promptContext: {
        course_subject: course.subject,
        level: course.level,
        allowed_topic_ids: allowedIds,
        pre_skipped_topics: skipped,
        regenerate_single: typed.regenerate_single ?? null,
        topics: detailed.map((t) => ({
          topic_id: t.id,
          module_title: t.moduleTitle,
          title: t.title,
          objectives: t.objectives,
        })),
      },
      fixtureHints: {
        courseId: course.courseId,
        topicIds: allowedIds,
        skippedTopics: skipped,
        singleQuestion: Boolean(typed.regenerate_single),
        questionIndex: typed.regenerate_single?.question_index,
      },
    }
  }
}

/**
 * 4. Suggested topic order (`04 DIAG-R`).
 * Statuses come strictly from fixed rules; Kavi only suggests the order of next topics.
 */
export function createSuggestedTopicOrderContextBuilder(
  dataSource: AssessmentsDataSource,
): KaviContextBuilder<'suggested_topic_order'> {
  return async ({ actor, input }): Promise<ContextBuildResult> => {
    const typed: SuggestedTopicOrderInput = input
    const attempt = await dataSource.getStartingCheckAttempt(
      actor.schoolId,
      typed.starting_check_id,
      typed.attempt_id,
    )
    if (!attempt || attempt.schoolId !== actor.schoolId) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Starting check attempt not found.')
    }

    await dataSource.authorizeCourseAccess(actor, attempt.courseId)

    if (attempt.status !== 'finished') {
      throw new KaviConflictError(
        'ATTEMPT_NOT_FINISHED',
        'Suggested topic order is only available once the student finishes the check.',
      )
    }

    const actionable = attempt.outcomes.filter((o) => o.result !== 'knew')
    if (actionable.length === 0) {
      return {
        kind: 'not_enough',
        relatedType: 'starting_check',
        relatedId: attempt.startingCheckId,
        reason_code: 'no_actionable_topics',
      }
    }

    const allowedTopicIds = actionable.map((o) => o.topicId)

    return {
      kind: 'ready',
      relatedType: 'starting_check',
      relatedId: attempt.startingCheckId,
      promptContext: {
        course_subject: attempt.courseSubject,
        level: attempt.courseLevel,
        allowed_topic_ids: allowedTopicIds,
        check_results_by_topic: attempt.outcomes.map((o) => ({
          topic_id: o.topicId,
          title: o.topicTitle,
          module_position: o.modulePosition,
          topic_position: o.topicPosition,
          result: o.result,
        })),
      },
      fixtureHints: {
        courseId: attempt.courseId,
        topicIds: allowedTopicIds,
      },
    }
  }
}

/**
 * 10. Quiz questions (`11 QZ-01, QZ-02`).
 * Privacy invariant: NEVER reads student names, student answers, or private notes.
 */
export function createQuizQuestionsContextBuilder(
  dataSource: AssessmentsDataSource,
): KaviContextBuilder<'quiz_questions'> {
  return async ({ actor, input }): Promise<ContextBuildResult> => {
    const typed: QuizQuestionsInput = input
    const course = await dataSource.authorizeCourseAccess(actor, typed.course_id)
    if (course.status === 'archived') {
      throw new KaviConflictError(
        'COURSE_ARCHIVED',
        'Cannot generate quiz questions for an archived course.',
      )
    }

    const targetIds = typed.regenerate_single
      ? [typed.regenerate_single.topic_id]
      : typed.topic_ids

    const foundTopics = await dataSource.getCourseTopicsByIds(
      actor.schoolId,
      course.courseId,
      targetIds,
    )
    if (foundTopics.length !== targetIds.length) {
      throw new KaviAccessError(
        404,
        'NOT_FOUND',
        'One or more ticked topics do not belong to this course plan.',
      )
    }

    const { detailed, skipped } = splitDetailedVsSkippedTopics(foundTopics)
    if (detailed.length === 0) {
      return {
        kind: 'not_enough',
        relatedType: 'course',
        relatedId: course.courseId,
        reason_code: typed.regenerate_single ? 'topic_lacks_detail' : 'all_topics_lack_detail',
      }
    }

    const effectiveCount = typed.regenerate_single ? 1 : typed.count
    const allowedIds = detailed.map((t) => t.id)

    return {
      kind: 'ready',
      relatedType: 'course',
      relatedId: course.courseId,
      promptContext: {
        course_subject: course.subject,
        level: course.level,
        count: effectiveCount,
        difficulty: typed.difficulty,
        allowed_topic_ids: allowedIds,
        pre_skipped_topics: skipped,
        avoid_stems: typed.regenerate_single?.avoid_stems ?? [],
        topics: detailed.map((t) => ({
          topic_id: t.id,
          module_title: t.moduleTitle,
          title: t.title,
          objectives: t.objectives,
        })),
      },
      fixtureHints: {
        courseId: course.courseId,
        topicIds: allowedIds,
        skippedTopics: skipped,
        questionCount: effectiveCount,
        singleQuestion: Boolean(typed.regenerate_single),
      },
    }
  }
}

export class InMemoryAssessmentsDataSource implements AssessmentsDataSource {
  private readonly courses = new Map<
    string,
    {
      courseId: string
      schoolId: string
      name: string
      subject: string
      level: string | null
      status: 'active' | 'archived'
      assignedTutorIds: Set<string>
    }
  >()
  private readonly topics = new Map<string, AssessmentTopicRecord>()
  private readonly attempts = new Map<string, StartingCheckAttemptSnapshot>()

  seedCourse(params: {
    schoolId: string
    courseId: string
    name: string
    subject?: string
    level?: string | null
    status?: 'active' | 'archived'
    assignedTutorIds?: readonly string[]
  }): void {
    this.courses.set(`${params.schoolId}:${params.courseId}`, {
      courseId: params.courseId,
      schoolId: params.schoolId,
      name: params.name,
      subject: params.subject ?? params.name,
      level: params.level ?? null,
      status: params.status ?? 'active',
      assignedTutorIds: new Set(params.assignedTutorIds ?? []),
    })
  }

  seedCourseTopics(
    schoolId: string,
    courseId: string,
    topics: readonly AssessmentTopicRecord[],
  ): void {
    for (const t of topics) {
      this.topics.set(`${schoolId}:${courseId}:${t.id}`, t)
    }
  }

  seedStartingCheckAttempt(attempt: StartingCheckAttemptSnapshot): void {
    this.attempts.set(
      `${attempt.schoolId}:${attempt.startingCheckId}:${attempt.attemptId}`,
      attempt,
    )
  }

  async authorizeCourseAccess(actor: KaviActor, courseId: string) {
    const course = this.courses.get(`${actor.schoolId}:${courseId}`)
    if (!course) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Course not found.')
    }
    if (actor.role === 'tutor' && !course.assignedTutorIds.has(actor.personId)) {
      throw new KaviAccessError(403, 'FORBIDDEN', 'You can only access courses you teach.')
    }
    return {
      courseId: course.courseId,
      name: course.name,
      subject: course.subject,
      level: course.level,
      status: course.status,
    }
  }

  async getCourseTopicsByIds(
    schoolId: string,
    courseId: string,
    topicIds: readonly string[],
  ): Promise<readonly AssessmentTopicRecord[]> {
    const out: AssessmentTopicRecord[] = []
    for (const id of topicIds) {
      const hit = this.topics.get(`${schoolId}:${courseId}:${id}`)
      if (hit) out.push(hit)
    }
    return out
  }

  async getStartingCheckAttempt(
    schoolId: string,
    startingCheckId: string,
    attemptId: string,
  ): Promise<StartingCheckAttemptSnapshot | null> {
    return this.attempts.get(`${schoolId}:${startingCheckId}:${attemptId}`) ?? null
  }
}

export class SupabaseAssessmentsDataSource implements AssessmentsDataSource {
  private readonly db: SupabaseClient<any>

  constructor(client: SupabaseClient<any>) {
    this.db = client
  }

  async authorizeCourseAccess(actor: KaviActor, courseId: string) {
    const { data: course, error } = await this.db
      .from('courses')
      .select('*')
      .eq('school_id', actor.schoolId)
      .eq('id', courseId)
      .maybeSingle()

    if (error) throw new Error(`Failed to load course (${error.code ?? 'db_error'})`)
    if (!course) throw new KaviAccessError(404, 'NOT_FOUND', 'Course not found.')

    if (actor.role === 'tutor') {
      const { data: rows, error: assignErr } = await this.db
        .from('tutor_course_assignments')
        .select('*')
        .eq('school_id', actor.schoolId)
        .eq('course_id', courseId)
        .eq('tutor_id', actor.personId)
      if (assignErr) throw new Error(`Failed to check tutor assignment (${assignErr.code ?? 'db_error'})`)
      const active = (Array.isArray(rows) ? rows : []).some(
        (r) => r.ended_at === undefined || r.ended_at === null,
      )
      if (!active) {
        throw new KaviAccessError(403, 'FORBIDDEN', 'You can only access courses you teach.')
      }
    }

    const name = String(course.name ?? '')
    return {
      courseId: String(course.id),
      name,
      subject: typeof course.subject === 'string' && course.subject.trim() ? course.subject : name,
      level: typeof course.level === 'string' ? course.level : null,
      status: course.status === 'archived' ? ('archived' as const) : ('active' as const),
    }
  }

  async getCourseTopicsByIds(
    schoolId: string,
    courseId: string,
    topicIds: readonly string[],
  ): Promise<readonly AssessmentTopicRecord[]> {
    if (topicIds.length === 0) return []

    const { data: plan } = await this.db
      .from('course_plans')
      .select('id')
      .eq('school_id', schoolId)
      .eq('course_id', courseId)
      .neq('status', 'archived')
      .maybeSingle()

    if (!plan) return []

    const { data: modulesRaw } = await this.db
      .from('plan_modules')
      .select('id, title, position')
      .eq('school_id', schoolId)
      .eq('plan_id', plan.id)

    const modules: any[] = Array.isArray(modulesRaw) ? modulesRaw : []
    if (modules.length === 0) return []
    const moduleMap = new Map(modules.map((m) => [String(m.id), m]))

    const { data: topicsRaw } = await this.db
      .from('plan_topics')
      .select('id, module_id, title, position')
      .eq('school_id', schoolId)
      .in('module_id', Array.from(moduleMap.keys()))
      .in('id', [...topicIds])

    const topicRows: any[] = Array.isArray(topicsRaw) ? topicsRaw : []
    if (topicRows.length === 0) return []

    const { data: objRaw } = await this.db
      .from('plan_objectives')
      .select('topic_id, text, position')
      .eq('school_id', schoolId)
      .in(
        'topic_id',
        topicRows.map((t) => t.id),
      )
      .order('position', { ascending: true })

    const objsByTopic = new Map<string, string[]>()
    for (const row of Array.isArray(objRaw) ? objRaw : []) {
      if (typeof row?.topic_id !== 'string' || typeof row?.text !== 'string') continue
      const list = objsByTopic.get(row.topic_id) ?? []
      list.push(row.text)
      objsByTopic.set(row.topic_id, list)
    }

    const byId = new Map<string, AssessmentTopicRecord>()
    for (const t of topicRows) {
      const mod = moduleMap.get(String(t.module_id))
      if (!mod) continue
      byId.set(String(t.id), {
        id: String(t.id),
        moduleTitle: String(mod.title ?? ''),
        modulePosition: typeof mod.position === 'number' ? mod.position : 0,
        position: typeof t.position === 'number' ? t.position : 0,
        title: String(t.title ?? ''),
        objectives: objsByTopic.get(String(t.id)) ?? [],
      })
    }

    // Preserve requested order
    return topicIds.map((id) => byId.get(id)).filter((v): v is AssessmentTopicRecord => Boolean(v))
  }

  async getStartingCheckAttempt(
    schoolId: string,
    startingCheckId: string,
    attemptId: string,
  ): Promise<StartingCheckAttemptSnapshot | null> {
    const [{ data: check }, { data: attempt }] = await Promise.all([
      this.db
        .from('starting_checks')
        .select('id, school_id, course_id')
        .eq('school_id', schoolId)
        .eq('id', startingCheckId)
        .maybeSingle(),
      this.db
        .from('starting_check_attempts')
        .select('id, school_id, check_id, started_at, finished_at, revoked_at')
        .eq('school_id', schoolId)
        .eq('check_id', startingCheckId)
        .eq('id', attemptId)
        .maybeSingle(),
    ])

    if (!check || !attempt) return null

    const { data: course } = await this.db
      .from('courses')
      .select('id, name, subject, level')
      .eq('school_id', schoolId)
      .eq('id', check.course_id)
      .maybeSingle()
    if (!course) return null

    const { data: answerRows } = await this.db
      .from('starting_check_results')
      .select('topic_id, result')
      .eq('school_id', schoolId)
      .eq('attempt_id', attemptId)

    const resultRows: any[] = Array.isArray(answerRows) ? answerRows : []
    const topicIds = resultRows
      .map((r) => (typeof r?.topic_id === 'string' ? r.topic_id : null))
      .filter((v): v is string => Boolean(v))

    const topicMetaMap = new Map<
      string,
      { title: string; modulePosition: number; topicPosition: number }
    >()
    if (topicIds.length > 0) {
      const { data: topicRowsRaw } = await this.db
        .from('plan_topics')
        .select('id, module_id, title, position')
        .eq('school_id', schoolId)
        .in('id', topicIds)
      const topicRows: any[] = Array.isArray(topicRowsRaw) ? topicRowsRaw : []
      const moduleIds = Array.from(
        new Set(
          topicRows
            .map((t) => (typeof t?.module_id === 'string' ? t.module_id : null))
            .filter((v): v is string => Boolean(v)),
        ),
      )
      const modulePosMap = new Map<string, number>()
      if (moduleIds.length > 0) {
        const { data: modRowsRaw } = await this.db
          .from('plan_modules')
          .select('id, position')
          .eq('school_id', schoolId)
          .in('id', moduleIds)
        for (const m of Array.isArray(modRowsRaw) ? modRowsRaw : []) {
          modulePosMap.set(String(m.id), typeof m.position === 'number' ? m.position : 0)
        }
      }
      for (const t of topicRows) {
        topicMetaMap.set(String(t.id), {
          title: String(t.title ?? ''),
          modulePosition: modulePosMap.get(String(t.module_id)) ?? 0,
          topicPosition: typeof t.position === 'number' ? t.position : 0,
        })
      }
    }

    const mapResult = (raw: unknown): StartingCheckTopicOutcome['result'] => {
      if (raw === 'knows_it' || raw === 'knew') return 'knew'
      if (raw === 'needs_work' || raw === 'didnt_know') return 'didnt_know'
      if (raw === 'skipped') return 'skipped'
      return 'not_sure_yet'
    }

    const outcomes: StartingCheckTopicOutcome[] = resultRows
      .map((r: any, idx: number) => {
        const topicId = String(r.topic_id)
        const meta = topicMetaMap.get(topicId)
        return {
          topicId,
          topicTitle: meta?.title ?? '',
          modulePosition: meta?.modulePosition ?? 0,
          topicPosition: meta?.topicPosition ?? idx,
          result: mapResult(r.result),
        }
      })
      .sort((a, b) =>
        a.modulePosition !== b.modulePosition
          ? a.modulePosition - b.modulePosition
          : a.topicPosition - b.topicPosition,
      )

    const derivedStatus: StartingCheckAttemptSnapshot['status'] = attempt.revoked_at
      ? 'cancelled'
      : attempt.finished_at
        ? 'finished'
        : attempt.started_at
          ? 'started'
          : 'sent'

    const courseName = String(course.name ?? '')
    return {
      startingCheckId: String(check.id),
      attemptId: String(attempt.id),
      schoolId,
      courseId: String(course.id),
      courseSubject:
        typeof course.subject === 'string' && course.subject.trim() ? course.subject : courseName,
      courseLevel: typeof course.level === 'string' ? course.level : null,
      status: derivedStatus,
      outcomes,
    }
  }
}
