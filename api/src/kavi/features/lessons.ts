import type { SupabaseClient } from '@supabase/supabase-js'
import {
  KAVI_RECORDING_MIN_SECONDS,
  type KaviAccountSettings,
  type LessonPlanInput,
  type SummaryFromNotesInput,
  checkLessonNotesEnough,
  checkLessonPlanContextEnough,
} from '../contracts'
import {
  KaviPrivacyViolationError,
  type LessonNotesAccessGrant,
} from '../privacy-guard'
import {
  type ContextBuildResult,
  type KaviActor,
  KaviAccessError,
  KaviConflictError,
  type KaviContextBuilder,
} from '../service'

export interface LessonPlanContextRecord {
  readonly lessonId: string
  readonly schoolId: string
  readonly courseId: string | null
  readonly tutorId: string | null
  readonly lessonTopic: string
  readonly durationMinutes: number | null
  readonly linkedPlanTopic: {
    readonly id: string
    readonly title: string
    readonly objectives: readonly string[]
  } | null
  readonly surroundingTopics: ReadonlyArray<{
    readonly id: string
    readonly title: string
  }>
  readonly lastCompletedSummary: {
    readonly whatWeCovered: readonly string[]
    readonly whatToWorkOn: string
  } | null
}

export interface LessonSummaryNotesContextRecord {
  readonly lessonId: string
  readonly schoolId: string
  readonly courseId: string | null
  readonly tutorId: string | null
  readonly lessonTopic: string
  /**
   * True when a consented recording >= 300s exists AND its recording summary
   * pipeline has NOT permanently failed (`08 SM-01` recording-priority gate).
   */
  readonly hasUsableRecordingSummaryRoute: boolean
  readonly studentFirstNames: readonly string[]
  readonly courseTopics: ReadonlyArray<{
    readonly id: string
    readonly title: string
    readonly objectives: readonly string[]
  }>
  readonly tickedObjectivesInLesson: readonly string[]
  readonly quickCheckTotals: readonly string[]
  readonly lastWhatToWorkOn: string | null
}

/**
 * Notice the structural privacy wall (`00 §16`, `DM-25`):
 * - `getLessonForPlan` does NOT return `lesson_notes` or `student_notes`.
 * - `readSingleLessonNotesWithGrant` requires the branded `LessonNotesAccessGrant`
 *   in its signature, making it impossible for any other feature to invoke!
 */
export interface LessonsDataSource {
  authorizeLessonAccess(actor: KaviActor, lessonId: string): Promise<void>
  getLessonForPlan(schoolId: string, lessonId: string): Promise<LessonPlanContextRecord | null>
  getLessonForSummary(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonSummaryNotesContextRecord | null>
  readSingleLessonNotesWithGrant(grant: LessonNotesAccessGrant): Promise<string | null>
}

function defaultDurationFromSettings(settings: KaviAccountSettings): number {
  return settings.audience === 'children_teens' ? 45 : 60
}

/**
 * 5. Lesson plan (`05 LP-01`).
 * Privacy invariant: NEVER reads `lesson_notes` or `student_notes`.
 */
export function createLessonPlanContextBuilder(
  dataSource: LessonsDataSource,
): KaviContextBuilder<'lesson_plan'> {
  return async ({ actor, input, settings, lessonNotesGrant }): Promise<ContextBuildResult> => {
    if (lessonNotesGrant !== null) {
      throw new KaviPrivacyViolationError(
        'unexpected_lesson_notes_grant',
        'lesson_plan must never receive a LessonNotesAccessGrant.',
      )
    }

    const typed: LessonPlanInput = input
    await dataSource.authorizeLessonAccess(actor, typed.lesson_id)

    const lesson = await dataSource.getLessonForPlan(actor.schoolId, typed.lesson_id)
    if (!lesson || lesson.schoolId !== actor.schoolId) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Lesson not found.')
    }

    const enough = checkLessonPlanContextEnough({
      lessonTopic: lesson.lessonTopic,
      extraContext: typed.extra_context,
      hasLinkedPlanTopic: lesson.linkedPlanTopic !== null,
      hasPriorCompletedSummary: lesson.lastCompletedSummary !== null,
    })
    if (!enough.ok) {
      return {
        kind: 'not_enough',
        relatedType: 'lesson',
        relatedId: lesson.lessonId,
        reason_code: enough.reason_code,
      }
    }

    const durationMinutes =
      lesson.durationMinutes && lesson.durationMinutes >= 15
        ? lesson.durationMinutes
        : defaultDurationFromSettings(settings)

    return {
      kind: 'ready',
      relatedType: 'lesson',
      relatedId: lesson.lessonId,
      readLessonNotes: false,
      promptContext: {
        lesson_id: lesson.lessonId,
        lesson_topic: lesson.lessonTopic,
        extra_context: typed.extra_context ?? null,
        duration_minutes: durationMinutes,
        linked_plan_topic: lesson.linkedPlanTopic,
        surrounding_plan_topics: lesson.surroundingTopics,
        previous_summary: lesson.lastCompletedSummary
          ? {
              what_we_covered: lesson.lastCompletedSummary.whatWeCovered,
              what_to_work_on: lesson.lastCompletedSummary.whatToWorkOn,
            }
          : null,
      },
      fixtureHints: {
        lessonId: lesson.lessonId,
        courseId: lesson.courseId ?? undefined,
        durationMinutes,
      },
    }
  }
}

/**
 * 7. Summary draft from lesson notes (`08 SM-01, SM-02`).
 *
 * The ONLY Kavi feature permitted to read `lesson_notes` (`00 §16`, `DM-25`):
 * - Requires a valid `LessonNotesAccessGrant` matching `(actor.schoolId, input.lesson_id)`.
 * - Enforces the `08 SM-01` usable-recording gate (offered only when there is no
 *   usable recording route, or after the recording draft failed).
 * - Enforces `checkLessonNotesEnough` (`>= 20` characters).
 * - Flags `readLessonNotes: true` for durable auditing in `kavi_requests`.
 */
export function createSummaryFromNotesContextBuilder(
  dataSource: LessonsDataSource,
): KaviContextBuilder<'summary_from_notes'> {
  return async ({ actor, input, lessonNotesGrant }): Promise<ContextBuildResult> => {
    const typed: SummaryFromNotesInput = input
    if (
      !lessonNotesGrant ||
      lessonNotesGrant.schoolId !== actor.schoolId ||
      lessonNotesGrant.lessonId !== typed.lesson_id
    ) {
      throw new KaviPrivacyViolationError(
        'invalid_lesson_notes_grant',
        'summary_from_notes requires a matching LessonNotesAccessGrant.',
      )
    }

    await dataSource.authorizeLessonAccess(actor, typed.lesson_id)

    const lesson = await dataSource.getLessonForSummary(actor.schoolId, typed.lesson_id)
    if (!lesson || lesson.schoolId !== actor.schoolId) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Lesson not found.')
    }

    if (lesson.hasUsableRecordingSummaryRoute) {
      throw new KaviConflictError(
        'USABLE_RECORDING_PRESENT',
        'This lesson has a consented recording summary route; lesson notes are only sent when no usable recording draft is available.',
      )
    }

    const rawLessonNotes = await dataSource.readSingleLessonNotesWithGrant(lessonNotesGrant)
    const notesCheck = checkLessonNotesEnough(rawLessonNotes)
    if (!notesCheck.ok) {
      return {
        kind: 'not_enough',
        relatedType: 'lesson',
        relatedId: lesson.lessonId,
        reason_code: notesCheck.reason_code,
      }
    }

    const allowedTopicIds = lesson.courseTopics.map((t) => t.id)

    return {
      kind: 'ready',
      relatedType: 'lesson',
      relatedId: lesson.lessonId,
      readLessonNotes: true,
      promptContext: {
        lesson_id: lesson.lessonId,
        lesson_topic: lesson.lessonTopic,
        student_first_names: lesson.studentFirstNames,
        allowed_topic_ids: allowedTopicIds,
        course_topics: lesson.courseTopics,
        ticked_objectives_in_lesson: lesson.tickedObjectivesInLesson,
        quick_check_totals: lesson.quickCheckTotals,
        previous_what_to_work_on: lesson.lastWhatToWorkOn,
        lesson_notes: rawLessonNotes!.trim(),
      },
      fixtureHints: {
        lessonId: lesson.lessonId,
        courseId: lesson.courseId ?? undefined,
        topicIds: allowedTopicIds.length > 0 ? allowedTopicIds : undefined,
      },
    }
  }
}

export class InMemoryLessonsDataSource implements LessonsDataSource {
  private readonly planRecords = new Map<string, LessonPlanContextRecord>()
  private readonly summaryRecords = new Map<string, LessonSummaryNotesContextRecord>()
  private readonly lessonNotes = new Map<string, string>()
  private readonly courseTutors = new Set<string>()
  readonly notesReadAudit: Array<{ schoolId: string; lessonId: string }> = []

  seedLessonForPlan(record: LessonPlanContextRecord, extraCourseTutors: readonly string[] = []): void {
    this.planRecords.set(`${record.schoolId}:${record.lessonId}`, record)
    if (record.courseId) {
      for (const tid of extraCourseTutors) {
        this.courseTutors.add(`${record.schoolId}:${record.courseId}:${tid}`)
      }
    }
  }

  seedLessonForSummary(
    record: LessonSummaryNotesContextRecord,
    notesText: string | null,
    extraCourseTutors: readonly string[] = [],
  ): void {
    this.summaryRecords.set(`${record.schoolId}:${record.lessonId}`, record)
    if (notesText !== null) {
      this.lessonNotes.set(`${record.schoolId}:${record.lessonId}`, notesText)
    } else {
      this.lessonNotes.delete(`${record.schoolId}:${record.lessonId}`)
    }
    if (record.courseId) {
      for (const tid of extraCourseTutors) {
        this.courseTutors.add(`${record.schoolId}:${record.courseId}:${tid}`)
      }
    }
  }

  async authorizeLessonAccess(actor: KaviActor, lessonId: string): Promise<void> {
    const planRec = this.planRecords.get(`${actor.schoolId}:${lessonId}`)
    const sumRec = this.summaryRecords.get(`${actor.schoolId}:${lessonId}`)
    const target = planRec ?? sumRec
    if (!target) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Lesson not found.')
    }
    if (actor.role === 'admin') return
    const isLessonTutor = target.tutorId === actor.personId
    const isCourseTutor =
      target.courseId !== null &&
      this.courseTutors.has(`${actor.schoolId}:${target.courseId}:${actor.personId}`)
    if (!isLessonTutor && !isCourseTutor) {
      throw new KaviAccessError(403, 'FORBIDDEN', 'You can only access lessons for your courses.')
    }
  }

  async getLessonForPlan(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonPlanContextRecord | null> {
    return this.planRecords.get(`${schoolId}:${lessonId}`) ?? null
  }

  async getLessonForSummary(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonSummaryNotesContextRecord | null> {
    return this.summaryRecords.get(`${schoolId}:${lessonId}`) ?? null
  }

  async readSingleLessonNotesWithGrant(grant: LessonNotesAccessGrant): Promise<string | null> {
    this.notesReadAudit.push({ schoolId: grant.schoolId, lessonId: grant.lessonId })
    return this.lessonNotes.get(`${grant.schoolId}:${grant.lessonId}`) ?? null
  }
}

export class SupabaseLessonsDataSource implements LessonsDataSource {
  private readonly db: SupabaseClient<any>

  constructor(client: SupabaseClient<any>) {
    this.db = client
  }

  private async loadLessonRow(schoolId: string, lessonId: string) {
    const { data, error } = await this.db
      .from('live_classes')
      .select('*')
      .eq('school_id', schoolId)
      .eq('id', lessonId)
      .maybeSingle()
    if (error) throw new Error(`Failed to load lesson (${error.code ?? 'db_error'})`)
    return data ?? null
  }

  async authorizeLessonAccess(actor: KaviActor, lessonId: string): Promise<void> {
    const lesson = await this.loadLessonRow(actor.schoolId, lessonId)
    if (!lesson) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Lesson not found.')
    }
    if (actor.role === 'admin') return
    if (lesson.tutor_id === actor.personId) return

    if (lesson.course_id) {
      const { data: rows } = await this.db
        .from('tutor_course_assignments')
        .select('*')
        .eq('school_id', actor.schoolId)
        .eq('course_id', lesson.course_id)
        .eq('tutor_id', actor.personId)
      const active = (Array.isArray(rows) ? rows : []).some(
        (r) => r.ended_at === undefined || r.ended_at === null,
      )
      if (active) return
    }

    throw new KaviAccessError(403, 'FORBIDDEN', 'You can only access lessons for your courses.')
  }

  async getLessonForPlan(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonPlanContextRecord | null> {
    const lesson = await this.loadLessonRow(schoolId, lessonId)
    if (!lesson) return null

    const courseId = typeof lesson.course_id === 'string' ? lesson.course_id : null
    const linkedTopicId = typeof lesson.plan_topic_id === 'string' ? lesson.plan_topic_id : null

    let linkedPlanTopic: LessonPlanContextRecord['linkedPlanTopic'] = null
    let surroundingTopics: Array<{ id: string; title: string }> = []
    let lastCompletedSummary: LessonPlanContextRecord['lastCompletedSummary'] = null

    if (courseId) {
      const [{ data: plan }, { data: prevSummary }] = await Promise.all([
        this.db
          .from('course_plans')
          .select('id')
          .eq('school_id', schoolId)
          .eq('course_id', courseId)
          .neq('status', 'archived')
          .maybeSingle(),
        this.db
          .from('lesson_summaries')
          .select('lesson_id, work_on, extra_covered')
          .eq('school_id', schoolId)
          .eq('course_id', courseId)
          .eq('status', 'complete')
          .order('completed_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])

      if (plan) {
        const { data: mods } = await this.db
          .from('plan_modules')
          .select('id')
          .eq('school_id', schoolId)
          .eq('plan_id', plan.id)
        const modIds = (Array.isArray(mods) ? mods : []).map((m) => m.id)
        if (modIds.length > 0) {
          const { data: topicsRaw } = await this.db
            .from('plan_topics')
            .select('id, title, position')
            .eq('school_id', schoolId)
            .in('module_id', modIds)
            .order('position', { ascending: true })
            .limit(12)
          const topics: any[] = Array.isArray(topicsRaw) ? topicsRaw : []
          surroundingTopics = topics.map((t) => ({ id: String(t.id), title: String(t.title ?? '') }))

          if (linkedTopicId) {
            const matched = topics.find((t) => t.id === linkedTopicId)
            if (matched) {
              const { data: objs } = await this.db
                .from('plan_objectives')
                .select('text')
                .eq('school_id', schoolId)
                .eq('topic_id', linkedTopicId)
                .order('position', { ascending: true })
              linkedPlanTopic = {
                id: String(matched.id),
                title: String(matched.title ?? ''),
                objectives: (Array.isArray(objs) ? objs : [])
                  .map((o: any) => o?.text)
                  .filter((v): v is string => typeof v === 'string'),
              }
            }
          }
        }
      }

      if (prevSummary && typeof prevSummary.work_on === 'string') {
        const coveredTitles: string[] = []
        if (typeof prevSummary.lesson_id === 'string') {
          const { data: sumTopics } = await this.db
            .from('lesson_summary_topics')
            .select('topic_id')
            .eq('school_id', schoolId)
            .eq('lesson_id', prevSummary.lesson_id)
          const sumTopicIds = (Array.isArray(sumTopics) ? sumTopics : [])
            .map((r: any) => r?.topic_id)
            .filter((v): v is string => typeof v === 'string')
          if (sumTopicIds.length > 0) {
            const { data: pTopics } = await this.db
              .from('plan_topics')
              .select('id, title')
              .eq('school_id', schoolId)
              .in('id', sumTopicIds)
            for (const pt of Array.isArray(pTopics) ? pTopics : []) {
              if (typeof pt?.title === 'string' && pt.title.trim()) {
                coveredTitles.push(pt.title.trim())
              }
            }
          }
        }
        if (Array.isArray(prevSummary.extra_covered)) {
          for (const item of prevSummary.extra_covered) {
            if (typeof item === 'string' && item.trim()) coveredTitles.push(item.trim())
          }
        }
        lastCompletedSummary = {
          whatWeCovered: coveredTitles,
          whatToWorkOn: prevSummary.work_on,
        }
      }
    }

    return {
      lessonId: String(lesson.id),
      schoolId,
      courseId,
      tutorId: typeof lesson.tutor_id === 'string' ? lesson.tutor_id : null,
      lessonTopic: String(lesson.title ?? lesson.topic ?? ''),
      durationMinutes:
        typeof lesson.duration_minutes === 'number' ? lesson.duration_minutes : null,
      linkedPlanTopic,
      surroundingTopics,
      lastCompletedSummary,
    }
  }

  async getLessonForSummary(
    schoolId: string,
    lessonId: string,
  ): Promise<LessonSummaryNotesContextRecord | null> {
    const lesson = await this.loadLessonRow(schoolId, lessonId)
    if (!lesson) return null

    const courseId = typeof lesson.course_id === 'string' ? lesson.course_id : null

    // Check if a consented >=300s recording route is active and not failed
    const { data: transcript } = await this.db
      .from('lesson_transcripts')
      .select('status, audio_seconds')
      .eq('school_id', schoolId)
      .eq('lesson_id', lessonId)
      .is('deleted_at', null)
      .order('recording_version', { ascending: false })
      .limit(1)
      .maybeSingle()

    const { data: recDraft } = await this.db
      .from('kavi_drafts')
      .select('status')
      .eq('school_id', schoolId)
      .eq('feature', 'summary_from_recording')
      .eq('related_type', 'lesson')
      .eq('related_id', lessonId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    const hasUsableRecordingSummaryRoute =
      transcript !== null &&
      transcript !== undefined &&
      (transcript.status === 'pending' || transcript.status === 'ready') &&
      Number(transcript.audio_seconds ?? KAVI_RECORDING_MIN_SECONDS) >= KAVI_RECORDING_MIN_SECONDS &&
      recDraft?.status !== 'failed'

    let courseTopics: Array<{ id: string; title: string; objectives: string[] }> = []
    let tickedObjectivesInLesson: string[] = []
    let studentFirstNames: string[] = []
    let lastWhatToWorkOn: string | null = null

    let studentIds: string[] = []
    if (lesson.students_managed) {
      const { data: lsRows } = await this.db
        .from('lesson_students')
        .select('student_id')
        .eq('school_id', schoolId)
        .eq('lesson_id', lessonId)
        .is('removed_at', null)
      studentIds = (Array.isArray(lsRows) ? lsRows : [])
        .map((r: any) => r?.student_id)
        .filter((v): v is string => typeof v === 'string')
    } else if (courseId) {
      const { data: enrolRows } = await this.db
        .from('enrolments')
        .select('student_id')
        .eq('school_id', schoolId)
        .eq('course_id', courseId)
      studentIds = (Array.isArray(enrolRows) ? enrolRows : [])
        .map((r: any) => r?.student_id)
        .filter((v): v is string => typeof v === 'string')
    }
    const uniqueStudentIds = Array.from(new Set(studentIds))
    if (uniqueStudentIds.length > 0) {
      const { data: profiles } = await this.db
        .from('user_profiles')
        .select('id, first_name')
        .in('id', uniqueStudentIds)
      studentFirstNames = (Array.isArray(profiles) ? profiles : [])
        .map((p: any) => (typeof p?.first_name === 'string' ? p.first_name.trim() : ''))
        .filter((n) => n.length > 0)
    }

    const { data: tickRows } = await this.db
      .from('lesson_objective_ticks')
      .select('objective_id')
      .eq('school_id', schoolId)
      .eq('lesson_id', lessonId)
    const tickedObjIds = (Array.isArray(tickRows) ? tickRows : [])
      .map((r: any) => r?.objective_id)
      .filter((v): v is string => typeof v === 'string')
    if (tickedObjIds.length > 0) {
      const { data: tickedObjRows } = await this.db
        .from('plan_objectives')
        .select('text')
        .eq('school_id', schoolId)
        .in('id', tickedObjIds)
      tickedObjectivesInLesson = (Array.isArray(tickedObjRows) ? tickedObjRows : [])
        .map((o: any) => (typeof o?.text === 'string' ? o.text.trim() : ''))
        .filter((t) => t.length > 0)
    }

    if (courseId) {
      const [{ data: plan }, { data: prevSummary }] = await Promise.all([
        this.db
          .from('course_plans')
          .select('id')
          .eq('school_id', schoolId)
          .eq('course_id', courseId)
          .neq('status', 'archived')
          .maybeSingle(),
        this.db
          .from('lesson_summaries')
          .select('work_on')
          .eq('school_id', schoolId)
          .eq('course_id', courseId)
          .eq('status', 'complete')
          .order('completed_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])

      if (plan) {
        const { data: mods } = await this.db
          .from('plan_modules')
          .select('id')
          .eq('school_id', schoolId)
          .eq('plan_id', plan.id)
        const modIds = (Array.isArray(mods) ? mods : []).map((m) => m.id)
        if (modIds.length > 0) {
          const { data: topicsRaw } = await this.db
            .from('plan_topics')
            .select('id, title')
            .eq('school_id', schoolId)
            .in('module_id', modIds)
          const tRows: any[] = Array.isArray(topicsRaw) ? topicsRaw : []
          const topicIds = tRows.map((t) => t.id)
          const objsByTopic = new Map<string, string[]>()
          if (topicIds.length > 0) {
            const { data: objRows } = await this.db
              .from('plan_objectives')
              .select('topic_id, text, position')
              .eq('school_id', schoolId)
              .in('topic_id', topicIds)
              .order('position', { ascending: true })
            for (const o of Array.isArray(objRows) ? objRows : []) {
              if (typeof o?.topic_id !== 'string' || typeof o?.text !== 'string') continue
              const list = objsByTopic.get(o.topic_id) ?? []
              list.push(o.text)
              objsByTopic.set(o.topic_id, list)
            }
          }
          courseTopics = tRows.map((t) => ({
            id: String(t.id),
            title: String(t.title ?? ''),
            objectives: objsByTopic.get(String(t.id)) ?? [],
          }))
        }
      }

      if (typeof prevSummary?.work_on === 'string') {
        lastWhatToWorkOn = prevSummary.work_on
      }
    }

    return {
      lessonId: String(lesson.id),
      schoolId,
      courseId,
      tutorId: typeof lesson.tutor_id === 'string' ? lesson.tutor_id : null,
      lessonTopic: String(lesson.title ?? lesson.topic ?? ''),
      hasUsableRecordingSummaryRoute,
      studentFirstNames,
      courseTopics,
      tickedObjectivesInLesson,
      quickCheckTotals: [],
      lastWhatToWorkOn,
    }
  }

  async readSingleLessonNotesWithGrant(grant: LessonNotesAccessGrant): Promise<string | null> {
    const { data, error } = await this.db
      .from('lesson_notes')
      .select('body')
      .eq('school_id', grant.schoolId)
      .eq('lesson_id', grant.lessonId)
      .maybeSingle()

    if (error) throw new Error(`Failed to read lesson_notes (${error.code ?? 'db_error'})`)
    return typeof data?.body === 'string' ? data.body : null
  }
}
