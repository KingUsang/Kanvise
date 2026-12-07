import type { SupabaseClient } from '@supabase/supabase-js'
import { readPrivateObject } from '../../storage/r2'
import {
  type HomeworkFeedbackInput,
  type HomeworkSuggestionInput,
  type LessonSummaryDraft,
  checkHomeworkSubmissionEnough,
  countWords,
} from '../contracts'
import {
  type KaviVisionImage,
  detectVisionMediaTypeFromBase64,
} from '../providers/types'
import {
  type ContextBuildResult,
  type KaviActor,
  KaviAccessError,
  type KaviContextBuilder,
} from '../service'
import type { KaviStore } from '../store'

const MAX_HOMEWORK_IMAGES = 10
const MAX_HOMEWORK_IMAGE_BYTES = 10 * 1024 * 1024

export interface HomeworkLessonContext {
  readonly lessonId: string
  readonly schoolId: string
  readonly courseId: string | null
  readonly tutorId: string | null
  readonly lessonTopic: string
  readonly courseTopics: ReadonlyArray<{ readonly id: string; readonly title: string }>
  readonly completedSummary: {
    readonly whatWentWell: string
    readonly whatToWorkOn: string
  } | null
}

/** Set homework opened from a course, not a lesson (10 HW-01). */
export interface HomeworkCourseContext {
  readonly courseId: string
  readonly schoolId: string
  readonly courseName: string
  readonly courseTopics: ReadonlyArray<{ readonly id: string; readonly title: string }>
  /** The latest lesson with a completed summary, if any. */
  readonly latestLesson: {
    readonly lessonId: string
    readonly title: string
    readonly whatWentWell: string
    readonly whatToWorkOn: string
  } | null
  /** Topics marked Next or Needs work (one student's when given). */
  readonly focusTopics: ReadonlyArray<{ readonly id: string; readonly title: string; readonly status: 'next' | 'needs_work' }>
}

export interface HomeworkSubmissionFileRef {
  readonly fileKey: string
  readonly contentType: string | null
  readonly sizeBytes: number | null
}

export interface HomeworkFeedbackRecord {
  readonly homeworkId: string
  readonly submissionId: string
  readonly schoolId: string
  readonly courseId: string
  readonly title: string
  readonly instructions: string | null
  readonly linkedTopicTitles: readonly string[]
  readonly studentFirstName: string | null
  readonly typedAnswer: string | null
  readonly files: readonly HomeworkSubmissionFileRef[]
}

export type PrivateImageBytesReader = (
  fileKey: string,
  schoolId: string,
) => Promise<Uint8Array>

export interface HomeworkDataSource {
  authorizeLessonForHomework(actor: KaviActor, lessonId: string): Promise<HomeworkLessonContext>
  authorizeCourseForHomework(actor: KaviActor, courseId: string, studentId?: string): Promise<HomeworkCourseContext>
  authorizeSubmissionForFeedback(
    actor: KaviActor,
    homeworkId: string,
    submissionId: string,
  ): Promise<HomeworkFeedbackRecord>
  readSubmissionFileBytes(fileKey: string, schoolId: string): Promise<Uint8Array>
}

function isCandidateVisionContentType(contentType: string | null): boolean {
  if (!contentType) return true
  const lower = contentType.toLowerCase().trim()
  return (
    lower === 'image/jpeg' ||
    lower === 'image/jpg' ||
    lower === 'image/png' ||
    lower === 'image/webp' ||
    lower === 'image/gif'
  )
}

/**
 * 8. Homework suggestion (`10 HW-01`, from `08 SM-02`).
 * Privacy invariant: NEVER reads `lesson_notes` or `student_notes`.
 */
export function createHomeworkSuggestionContextBuilder(
  dataSource: HomeworkDataSource,
  store: KaviStore,
): KaviContextBuilder<'homework_suggestion'> {
  return async ({ actor, input }): Promise<ContextBuildResult> => {
    const typed: HomeworkSuggestionInput = input
    if (typed.course_id) {
      const course = await dataSource.authorizeCourseForHomework(actor, typed.course_id, typed.student_id)
      const brief = typed.brief?.trim() || null
      if (!course.latestLesson && course.focusTopics.length === 0 && course.courseTopics.length === 0 && countWords(brief ?? '') < 3) {
        return { kind: 'not_enough', relatedType: 'course', relatedId: course.courseId, reason_code: 'no_summary_or_topic_context' }
      }
      const allowedTopicIds = course.courseTopics.map((t) => t.id)
      return {
        kind: 'ready',
        relatedType: 'course',
        relatedId: course.courseId,
        promptContext: {
          course_name: course.courseName,
          lesson_topic: course.latestLesson?.title ?? null,
          allowed_topic_ids: allowedTopicIds,
          course_topics: course.courseTopics,
          focus_topics: course.focusTopics,
          what_went_well: course.latestLesson?.whatWentWell ?? null,
          what_to_work_on: course.latestLesson?.whatToWorkOn ?? null,
          tutor_brief: brief,
        },
        fixtureHints: {
          courseId: course.courseId,
          topicIds: allowedTopicIds.length > 0 ? allowedTopicIds : undefined,
        },
      }
    }
    const lesson = await dataSource.authorizeLessonForHomework(actor, typed.lesson_id ?? '')

    let summaryContext: { whatWentWell: string; whatToWorkOn: string } | null =
      lesson.completedSummary

    if (typed.summary_draft_id) {
      const draftRow = await store.getDraft(actor.schoolId, typed.summary_draft_id)
      if (
        !draftRow ||
        draftRow.related_type !== 'lesson' ||
        draftRow.related_id !== lesson.lessonId
      ) {
        throw new KaviAccessError(404, 'NOT_FOUND', 'Summary draft not found for this lesson.')
      }
      const parsedOut = draftRow.output as Partial<LessonSummaryDraft> | null
      if (
        typeof parsedOut?.what_went_well === 'string' &&
        typeof parsedOut?.what_to_work_on === 'string'
      ) {
        summaryContext = {
          whatWentWell: parsedOut.what_went_well,
          whatToWorkOn: parsedOut.what_to_work_on,
        }
      }
    }

    if (
      !summaryContext &&
      lesson.courseTopics.length === 0 &&
      countWords(lesson.lessonTopic) <= 1
    ) {
      return {
        kind: 'not_enough',
        relatedType: 'lesson',
        relatedId: lesson.lessonId,
        reason_code: 'no_summary_or_topic_context',
      }
    }

    const allowedTopicIds = lesson.courseTopics.map((t) => t.id)

    return {
      kind: 'ready',
      relatedType: 'lesson',
      relatedId: lesson.lessonId,
      promptContext: {
        lesson_id: lesson.lessonId,
        lesson_topic: lesson.lessonTopic,
        allowed_topic_ids: allowedTopicIds,
        course_topics: lesson.courseTopics,
        what_went_well: summaryContext?.whatWentWell ?? null,
        what_to_work_on: summaryContext?.whatToWorkOn ?? null,
      },
      fixtureHints: {
        lessonId: lesson.lessonId,
        courseId: lesson.courseId ?? undefined,
        topicIds: allowedTopicIds.length > 0 ? allowedTopicIds : undefined,
      },
    }
  }
}

/**
 * 9. Homework feedback draft (`10 HW-05`).
 *
 * Safety & privacy invariants (`00 §16`, `10 HW-05`, `12 CFG-K`, `DM-25`):
 * - Gated by `CFG-K.read_handed_in_work` in `KaviService`.
 * - Reads ONLY this student's typed answer and validated image attachments (inline base64,
 *   magic-byte verified, <= 10 images, <= 10 MB each).
 * - NEVER reads `student_notes`, `lesson_notes`, or other students' submissions.
 * - Output schema strictly forbids numerical marks/scores or topic status outcomes.
 */
export function createHomeworkFeedbackContextBuilder(
  dataSource: HomeworkDataSource,
): KaviContextBuilder<'homework_feedback'> {
  return async ({ actor, input }): Promise<ContextBuildResult> => {
    const typed: HomeworkFeedbackInput = input
    const record = await dataSource.authorizeSubmissionForFeedback(
      actor,
      typed.homework_id,
      typed.submission_id,
    )

    const visionImages: KaviVisionImage[] = []
    for (const fileRef of record.files.slice(0, MAX_HOMEWORK_IMAGES)) {
      if (!isCandidateVisionContentType(fileRef.contentType)) continue
      if (fileRef.sizeBytes !== null && fileRef.sizeBytes > MAX_HOMEWORK_IMAGE_BYTES) continue

      const bytes = await dataSource.readSubmissionFileBytes(fileRef.fileKey, actor.schoolId)
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_HOMEWORK_IMAGE_BYTES) continue

      const base64Data = Buffer.from(bytes).toString('base64')
      const detectedMediaType = detectVisionMediaTypeFromBase64(base64Data)
      if (!detectedMediaType) continue

      visionImages.push({
        mediaType: detectedMediaType,
        base64Data,
      })
    }

    const enough = checkHomeworkSubmissionEnough({
      typedAnswer: record.typedAnswer,
      imageCount: visionImages.length,
    })
    if (!enough.ok) {
      return {
        kind: 'not_enough',
        relatedType: 'submission',
        relatedId: record.submissionId,
        reason_code: enough.reason_code,
      }
    }

    return {
      kind: 'ready',
      relatedType: 'submission',
      relatedId: record.submissionId,
      images: visionImages,
      promptContext: {
        homework_id: record.homeworkId,
        submission_id: record.submissionId,
        homework_title: record.title,
        homework_instructions: record.instructions,
        linked_topics: record.linkedTopicTitles,
        student_first_name: record.studentFirstName,
        typed_answer: record.typedAnswer?.trim() || null,
        attached_image_count: visionImages.length,
      },
      fixtureHints: {
        courseId: record.courseId,
      },
    }
  }
}

export class InMemoryHomeworkDataSource implements HomeworkDataSource {
  private readonly lessons = new Map<string, HomeworkLessonContext>()
  private readonly courses = new Map<string, HomeworkCourseContext>()
  private readonly submissions = new Map<string, HomeworkFeedbackRecord>()
  private readonly courseTutors = new Set<string>()
  private readonly storedFiles = new Map<string, Uint8Array>()

  seedLesson(lesson: HomeworkLessonContext, assignedTutorIds: readonly string[] = []): void {
    this.lessons.set(`${lesson.schoolId}:${lesson.lessonId}`, lesson)
    if (lesson.courseId) {
      for (const tid of assignedTutorIds) {
        this.courseTutors.add(`${lesson.schoolId}:${lesson.courseId}:${tid}`)
      }
    }
  }

  seedCourse(course: HomeworkCourseContext, assignedTutorIds: readonly string[] = []): void {
    this.courses.set(`${course.schoolId}:${course.courseId}`, course)
    for (const tid of assignedTutorIds) this.courseTutors.add(`${course.schoolId}:${course.courseId}:${tid}`)
  }

  async authorizeCourseForHomework(actor: KaviActor, courseId: string): Promise<HomeworkCourseContext> {
    const course = this.courses.get(`${actor.schoolId}:${courseId}`)
    if (!course) throw new KaviAccessError(404, 'NOT_FOUND', 'Course not found.')
    if (actor.role === 'tutor' && !this.courseTutors.has(`${actor.schoolId}:${courseId}:${actor.personId}`)) {
      throw new KaviAccessError(403, 'FORBIDDEN', 'You cannot set homework for this course.')
    }
    return course
  }

  seedSubmission(
    record: HomeworkFeedbackRecord,
    assignedTutorIds: readonly string[] = [],
  ): void {
    this.submissions.set(
      `${record.schoolId}:${record.homeworkId}:${record.submissionId}`,
      record,
    )
    for (const tid of assignedTutorIds) {
      this.courseTutors.add(`${record.schoolId}:${record.courseId}:${tid}`)
    }
  }

  seedFileBytes(schoolId: string, fileKey: string, bytes: Uint8Array): void {
    this.storedFiles.set(`${schoolId}:${fileKey}`, bytes)
  }

  async authorizeLessonForHomework(
    actor: KaviActor,
    lessonId: string,
  ): Promise<HomeworkLessonContext> {
    const lesson = this.lessons.get(`${actor.schoolId}:${lessonId}`)
    if (!lesson) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Lesson not found.')
    }
    if (actor.role === 'tutor') {
      const ok =
        lesson.tutorId === actor.personId ||
        (lesson.courseId !== null &&
          this.courseTutors.has(`${actor.schoolId}:${lesson.courseId}:${actor.personId}`))
      if (!ok) {
        throw new KaviAccessError(403, 'FORBIDDEN', 'You cannot set homework for this lesson.')
      }
    }
    return lesson
  }

  async authorizeSubmissionForFeedback(
    actor: KaviActor,
    homeworkId: string,
    submissionId: string,
  ): Promise<HomeworkFeedbackRecord> {
    const sub = this.submissions.get(`${actor.schoolId}:${homeworkId}:${submissionId}`)
    if (!sub) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Submission not found.')
    }
    // 10 Permissions & 00 §14c: agency admins mark any course in their agency;
    // agency tutors mark only their assigned courses.
    if (
      actor.role === 'tutor' &&
      !this.courseTutors.has(`${actor.schoolId}:${sub.courseId}:${actor.personId}`)
    ) {
      throw new KaviAccessError(403, 'FORBIDDEN', 'You cannot mark homework for this course.')
    }
    return sub
  }

  async readSubmissionFileBytes(fileKey: string, schoolId: string): Promise<Uint8Array> {
    const bytes = this.storedFiles.get(`${schoolId}:${fileKey}`)
    if (!bytes) {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Submitted file could not be read.')
    }
    return bytes
  }
}

export class SupabaseHomeworkDataSource implements HomeworkDataSource {
  private readonly db: SupabaseClient<any>
  private readonly readPrivateBytes: PrivateImageBytesReader

  constructor(
    client: SupabaseClient<any>,
    readBytesImpl: PrivateImageBytesReader = readPrivateObject,
  ) {
    this.db = client
    this.readPrivateBytes = readBytesImpl
  }

  private async assertTutorAssigned(schoolId: string, courseId: string, tutorId: string) {
    const { data: rows, error } = await this.db
      .from('tutor_course_assignments')
      .select('*')
      .eq('school_id', schoolId)
      .eq('course_id', courseId)
      .eq('tutor_id', tutorId)
    if (error) throw new Error(`Failed to verify tutor assignment (${error.code ?? 'db_error'})`)
    const active = (Array.isArray(rows) ? rows : []).some(
      (r) => r.ended_at === undefined || r.ended_at === null,
    )
    if (!active) {
      throw new KaviAccessError(403, 'FORBIDDEN', 'You cannot access homework for this course.')
    }
  }

  private async loadCourseTopics(schoolId: string, courseId: string): Promise<Array<{ id: string; title: string }>> {
    const { data: plan } = await this.db
      .from('course_plans')
      .select('id')
      .eq('school_id', schoolId)
      .eq('course_id', courseId)
      .neq('status', 'archived')
      .maybeSingle()
    if (!plan) return []
    const { data: mods } = await this.db.from('plan_modules').select('id').eq('school_id', schoolId).eq('plan_id', plan.id)
    const modIds = (Array.isArray(mods) ? mods : []).map((m) => m.id)
    if (modIds.length === 0) return []
    const { data: topicsRaw } = await this.db.from('plan_topics').select('id, title').eq('school_id', schoolId).in('module_id', modIds)
    return (Array.isArray(topicsRaw) ? topicsRaw : []).map((t: any) => ({ id: String(t.id), title: String(t.title ?? '') }))
  }

  async authorizeCourseForHomework(actor: KaviActor, courseId: string, studentId?: string): Promise<HomeworkCourseContext> {
    const { data: course, error } = await this.db
      .from('courses').select('id, name').eq('school_id', actor.schoolId).eq('id', courseId).maybeSingle()
    if (error) throw new Error(`Failed to load course (${error.code ?? 'db_error'})`)
    if (!course) throw new KaviAccessError(404, 'NOT_FOUND', 'Course not found.')
    if (actor.role === 'tutor') await this.assertTutorAssigned(actor.schoolId, courseId, actor.personId)

    const courseTopics = await this.loadCourseTopics(actor.schoolId, courseId)
    const titleById = new Map(courseTopics.map((t) => [t.id, t.title]))

    // Latest completed summary of the course. Never lesson notes or student notes (00 section 16).
    const { data: summaries } = await this.db
      .from('lesson_summaries')
      .select('lesson_id, went_well, work_on, completed_at')
      .eq('school_id', actor.schoolId)
      .eq('course_id', courseId)
      .eq('status', 'complete')
      .order('completed_at', { ascending: false })
      .limit(1)
    const summary = Array.isArray(summaries) ? summaries[0] : null
    let latestLesson: HomeworkCourseContext['latestLesson'] = null
    if (summary && typeof summary.went_well === 'string' && typeof summary.work_on === 'string') {
      const { data: lesson } = await this.db.from('live_classes').select('*')
        .eq('school_id', actor.schoolId).eq('id', summary.lesson_id).maybeSingle()
      latestLesson = {
        lessonId: String(summary.lesson_id),
        title: String(lesson?.title ?? lesson?.topic ?? ''),
        whatWentWell: summary.went_well,
        whatToWorkOn: summary.work_on,
      }
    }

    let statusQuery = this.db.from('topic_statuses').select('topic_id, status')
      .eq('school_id', actor.schoolId).eq('course_id', courseId).in('status', ['next', 'needs_work'])
    if (studentId) statusQuery = statusQuery.eq('student_id', studentId)
    const { data: statuses } = await statusQuery.limit(60)
    const seen = new Map<string, 'next' | 'needs_work'>()
    for (const row of Array.isArray(statuses) ? statuses : []) {
      const id = String(row.topic_id)
      if (!titleById.has(id)) continue
      // Needs work outranks Next when students differ.
      if (seen.get(id) !== 'needs_work') seen.set(id, row.status === 'needs_work' ? 'needs_work' : 'next')
    }
    const focusTopics = [...seen.entries()].slice(0, 12).map(([id, status]) => ({ id, title: titleById.get(id) ?? '', status }))

    return { courseId, schoolId: actor.schoolId, courseName: String(course.name ?? ''), courseTopics, latestLesson, focusTopics }
  }

  async authorizeLessonForHomework(
    actor: KaviActor,
    lessonId: string,
  ): Promise<HomeworkLessonContext> {
    const { data: lesson, error } = await this.db
      .from('live_classes')
      .select('*')
      .eq('school_id', actor.schoolId)
      .eq('id', lessonId)
      .maybeSingle()

    if (error) throw new Error(`Failed to load lesson (${error.code ?? 'db_error'})`)
    if (!lesson) throw new KaviAccessError(404, 'NOT_FOUND', 'Lesson not found.')

    const courseId = typeof lesson.course_id === 'string' ? lesson.course_id : null
    if (actor.role === 'tutor' && lesson.tutor_id !== actor.personId) {
      if (!courseId) {
        throw new KaviAccessError(403, 'FORBIDDEN', 'You cannot set homework for this lesson.')
      }
      await this.assertTutorAssigned(actor.schoolId, courseId, actor.personId)
    }

    const courseTopics = courseId ? await this.loadCourseTopics(actor.schoolId, courseId) : []

    const { data: summary } = await this.db
      .from('lesson_summaries')
      .select('went_well, work_on')
      .eq('school_id', actor.schoolId)
      .eq('lesson_id', lessonId)
      .eq('status', 'complete')
      .maybeSingle()

    return {
      lessonId: String(lesson.id),
      schoolId: actor.schoolId,
      courseId,
      tutorId: typeof lesson.tutor_id === 'string' ? lesson.tutor_id : null,
      lessonTopic: String(lesson.title ?? lesson.topic ?? ''),
      courseTopics,
      completedSummary:
        typeof summary?.went_well === 'string' &&
        typeof summary?.work_on === 'string'
          ? {
              whatWentWell: summary.went_well,
              whatToWorkOn: summary.work_on,
            }
          : null,
    }
  }

  async authorizeSubmissionForFeedback(
    actor: KaviActor,
    homeworkId: string,
    submissionId: string,
  ): Promise<HomeworkFeedbackRecord> {
    const [{ data: homework, error: hwErr }, { data: submission, error: subErr }] =
      await Promise.all([
        this.db
          .from('assignments')
          .select('*')
          .eq('school_id', actor.schoolId)
          .eq('id', homeworkId)
          .maybeSingle(),
        this.db
          .from('submissions')
          .select('*')
          .eq('school_id', actor.schoolId)
          .eq('assignment_id', homeworkId)
          .eq('id', submissionId)
          .maybeSingle(),
      ])

    if (hwErr || subErr) {
      throw new Error('Failed to load homework submission.')
    }
    if (!homework || !submission || typeof homework.course_id !== 'string') {
      throw new KaviAccessError(404, 'NOT_FOUND', 'Submission not found.')
    }

    if (actor.role === 'tutor') {
      await this.assertTutorAssigned(actor.schoolId, homework.course_id, actor.personId)
    }

    let studentFirstName: string | null = null
    if (typeof submission.student_id === 'string') {
      // Select ONLY first_name — never email, phone, or student_notes (DM-25)
      const { data: profile } = await this.db
        .from('user_profiles')
        .select('first_name')
        .eq('id', submission.student_id)
        .maybeSingle()
      if (typeof profile?.first_name === 'string' && profile.first_name.trim()) {
        studentFirstName = profile.first_name.trim()
      }
    }

    const files: HomeworkSubmissionFileRef[] = []
    const { data: subFiles } = await this.db
      .from('submission_files')
      .select('file_key, content_type, size_bytes')
      .eq('school_id', actor.schoolId)
      .eq('submission_id', submissionId)
      .order('position', { ascending: true })

    if (Array.isArray(subFiles) && subFiles.length > 0) {
      for (const f of subFiles) {
        if (typeof f?.file_key === 'string' && f.file_key.trim()) {
          files.push({
            fileKey: f.file_key.trim(),
            contentType: typeof f.content_type === 'string' ? f.content_type : null,
            sizeBytes: typeof f.size_bytes === 'number' ? f.size_bytes : null,
          })
        }
      }
    } else if (Array.isArray(submission.files)) {
      for (const f of submission.files) {
        if (typeof f?.file_key === 'string' && f.file_key.trim()) {
          files.push({
            fileKey: f.file_key.trim(),
            contentType: typeof f.file_type === 'string' ? f.file_type : null,
            sizeBytes: typeof f.file_size_bytes === 'number' ? f.file_size_bytes : null,
          })
        }
      }
    } else if (typeof submission.file_key === 'string' && submission.file_key.trim()) {
      files.push({
        fileKey: submission.file_key.trim(),
        contentType: typeof submission.file_type === 'string' ? submission.file_type : null,
        sizeBytes:
          typeof submission.file_size_bytes === 'number' ? submission.file_size_bytes : null,
      })
    }

    let linkedTopicTitles: string[] = Array.isArray(homework.linked_topic_titles)
      ? homework.linked_topic_titles.filter((v: unknown): v is string => typeof v === 'string')
      : []
    if (linkedTopicTitles.length === 0 && Array.isArray(homework.topic_ids) && homework.topic_ids.length > 0) {
      const topicIds = homework.topic_ids.filter((v: unknown): v is string => typeof v === 'string')
      if (topicIds.length > 0) {
        const { data: topicRows } = await this.db
          .from('plan_topics')
          .select('id, title')
          .eq('school_id', actor.schoolId)
          .in('id', topicIds)
        linkedTopicTitles = (Array.isArray(topicRows) ? topicRows : [])
          .map((t: any) => (typeof t?.title === 'string' ? t.title.trim() : ''))
          .filter((title) => title.length > 0)
      }
    }

    const typedAnswer =
      typeof submission.answer_text === 'string'
        ? submission.answer_text
        : typeof submission.typed_answer === 'string'
          ? submission.typed_answer
          : typeof submission.text_answer === 'string'
            ? submission.text_answer
            : null

    return {
      homeworkId: String(homework.id),
      submissionId: String(submission.id),
      schoolId: actor.schoolId,
      courseId: homework.course_id,
      title: String(homework.title ?? ''),
      instructions:
        typeof homework.instructions === 'string'
          ? homework.instructions
          : typeof homework.description === 'string'
            ? homework.description
            : null,
      linkedTopicTitles,
      studentFirstName,
      typedAnswer,
      files,
    }
  }

  async readSubmissionFileBytes(fileKey: string, schoolId: string): Promise<Uint8Array> {
    return this.readPrivateBytes(fileKey, schoolId)
  }
}
