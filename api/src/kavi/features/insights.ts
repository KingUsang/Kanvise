import type { SupabaseClient } from '@supabase/supabase-js'
import {
  type DurableJob,
  type DurableJobHandlers,
  type DurableJobStore,
  durableJobStore,
} from '../../jobs/durable-jobs'
import { type KaviRuntimeConfig, loadKaviConfig } from '../config'
import {
  type AskKaviInput,
  type KaviSuggestionAction,
  type KaviSuggestionCardDraft,
  type KaviSuggestionRefreshJobPayload,
  type KaviSuggestionRefreshRequest,
  type SuggestionCardsInput,
  buildKaviSuggestionRefreshDedupeKey,
  checkStudentHistoryEnough,
  kaviSuggestionRefreshJobPayloadSchema,
} from '../contracts'
import { KaviPrivacyViolationError } from '../privacy-guard'
import { KaviProviderError, type FakeScenario } from '../providers/types'
import {
  type ContextBuildResult,
  type KaviActor,
  KaviAccessError,
  type KaviContextBuilder,
  type KaviService,
} from '../service'
import type { KaviStore } from '../store'

export const KAVI_SUGGESTION_REFRESH_JOB = 'kavi_suggestion_refresh'
export const KAVI_SUGGESTION_REFRESH_MAX_ATTEMPTS = 2

export interface CompletedSummaryEvidence {
  readonly id: string
  readonly courseId: string
  readonly lessonId: string
  readonly completedAt: string
  readonly whatWeCovered: readonly string[]
  readonly whatWentWell: string
  readonly whatToWorkOn: string
}

export interface TopicStatusEvidence {
  readonly id: string
  readonly courseId: string
  readonly topicId: string
  readonly topicTitle: string
  readonly status: 'next' | 'taught' | 'knows_it' | 'needs_work'
}

export interface MarkedHomeworkEvidence {
  readonly id: string
  readonly courseId: string
  readonly title: string
  readonly markLabel: string | null
  readonly feedback: string | null
  readonly markedAt: string
}

export interface QuizResultEvidence {
  readonly id: string
  readonly courseId: string
  readonly title: string
  readonly score: number
  readonly maxScore: number
  readonly finishedAt: string
}

export interface StartingCheckResultEvidence {
  readonly id: string
  readonly courseId: string
  readonly checkedTopicsCount: number
  readonly knewCount: number
  readonly needsTeachingCount: number
  readonly finishedAt: string
}

export interface AttendanceEvidence {
  readonly id: string
  readonly courseId: string
  readonly lessonId: string
  readonly status: 'attended' | 'late' | 'left_early' | 'missed'
  readonly occurredAt: string
}

export interface UpcomingLessonSlot {
  readonly id: string
  readonly courseId: string
  readonly scheduledAt: string
  readonly topicTitle: string | null
}

/**
 * Student-level snapshot (`06 STU-05`).
 *
 * Structural privacy guarantee (`00 §16`, `20 DM-25`):
 * - NEVER includes `student_notes` or `lesson_notes`.
 * - NEVER includes student email, phone number, or credentials.
 * - Scoped strictly to courses in `actor.schoolId` that `actor` may see.
 */
export interface StudentInsightsSnapshot {
  readonly schoolId: string
  readonly studentId: string
  readonly studentFirstName: string
  readonly goal: string | null
  readonly visibleCourseIds: readonly string[]
  readonly completedSummaries: readonly CompletedSummaryEvidence[]
  readonly topicStatuses: readonly TopicStatusEvidence[]
  readonly markedHomework: readonly MarkedHomeworkEvidence[]
  readonly quizResults: readonly QuizResultEvidence[]
  readonly startingCheckResults: readonly StartingCheckResultEvidence[]
  readonly attendance: readonly AttendanceEvidence[]
  readonly upcomingLessons: readonly UpcomingLessonSlot[]
}

/**
 * Dashboard-level snapshot (`03 DB-06`, `03 DB-07`).
 * Scoped strictly to courses in `actor.schoolId` taught/visible by `actor`.
 * Never includes `student_notes` or `lesson_notes`.
 */
export interface DashboardInsightsSnapshot {
  readonly schoolId: string
  readonly personId: string
  readonly visibleCourseIds: readonly string[]
  readonly completedSummaries: readonly CompletedSummaryEvidence[]
  readonly topicStatuses: readonly TopicStatusEvidence[]
  readonly markedHomework: readonly MarkedHomeworkEvidence[]
  readonly startingCheckResults: readonly StartingCheckResultEvidence[]
  readonly upcomingLessons: readonly UpcomingLessonSlot[]
}

export interface InsightsDataSource {
  /**
   * Verifies `actor` may view `studentId` and returns the courses in common
   * (`admin`: all student courses in the account; `tutor`: assigned courses only).
   */
  authorizeStudentInsightsAccess(
    actor: KaviActor,
    studentId: string,
    filterCourseId?: string,
  ): Promise<{ visibleCourseIds: readonly string[] }>

  getStudentInsightsSnapshot(
    actor: KaviActor,
    studentId: string,
    filterCourseId?: string,
  ): Promise<StudentInsightsSnapshot>

  getDashboardInsightsSnapshot(
    actor: KaviActor,
    filterCourseId?: string,
  ): Promise<DashboardInsightsSnapshot>
}

function collectCitationIdsFromStudent(snapshot: StudentInsightsSnapshot): string[] {
  return Array.from(
    new Set([
      ...snapshot.completedSummaries.map((s) => s.id),
      ...snapshot.topicStatuses.map((t) => t.id),
      ...snapshot.markedHomework.map((h) => h.id),
      ...snapshot.quizResults.map((q) => q.id),
      ...snapshot.startingCheckResults.map((c) => c.id),
      ...snapshot.attendance.map((a) => a.id),
    ]),
  )
}

function collectCitationIdsFromDashboard(snapshot: DashboardInsightsSnapshot): string[] {
  return Array.from(
    new Set([
      ...snapshot.completedSummaries.map((s) => s.id),
      ...snapshot.topicStatuses.map((t) => t.id),
      ...snapshot.markedHomework.map((h) => h.id),
      ...snapshot.startingCheckResults.map((c) => c.id),
    ]),
  )
}

function isCardActionVisibleToTutor(
  action: KaviSuggestionAction,
  visibleCourseIds: ReadonlySet<string>,
  visibleLessonIds?: ReadonlySet<string>,
): boolean {
  if (action.kind === 'schedule_lesson' || action.kind === 'set_homework' || action.kind === 'make_topic_next') {
    return visibleCourseIds.has(action.course_id)
  }
  if (action.kind === 'set_lesson_topic' && visibleLessonIds) {
    return visibleLessonIds.size === 0 || visibleLessonIds.has(action.lesson_id)
  }
  return true
}

/**
 * Filters ready suggestion cards on `scope === 'student'` so an agency tutor
 * never sees a cached card whose action targets a course they do not teach (`06`, `20 DM-25`).
 */
export function filterCardsToVisibleCourses(
  cards: readonly KaviSuggestionCardDraft[],
  visibleCourseIds: readonly string[],
  visibleLessonIds?: readonly string[],
): KaviSuggestionCardDraft[] {
  const courseSet = new Set(visibleCourseIds)
  const lessonSet = visibleLessonIds ? new Set(visibleLessonIds) : undefined
  return cards.filter((card) => isCardActionVisibleToTutor(card.action, courseSet, lessonSet))
}

/**
 * 11. Ask Kavi on a student's page (`06 STU-05`, Contract §4.11).
 *
 * Enforces:
 * - Zero `student_notes` or `lesson_notes` access (`00 §16`, `20 DM-25`).
 * - Agency tutor course-visibility boundary (`06 Permissions`).
 * - `< 2` completed summaries -> `not_enough` (`fewer_than_two_summaries`) at $0 cost.
 * - Grounded `based_on` citation verification against real `allowed_citation_source_ids`.
 */
export function createAskKaviContextBuilder(
  dataSource: InsightsDataSource,
): KaviContextBuilder<'ask_kavi'> {
  return async ({ actor, input, lessonNotesGrant }): Promise<ContextBuildResult> => {
    if (lessonNotesGrant !== null) {
      throw new KaviPrivacyViolationError(
        'unexpected_lesson_notes_grant',
        'ask_kavi must never receive a LessonNotesAccessGrant.',
      )
    }

    const typed: AskKaviInput = input
    const snapshot = await dataSource.getStudentInsightsSnapshot(
      actor,
      typed.student_id,
      typed.course_id,
    )

    const enough = checkStudentHistoryEnough(snapshot.completedSummaries.length)
    if (!enough.ok) {
      return {
        kind: 'not_enough',
        relatedType: 'student',
        relatedId: snapshot.studentId,
        reason_code: enough.reason_code,
      }
    }

    const allowedCitationIds = collectCitationIdsFromStudent(snapshot)
    const primaryCitationId = snapshot.completedSummaries[0]?.id
    const primaryCourseId = snapshot.visibleCourseIds[0]
    const primaryLessonId =
      snapshot.upcomingLessons[0]?.id ?? snapshot.completedSummaries[0]?.lessonId
    const topicIds = snapshot.topicStatuses.map((t) => t.topicId)

    return {
      kind: 'ready',
      relatedType: 'student',
      relatedId: snapshot.studentId,
      readLessonNotes: false,
      promptContext: {
        student_id: snapshot.studentId,
        student_first_name: snapshot.studentFirstName,
        question: typed.question.trim(),
        goal: snapshot.goal,
        allowed_citation_source_ids: allowedCitationIds,
        completed_summaries: snapshot.completedSummaries,
        topic_statuses: snapshot.topicStatuses,
        marked_homework: snapshot.markedHomework,
        quiz_results: snapshot.quizResults,
        starting_check_results: snapshot.startingCheckResults,
        attendance: snapshot.attendance,
        upcoming_lessons: snapshot.upcomingLessons,
      },
      fixtureHints: {
        primaryCitationId,
        courseId: primaryCourseId,
        lessonId: primaryLessonId,
        topicIds: topicIds.length > 0 ? topicIds : undefined,
      },
    }
  }
}

export function buildSuggestionCardsContextFromStudent(
  snapshot: StudentInsightsSnapshot,
  maxCards: number,
): ContextBuildResult {
  const enough = checkStudentHistoryEnough(snapshot.completedSummaries.length)
  if (!enough.ok) {
    return {
      kind: 'not_enough',
      relatedType: 'student',
      relatedId: snapshot.studentId,
      reason_code: enough.reason_code,
    }
  }

  const allowedCitationIds = collectCitationIdsFromStudent(snapshot)
  const topicIds = snapshot.topicStatuses.map((t) => t.topicId)

  return {
    kind: 'ready',
    relatedType: 'student',
    relatedId: snapshot.studentId,
    readLessonNotes: false,
    promptContext: {
      scope: 'student',
      max_cards: maxCards,
      student_id: snapshot.studentId,
      goal: snapshot.goal,
      allowed_citation_source_ids: allowedCitationIds,
      completed_summaries: snapshot.completedSummaries,
      topic_statuses: snapshot.topicStatuses,
      marked_homework: snapshot.markedHomework,
      quiz_results: snapshot.quizResults,
      starting_check_results: snapshot.startingCheckResults,
      upcoming_lessons: snapshot.upcomingLessons,
    },
    fixtureHints: {
      primaryCitationId: snapshot.completedSummaries[0]?.id,
      courseId: snapshot.visibleCourseIds[0],
      lessonId: snapshot.upcomingLessons[0]?.id ?? snapshot.completedSummaries[0]?.lessonId,
      topicIds: topicIds.length > 0 ? topicIds : undefined,
    },
  }
}

export function buildSuggestionCardsContextFromDashboard(
  snapshot: DashboardInsightsSnapshot,
  maxCards: number,
): ContextBuildResult {
  const hasEnoughDashboardEvidence =
    snapshot.completedSummaries.length >= 2 ||
    (snapshot.completedSummaries.length >= 1 &&
      (snapshot.markedHomework.length >= 1 || snapshot.startingCheckResults.length >= 1))

  if (!hasEnoughDashboardEvidence) {
    return {
      kind: 'not_enough',
      relatedType: 'account',
      relatedId: snapshot.personId,
      reason_code: 'insufficient_teaching_history',
    }
  }

  const allowedCitationIds = collectCitationIdsFromDashboard(snapshot)
  const topicIds = snapshot.topicStatuses.map((t) => t.topicId)

  return {
    kind: 'ready',
    relatedType: 'account',
    /**
     * Per-person scoping within `(school_id, 'suggestion_cards', 'account', personId)`
     * so agency tutors never see another tutor's dashboard suggestion cards (`03 DB-07`, `20 DM-25`).
     */
    relatedId: snapshot.personId,
    readLessonNotes: false,
    promptContext: {
      scope: 'dashboard',
      max_cards: maxCards,
      allowed_citation_source_ids: allowedCitationIds,
      completed_summaries: snapshot.completedSummaries,
      topic_statuses: snapshot.topicStatuses,
      marked_homework: snapshot.markedHomework,
      starting_check_results: snapshot.startingCheckResults,
      upcoming_lessons: snapshot.upcomingLessons,
    },
    fixtureHints: {
      primaryCitationId:
        snapshot.completedSummaries[0]?.id ??
        snapshot.markedHomework[0]?.id ??
        snapshot.startingCheckResults[0]?.id,
      courseId: snapshot.visibleCourseIds[0],
      lessonId: snapshot.upcomingLessons[0]?.id ?? snapshot.completedSummaries[0]?.lessonId,
      topicIds: topicIds.length > 0 ? topicIds : undefined,
    },
  }
}

/**
 * 12. Suggestion cards SSE context builder (`03 DB-06`, `06 STU-05`, Contract §4.12).
 */
export function createSuggestionCardsContextBuilder(
  dataSource: InsightsDataSource,
): KaviContextBuilder<'suggestion_cards'> {
  return async ({ actor, input, lessonNotesGrant }): Promise<ContextBuildResult> => {
    if (lessonNotesGrant !== null) {
      throw new KaviPrivacyViolationError(
        'unexpected_lesson_notes_grant',
        'suggestion_cards must never receive a LessonNotesAccessGrant.',
      )
    }

    const typed: SuggestionCardsInput = input
    if (typed.scope === 'student') {
      if (!typed.student_id) {
        throw new KaviAccessError(404, 'NOT_FOUND', 'Student not found.')
      }
      const snapshot = await dataSource.getStudentInsightsSnapshot(
        actor,
        typed.student_id,
        typed.course_id,
      )
      return buildSuggestionCardsContextFromStudent(snapshot, typed.max_cards)
    }

    const snapshot = await dataSource.getDashboardInsightsSnapshot(actor, typed.course_id)
    return buildSuggestionCardsContextFromDashboard(snapshot, typed.max_cards)
  }
}

/**
 * Enqueues ahead-of-time suggestion card generation on `durable_jobs` when a
 * lesson summary is completed, homework is marked, or a starting check finishes
 * (`03 DB-06`, `08 SM-04`, Contract §4.12).
 */
export async function enqueueKaviSuggestionRefresh(
  params: {
    schoolId: string
    tutorId: string
    courseId: string
    trigger: KaviSuggestionRefreshJobPayload['trigger']
    sourceEntityId: string
  },
  deps: {
    store: KaviStore
    jobStore?: DurableJobStore
    config?: KaviRuntimeConfig
  },
): Promise<{ enqueued: boolean; jobId: string | null }> {
  const config = deps.config ?? loadKaviConfig()
  if (config.mode === 'off') {
    return { enqueued: false, jobId: null }
  }

  const settings = await deps.store.getAccountSettings(params.schoolId)
  if (!settings.dashboard_suggestions) {
    return { enqueued: false, jobId: null }
  }

  const jobStore = deps.jobStore ?? durableJobStore
  const payload: KaviSuggestionRefreshJobPayload = {
    schema_version: 1,
    school_id: params.schoolId,
    tutor_id: params.tutorId,
    course_id: params.courseId,
    trigger: params.trigger,
    source_entity_id: params.sourceEntityId,
  }

  const jobId = await jobStore.enqueue({
    jobType: KAVI_SUGGESTION_REFRESH_JOB,
    dedupeKey: buildKaviSuggestionRefreshDedupeKey(
      params.schoolId,
      params.tutorId,
      params.sourceEntityId,
    ),
    payload,
    maxAttempts: KAVI_SUGGESTION_REFRESH_MAX_ATTEMPTS,
  })

  return { enqueued: true, jobId }
}

/**
 * On-demand suggestion-card refresh (`POST /kavi/suggestions/refresh`, Contract §2 & §4.12):
 * Supports both synchronous (`mode: 'sync'`) and background queued (`mode: 'async'`) refresh.
 *
 * Per `03 DB-06`: "if Kavi is preparing or fails, its cards are simply not shown;
 * the rule cards still appear. No error card."
 */
export async function refreshKaviSuggestionsOnDemand(params: {
  actor: KaviActor
  request: KaviSuggestionRefreshRequest
  service: KaviService
  store: KaviStore
  dataSource: InsightsDataSource
  jobStore?: DurableJobStore
  fakeScenario?: FakeScenario
}): Promise<
  | { status: 'queued'; job_id: string }
  | {
      status: 'ready' | 'not_enough' | 'not_available' | 'unavailable'
      draft_id: string | null
      cards: KaviSuggestionCardDraft[]
    }
> {
  params.service.assertTutorOrAdmin(params.actor)
  const settings = await params.store.getAccountSettings(params.actor.schoolId)

  if (
    !params.service.isWritingConfigured() ||
    (params.request.scope === 'dashboard' && !settings.dashboard_suggestions)
  ) {
    return { status: 'not_available', draft_id: null, cards: [] }
  }

  if (params.request.mode === 'async') {
    if (params.request.scope === 'student' && params.request.student_id) {
      await params.dataSource.authorizeStudentInsightsAccess(
        params.actor,
        params.request.student_id,
        params.request.course_id,
      )
    }
    const fallbackCourseId =
      params.request.course_id ?? '00000000-0000-4000-8000-000000000000'
    const sourceId =
      params.request.student_id ??
      params.request.course_id ??
      params.actor.personId

    const queued = await enqueueKaviSuggestionRefresh(
      {
        schoolId: params.actor.schoolId,
        tutorId: params.actor.personId,
        courseId: fallbackCourseId,
        trigger: 'summary_completed',
        sourceEntityId: sourceId,
      },
      { store: params.store, jobStore: params.jobStore },
    )
    if (!queued.enqueued || !queued.jobId) {
      return { status: 'not_available', draft_id: null, cards: [] }
    }
    return { status: 'queued', job_id: queued.jobId }
  }

  const contextResult =
    params.request.scope === 'student'
      ? buildSuggestionCardsContextFromStudent(
          await params.dataSource.getStudentInsightsSnapshot(
            params.actor,
            params.request.student_id!,
            params.request.course_id,
          ),
          params.request.max_cards,
        )
      : buildSuggestionCardsContextFromDashboard(
          await params.dataSource.getDashboardInsightsSnapshot(
            params.actor,
            params.request.course_id,
          ),
          params.request.max_cards,
        )

  if (contextResult.kind !== 'ready') {
    return { status: 'not_enough', draft_id: null, cards: [] }
  }

  try {
    const generated = await params.service.generateBackgroundDraft({
      schoolId: params.actor.schoolId,
      requestedBy: params.actor.personId,
      feature: 'suggestion_cards',
      routeKind: 'refresh',
      relatedType: contextResult.relatedType,
      relatedId: contextResult.relatedId,
      promptContext: contextResult.promptContext,
      fixtureHints: contextResult.fixtureHints,
      fakeScenario: params.fakeScenario,
    })

    if (generated.outcome !== 'ready') {
      return { status: 'not_available', draft_id: null, cards: [] }
    }

    return {
      status: 'ready',
      draft_id: generated.draftRecord.id,
      cards: generated.draft.cards.slice(0, params.request.max_cards),
    }
  } catch (err) {
    if (err instanceof KaviProviderError) {
      return { status: 'unavailable', draft_id: null, cards: [] }
    }
    throw err
  }
}

/**
 * Ahead-of-time `durable_jobs` handler for `kavi_suggestion_refresh` (`03 DB-06`, `08 SM-04`).
 */
export function createKaviSuggestionRefreshJobHandlers(deps: {
  service: KaviService
  dataSource: InsightsDataSource
  resolveActorRole?: (schoolId: string, personId: string) => Promise<'admin' | 'tutor'>
  fakeScenario?: FakeScenario
  logger?: Pick<Console, 'warn' | 'error'>
}): DurableJobHandlers {
  const logger = deps.logger ?? console

  return {
    [KAVI_SUGGESTION_REFRESH_JOB]: async (job: DurableJob) => {
      const payload = kaviSuggestionRefreshJobPayloadSchema.parse(job.payload)
      const role = deps.resolveActorRole
        ? await deps.resolveActorRole(payload.school_id, payload.tutor_id)
        : 'tutor'

      const actor: KaviActor = {
        personId: payload.tutor_id,
        schoolId: payload.school_id,
        role,
      }

      const snapshot = await deps.dataSource.getDashboardInsightsSnapshot(actor)
      const contextResult = buildSuggestionCardsContextFromDashboard(snapshot, 3)
      if (contextResult.kind !== 'ready') {
        return
      }

      try {
        await deps.service.generateBackgroundDraft({
          schoolId: payload.school_id,
          requestedBy: null,
          feature: 'suggestion_cards',
          routeKind: 'job',
          relatedType: 'account',
          relatedId: payload.tutor_id,
          promptContext: contextResult.promptContext,
          fixtureHints: contextResult.fixtureHints,
          durableJobId: job.id,
          fakeScenario: deps.fakeScenario,
        })
      } catch (err) {
        logger.warn('kavi.suggestion_refresh.failed', {
          jobId: job.id,
          schoolId: payload.school_id,
          tutorId: payload.tutor_id,
          error: err instanceof Error ? err.message : String(err),
        })
        throw err
      }
    },
  }
}

interface SeededStudentRecord {
  readonly schoolId: string
  readonly studentId: string
  readonly firstName: string
  readonly goal: string | null
  readonly courseIds: readonly string[]
  readonly completedSummaries: readonly CompletedSummaryEvidence[]
  readonly topicStatuses: readonly TopicStatusEvidence[]
  readonly markedHomework: readonly MarkedHomeworkEvidence[]
  readonly quizResults: readonly QuizResultEvidence[]
  readonly startingCheckResults: readonly StartingCheckResultEvidence[]
  readonly attendance: readonly AttendanceEvidence[]
  readonly upcomingLessons: readonly UpcomingLessonSlot[]
}

/**
 * In-memory `InsightsDataSource` enforcing exact tenant + agency tutor course-assignment
 * boundaries for Phase 8 unit and route tests.
 */
export class InMemoryInsightsDataSource implements InsightsDataSource {
  private readonly students = new Map<string, SeededStudentRecord>()
  private readonly tutorCourses = new Map<string, Set<string>>()
  private readonly allSchoolCourses = new Map<string, Set<string>>()

  seedCourseAssignment(schoolId: string, courseId: string, tutorIds: readonly string[] = []): void {
    const schoolSet = this.allSchoolCourses.get(schoolId) ?? new Set<string>()
    schoolSet.add(courseId)
    this.allSchoolCourses.set(schoolId, schoolSet)

    for (const tutorId of tutorIds) {
      const key = `${schoolId}:${tutorId}`
      const tSet = this.tutorCourses.get(key) ?? new Set<string>()
      tSet.add(courseId)
      this.tutorCourses.set(key, tSet)
    }
  }

  seedStudent(record: SeededStudentRecord): void {
    this.students.set(`${record.schoolId}:${record.studentId}`, record)
    const schoolSet = this.allSchoolCourses.get(record.schoolId) ?? new Set<string>()
    for (const cid of record.courseIds) schoolSet.add(cid)
    this.allSchoolCourses.set(record.schoolId, schoolSet)
  }

  private resolveActorCourseSet(actor: KaviActor): Set<string> {
    if (actor.role === 'admin') {
      return new Set(this.allSchoolCourses.get(actor.schoolId) ?? [])
    }
    return new Set(this.tutorCourses.get(`${actor.schoolId}:${actor.personId}`) ?? [])
  }

  async authorizeStudentInsightsAccess(
    actor: KaviActor,
    studentId: string,
    filterCourseId?: string,
  ): Promise<{ visibleCourseIds: readonly string[] }> {
    const student = this.students.get(`${actor.schoolId}:${studentId}`)
    if (!student) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Student not found.')
    }

    const actorCourses = this.resolveActorCourseSet(actor)
    let visible = student.courseIds.filter((cid) =>
      actor.role === 'admin' ? true : actorCourses.has(cid),
    )

    if (actor.role === 'tutor' && visible.length === 0) {
      throw new KaviAccessError(
        403,
        'FORBIDDEN',
        'You can only view insights for students on your assigned courses.',
      )
    }

    if (filterCourseId) {
      if (!visible.includes(filterCourseId)) {
        throw new KaviAccessError(403, 'FORBIDDEN', 'You do not have access to this course.')
      }
      visible = [filterCourseId]
    }

    return { visibleCourseIds: visible }
  }

  async getStudentInsightsSnapshot(
    actor: KaviActor,
    studentId: string,
    filterCourseId?: string,
  ): Promise<StudentInsightsSnapshot> {
    const { visibleCourseIds } = await this.authorizeStudentInsightsAccess(
      actor,
      studentId,
      filterCourseId,
    )
    const student = this.students.get(`${actor.schoolId}:${studentId}`)!
    const allowed = new Set(visibleCourseIds)

    return {
      schoolId: actor.schoolId,
      studentId: student.studentId,
      studentFirstName: student.firstName,
      goal: student.goal,
      visibleCourseIds,
      completedSummaries: student.completedSummaries.filter((s) => allowed.has(s.courseId)),
      topicStatuses: student.topicStatuses.filter((t) => allowed.has(t.courseId)),
      markedHomework: student.markedHomework.filter((h) => allowed.has(h.courseId)),
      quizResults: student.quizResults.filter((q) => allowed.has(q.courseId)),
      startingCheckResults: student.startingCheckResults.filter((c) => allowed.has(c.courseId)),
      attendance: student.attendance.filter((a) => allowed.has(a.courseId)),
      upcomingLessons: student.upcomingLessons.filter((l) => allowed.has(l.courseId)),
    }
  }

  async getDashboardInsightsSnapshot(
    actor: KaviActor,
    filterCourseId?: string,
  ): Promise<DashboardInsightsSnapshot> {
    const actorCourses = this.resolveActorCourseSet(actor)
    let visibleCourseIds = Array.from(actorCourses)

    if (filterCourseId) {
      if (!actorCourses.has(filterCourseId)) {
        throw new KaviAccessError(403, 'FORBIDDEN', 'You do not have access to this course.')
      }
      visibleCourseIds = [filterCourseId]
    }

    const allowed = new Set(visibleCourseIds)
    const summariesMap = new Map<string, CompletedSummaryEvidence>()
    const statusMap = new Map<string, TopicStatusEvidence>()
    const hwMap = new Map<string, MarkedHomeworkEvidence>()
    const checkMap = new Map<string, StartingCheckResultEvidence>()
    const lessonMap = new Map<string, UpcomingLessonSlot>()

    for (const st of this.students.values()) {
      if (st.schoolId !== actor.schoolId) continue
      for (const s of st.completedSummaries) if (allowed.has(s.courseId)) summariesMap.set(s.id, s)
      for (const t of st.topicStatuses) if (allowed.has(t.courseId)) statusMap.set(t.id, t)
      for (const h of st.markedHomework) if (allowed.has(h.courseId)) hwMap.set(h.id, h)
      for (const c of st.startingCheckResults) if (allowed.has(c.courseId)) checkMap.set(c.id, c)
      for (const l of st.upcomingLessons) if (allowed.has(l.courseId)) lessonMap.set(l.id, l)
    }

    return {
      schoolId: actor.schoolId,
      personId: actor.personId,
      visibleCourseIds,
      completedSummaries: Array.from(summariesMap.values()),
      topicStatuses: Array.from(statusMap.values()),
      markedHomework: Array.from(hwMap.values()),
      startingCheckResults: Array.from(checkMap.values()),
      upcomingLessons: Array.from(lessonMap.values()),
    }
  }
}

/**
 * Production Supabase-backed `InsightsDataSource`.
 * Strictly scoped by `school_id` and caller course visibility; never queries
 * `student_notes`, `lesson_notes`, emails, or phone numbers (`00 §16`, `20 DM-25`).
 */
export class SupabaseInsightsDataSource implements InsightsDataSource {
  private readonly db: SupabaseClient<any>

  constructor(client: SupabaseClient<any>) {
    this.db = client
  }

  private async resolveVisibleCourseIdsForActor(actor: KaviActor): Promise<string[]> {
    if (actor.role === 'admin') {
      const { data, error } = await this.db
        .from('courses')
        .select('id')
        .eq('school_id', actor.schoolId)
      if (error) throw new Error(`Failed to load courses (${error.code ?? 'db_error'})`)
      return (Array.isArray(data) ? data : [])
        .map((r: any) => r?.id)
        .filter((v): v is string => typeof v === 'string')
    }

    const { data, error } = await this.db
      .from('tutor_course_assignments')
      .select('course_id, ended_at')
      .eq('school_id', actor.schoolId)
      .eq('tutor_id', actor.personId)
    if (error) {
      throw new Error(`Failed to load tutor course assignments (${error.code ?? 'db_error'})`)
    }
    return (Array.isArray(data) ? data : [])
      .filter((r: any) => r?.ended_at === undefined || r?.ended_at === null)
      .map((r: any) => r?.course_id)
      .filter((v): v is string => typeof v === 'string')
  }

  async authorizeStudentInsightsAccess(
    actor: KaviActor,
    studentId: string,
    filterCourseId?: string,
  ): Promise<{ visibleCourseIds: readonly string[] }> {
    const [{ data: membership }, { data: profile }, actorCourseIds] = await Promise.all([
      this.db
        .from('account_memberships')
        .select('person_id, role, status')
        .eq('school_id', actor.schoolId)
        .eq('person_id', studentId)
        .maybeSingle(),
      this.db
        .from('user_profiles')
        .select('id, school_id')
        .eq('id', studentId)
        .maybeSingle(),
      this.resolveVisibleCourseIdsForActor(actor),
    ])

    const inSchool =
      membership?.status === 'active' || profile?.school_id === actor.schoolId
    if (!inSchool) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Student not found.')
    }

    const { data: enrolments } = await this.db
      .from('enrolments')
      .select('course_id')
      .eq('school_id', actor.schoolId)
      .eq('student_id', studentId)

    const studentCourseIds = (Array.isArray(enrolments) ? enrolments : [])
      .map((r: any) => r?.course_id)
      .filter((v): v is string => typeof v === 'string')

    const actorSet = new Set(actorCourseIds)
    let visible =
      actor.role === 'admin'
        ? studentCourseIds
        : studentCourseIds.filter((cid) => actorSet.has(cid))

    if (actor.role === 'tutor' && visible.length === 0) {
      throw new KaviAccessError(
        403,
        'FORBIDDEN',
        'You can only view insights for students on your assigned courses.',
      )
    }

    if (filterCourseId) {
      if (!actorSet.has(filterCourseId)) {
        throw new KaviAccessError(403, 'FORBIDDEN', 'You do not have access to this course.')
      }
      visible = visible.filter((cid) => cid === filterCourseId)
    }

    return { visibleCourseIds: Array.from(new Set(visible)) }
  }

  async getStudentInsightsSnapshot(
    actor: KaviActor,
    studentId: string,
    filterCourseId?: string,
  ): Promise<StudentInsightsSnapshot> {
    const { visibleCourseIds } = await this.authorizeStudentInsightsAccess(
      actor,
      studentId,
      filterCourseId,
    )

    const { data: profile } = await this.db
      .from('user_profiles')
      .select('id, first_name, full_name, goal')
      .eq('id', studentId)
      .maybeSingle()

    const firstName =
      typeof profile?.first_name === 'string' && profile.first_name.trim().length > 0
        ? profile.first_name.trim()
        : String(profile?.full_name ?? 'Student').trim().split(/\s+/)[0] || 'Student'

    const goal = typeof profile?.goal === 'string' && profile.goal.trim() ? profile.goal.trim() : null

    if (visibleCourseIds.length === 0) {
      return {
        schoolId: actor.schoolId,
        studentId,
        studentFirstName: firstName,
        goal,
        visibleCourseIds: [],
        completedSummaries: [],
        topicStatuses: [],
        markedHomework: [],
        quizResults: [],
        startingCheckResults: [],
        attendance: [],
        upcomingLessons: [],
      }
    }

    const [
      { data: summariesRaw },
      { data: statusesRaw },
      { data: submissionsRaw },
      { data: quizzesRaw },
      { data: checksRaw },
      { data: attendanceRaw },
      { data: upcomingRaw },
    ] = await Promise.all([
      this.db
        .from('lesson_summaries')
        .select('id, course_id, lesson_id, completed_at, covered_topics, what_went_well, what_to_work_on, earlier_summary')
        .eq('school_id', actor.schoolId)
        .in('course_id', visibleCourseIds)
        .eq('status', 'complete')
        .order('completed_at', { ascending: false })
        .limit(15),
      this.db
        .from('topic_statuses')
        .select('id, course_id, topic_id, status')
        .eq('school_id', actor.schoolId)
        .eq('student_id', studentId)
        .in('course_id', visibleCourseIds)
        .limit(50),
      this.db
        .from('submissions')
        .select('id, assignment_id, score, feedback, graded_at')
        .eq('school_id', actor.schoolId)
        .eq('student_id', studentId)
        .not('graded_at', 'is', null)
        .order('graded_at', { ascending: false })
        .limit(12),
      this.db
        .from('quiz_attempts')
        .select('id, course_id, title, score, max_score, finished_at')
        .eq('school_id', actor.schoolId)
        .eq('student_id', studentId)
        .in('course_id', visibleCourseIds)
        .not('finished_at', 'is', null)
        .order('finished_at', { ascending: false })
        .limit(12),
      this.db
        .from('starting_check_attempts')
        .select('id, course_id, answered_count, knew_count, needs_teaching_count, finished_at')
        .eq('school_id', actor.schoolId)
        .eq('student_id', studentId)
        .in('course_id', visibleCourseIds)
        .eq('status', 'finished')
        .order('finished_at', { ascending: false })
        .limit(6),
      this.db
        .from('attendance_records')
        .select('id, live_class_id, course_id, status, joined_at')
        .eq('school_id', actor.schoolId)
        .eq('student_id', studentId)
        .in('course_id', visibleCourseIds)
        .order('joined_at', { ascending: false })
        .limit(20),
      this.db
        .from('live_classes')
        .select('id, course_id, scheduled_at, title')
        .eq('school_id', actor.schoolId)
        .in('course_id', visibleCourseIds)
        .eq('status', 'scheduled')
        .gte('scheduled_at', new Date().toISOString())
        .order('scheduled_at', { ascending: true })
        .limit(8),
    ])

    const completedSummaries: CompletedSummaryEvidence[] = (Array.isArray(summariesRaw) ? summariesRaw : []).map(
      (s: any) => ({
        id: String(s.id),
        courseId: String(s.course_id),
        lessonId: String(s.lesson_id),
        completedAt: String(s.completed_at ?? new Date().toISOString()),
        whatWeCovered: Array.isArray(s.covered_topics)
          ? s.covered_topics.filter((v: unknown): v is string => typeof v === 'string')
          : [],
        whatWentWell: String(s.what_went_well ?? s.earlier_summary ?? ''),
        whatToWorkOn: String(s.what_to_work_on ?? ''),
      }),
    )

    const topicStatuses: TopicStatusEvidence[] = (Array.isArray(statusesRaw) ? statusesRaw : []).map(
      (t: any) => ({
        id: String(t.id),
        courseId: String(t.course_id),
        topicId: String(t.topic_id),
        topicTitle: String(t.topic_title ?? 'Course topic'),
        status: (['next', 'taught', 'knows_it', 'needs_work'].includes(t.status)
          ? t.status
          : 'next') as TopicStatusEvidence['status'],
      }),
    )

    const markedHomework: MarkedHomeworkEvidence[] = (Array.isArray(submissionsRaw) ? submissionsRaw : []).map(
      (h: any) => ({
        id: String(h.id),
        courseId: visibleCourseIds[0],
        title: String(h.title ?? 'Homework'),
        markLabel: h.score !== null && h.score !== undefined ? String(h.score) : null,
        feedback: typeof h.feedback === 'string' ? h.feedback : null,
        markedAt: String(h.graded_at ?? new Date().toISOString()),
      }),
    )

    const quizResults: QuizResultEvidence[] = (Array.isArray(quizzesRaw) ? quizzesRaw : []).map(
      (q: any) => ({
        id: String(q.id),
        courseId: String(q.course_id),
        title: String(q.title ?? 'Quiz'),
        score: Number(q.score ?? 0),
        maxScore: Math.max(1, Number(q.max_score ?? 1)),
        finishedAt: String(q.finished_at ?? new Date().toISOString()),
      }),
    )

    const startingCheckResults: StartingCheckResultEvidence[] = (Array.isArray(checksRaw) ? checksRaw : []).map(
      (c: any) => ({
        id: String(c.id),
        courseId: String(c.course_id),
        checkedTopicsCount: Number(c.answered_count ?? 0),
        knewCount: Number(c.knew_count ?? 0),
        needsTeachingCount: Number(c.needs_teaching_count ?? 0),
        finishedAt: String(c.finished_at ?? new Date().toISOString()),
      }),
    )

    const attendance: AttendanceEvidence[] = (Array.isArray(attendanceRaw) ? attendanceRaw : []).map(
      (a: any) => ({
        id: String(a.id),
        courseId: String(a.course_id),
        lessonId: String(a.live_class_id),
        status: (['attended', 'late', 'left_early', 'missed'].includes(a.status)
          ? a.status
          : 'attended') as AttendanceEvidence['status'],
        occurredAt: String(a.joined_at ?? new Date().toISOString()),
      }),
    )

    const upcomingLessons: UpcomingLessonSlot[] = (Array.isArray(upcomingRaw) ? upcomingRaw : []).map(
      (l: any) => ({
        id: String(l.id),
        courseId: String(l.course_id),
        scheduledAt: String(l.scheduled_at),
        topicTitle: typeof l.title === 'string' && l.title.trim() ? l.title.trim() : null,
      }),
    )

    return {
      schoolId: actor.schoolId,
      studentId,
      studentFirstName: firstName,
      goal,
      visibleCourseIds,
      completedSummaries,
      topicStatuses,
      markedHomework,
      quizResults,
      startingCheckResults,
      attendance,
      upcomingLessons,
    }
  }

  async getDashboardInsightsSnapshot(
    actor: KaviActor,
    filterCourseId?: string,
  ): Promise<DashboardInsightsSnapshot> {
    let visibleCourseIds = await this.resolveVisibleCourseIdsForActor(actor)
    if (filterCourseId) {
      if (!visibleCourseIds.includes(filterCourseId)) {
        throw new KaviAccessError(403, 'FORBIDDEN', 'You do not have access to this course.')
      }
      visibleCourseIds = [filterCourseId]
    }

    if (visibleCourseIds.length === 0) {
      return {
        schoolId: actor.schoolId,
        personId: actor.personId,
        visibleCourseIds: [],
        completedSummaries: [],
        topicStatuses: [],
        markedHomework: [],
        startingCheckResults: [],
        upcomingLessons: [],
      }
    }

    const [
      { data: summariesRaw },
      { data: statusesRaw },
      { data: checksRaw },
      { data: upcomingRaw },
    ] = await Promise.all([
      this.db
        .from('lesson_summaries')
        .select('id, course_id, lesson_id, completed_at, covered_topics, what_went_well, what_to_work_on, earlier_summary')
        .eq('school_id', actor.schoolId)
        .in('course_id', visibleCourseIds)
        .eq('status', 'complete')
        .order('completed_at', { ascending: false })
        .limit(20),
      this.db
        .from('topic_statuses')
        .select('id, course_id, topic_id, status')
        .eq('school_id', actor.schoolId)
        .in('course_id', visibleCourseIds)
        .in('status', ['needs_work', 'next'])
        .limit(40),
      this.db
        .from('starting_check_attempts')
        .select('id, course_id, answered_count, knew_count, needs_teaching_count, finished_at')
        .eq('school_id', actor.schoolId)
        .in('course_id', visibleCourseIds)
        .eq('status', 'finished')
        .order('finished_at', { ascending: false })
        .limit(10),
      this.db
        .from('live_classes')
        .select('id, course_id, scheduled_at, title')
        .eq('school_id', actor.schoolId)
        .in('course_id', visibleCourseIds)
        .eq('status', 'scheduled')
        .gte('scheduled_at', new Date().toISOString())
        .order('scheduled_at', { ascending: true })
        .limit(12),
    ])

    return {
      schoolId: actor.schoolId,
      personId: actor.personId,
      visibleCourseIds,
      completedSummaries: (Array.isArray(summariesRaw) ? summariesRaw : []).map((s: any) => ({
        id: String(s.id),
        courseId: String(s.course_id),
        lessonId: String(s.lesson_id),
        completedAt: String(s.completed_at ?? new Date().toISOString()),
        whatWeCovered: Array.isArray(s.covered_topics)
          ? s.covered_topics.filter((v: unknown): v is string => typeof v === 'string')
          : [],
        whatWentWell: String(s.what_went_well ?? s.earlier_summary ?? ''),
        whatToWorkOn: String(s.what_to_work_on ?? ''),
      })),
      topicStatuses: (Array.isArray(statusesRaw) ? statusesRaw : []).map((t: any) => ({
        id: String(t.id),
        courseId: String(t.course_id),
        topicId: String(t.topic_id),
        topicTitle: String(t.topic_title ?? 'Course topic'),
        status: (t.status === 'needs_work' ? 'needs_work' : 'next') as TopicStatusEvidence['status'],
      })),
      markedHomework: [],
      startingCheckResults: (Array.isArray(checksRaw) ? checksRaw : []).map((c: any) => ({
        id: String(c.id),
        courseId: String(c.course_id),
        checkedTopicsCount: Number(c.answered_count ?? 0),
        knewCount: Number(c.knew_count ?? 0),
        needsTeachingCount: Number(c.needs_teaching_count ?? 0),
        finishedAt: String(c.finished_at ?? new Date().toISOString()),
      })),
      upcomingLessons: (Array.isArray(upcomingRaw) ? upcomingRaw : []).map((l: any) => ({
        id: String(l.id),
        courseId: String(l.course_id),
        scheduledAt: String(l.scheduled_at),
        topicTitle: typeof l.title === 'string' && l.title.trim() ? l.title.trim() : null,
      })),
    }
  }
}
