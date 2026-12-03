import type { SupabaseClient } from '@supabase/supabase-js'
import { type DurableJobStore, durableJobStore } from '../../jobs/durable-jobs'
import { enqueueObjectDeletion } from '../../jobs/storage-cleanup'
import { KAVI_PRICE_TABLE_DATE } from '../pricing'
import type { KaviStore } from '../store'

export type LegacyRecapStatus = 'pending' | 'generating' | 'draft' | 'published' | 'failed'

export interface LegacyRecapCandidate {
  readonly recapId: string
  readonly schoolId: string
  readonly lessonId: string
  readonly courseId: string | null
  readonly tutorId: string | null
  readonly status: LegacyRecapStatus
  readonly draftBody: string | null
  readonly publishedBody: string | null
  readonly rawTranscriptKey: string | null
  readonly approvedBy: string | null
  readonly publishedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
  readonly recordingId: string | null
  readonly recordingDeleteAfter: string | null
  /** True ONLY when >= 1 student was on the lesson AND every student consented (`00 §14d`, `20 DM-29`). */
  readonly allStudentsConsented: boolean
}

export type Dm29SummaryDisposition =
  | {
      readonly kind: 'create_completed_summary'
      /** Exact published text preserved verbatim; never rewritten by Kavi (`20 DM-29`). */
      readonly earlierSummary: string
      readonly completedBy: string | null
      readonly completedAt: string
      readonly nextLessonStatus: 'complete'
    }
  | {
      readonly kind: 'create_expired_kavi_draft'
      readonly legacyDraftBody: string
      readonly nextLessonStatus: 'awaiting_summary'
    }
  | {
      readonly kind: 'keep_lesson_status_only'
      readonly nextLessonStatus: null
    }

export type Dm29TranscriptDisposition =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'migrate_to_lesson_transcript'
      readonly recordingId: string
      readonly storageKey: string
      readonly deleteAfter: string | null
    }
  | {
      readonly kind: 'delete_unconsented_r2_object'
      readonly storageKey: string
    }

export interface Dm29Classification {
  readonly summary: Dm29SummaryDisposition
  readonly transcript: Dm29TranscriptDisposition
}

/**
 * Pure `20 DM-29` rule classifier for folding a legacy `live_class_recaps` row:
 * - `published_body` present -> completed lesson summary (`earlier_summary` verbatim, lesson `complete`, never rewritten by Kavi).
 * - `draft` or `generating` -> `kavi_drafts` (`status = 'expired'`) + lesson `awaiting_summary`.
 * - `failed` or `pending` -> keep lesson status only.
 * - `raw_transcript_key` -> `lesson_transcripts` ONLY when every student on the lesson consented; otherwise delete the private R2 transcript object.
 */
export function classifyLegacyRecapForDm29(row: LegacyRecapCandidate): Dm29Classification {
  const trimmedPublished = row.publishedBody?.trim() ?? ''

  let summary: Dm29SummaryDisposition
  if (trimmedPublished.length > 0) {
    summary = {
      kind: 'create_completed_summary',
      earlierSummary: trimmedPublished,
      completedBy: row.approvedBy ?? row.tutorId,
      completedAt: row.publishedAt ?? row.updatedAt,
      nextLessonStatus: 'complete',
    }
  } else if (row.status === 'draft' || row.status === 'generating') {
    summary = {
      kind: 'create_expired_kavi_draft',
      legacyDraftBody: row.draftBody ?? '',
      nextLessonStatus: 'awaiting_summary',
    }
  } else {
    summary = {
      kind: 'keep_lesson_status_only',
      nextLessonStatus: null,
    }
  }

  let transcript: Dm29TranscriptDisposition = { kind: 'none' }
  const trimmedKey = row.rawTranscriptKey?.trim() ?? ''
  if (trimmedKey.length > 0) {
    if (row.allStudentsConsented && row.recordingId) {
      transcript = {
        kind: 'migrate_to_lesson_transcript',
        recordingId: row.recordingId,
        storageKey: trimmedKey,
        deleteAfter: row.recordingDeleteAfter,
      }
    } else {
      transcript = {
        kind: 'delete_unconsented_r2_object',
        storageKey: trimmedKey,
      }
    }
  }

  return { summary, transcript }
}

export interface MigratedEarlierSummaryRecord {
  readonly schoolId: string
  readonly lessonId: string
  readonly courseId: string | null
  readonly earlierSummary: string
  readonly completedBy: string | null
  readonly completedAt: string
}

export interface LegacyRecapMigrationDataSource {
  listRecapsForSchool(schoolId: string): Promise<LegacyRecapCandidate[]>
  upsertCompletedEarlierSummary(record: MigratedEarlierSummaryRecord): Promise<void>
  updateLessonStatusFromRecap(
    schoolId: string,
    lessonId: string,
    status: 'complete' | 'awaiting_summary',
  ): Promise<void>
  deleteUnconsentedTranscriptObject(schoolId: string, storageKey: string): Promise<void>
}

export interface ReconcileLegacyRecapsResult {
  readonly processed: number
  readonly completedSummariesCreated: number
  readonly expiredDraftsCreated: number
  readonly statusOnlySkipped: number
  readonly transcriptsMigrated: number
  readonly unconsentedTranscriptsDeleted: number
}

/**
 * Reconciles `live_class_recaps` rows for a school into `lesson_summaries`,
 * `kavi_drafts` (`expired`), `lesson_transcripts`, and R2 object deletions (`20 DM-29`).
 */
export async function reconcileLegacyRecapsForSchool(
  schoolId: string,
  deps: {
    store: KaviStore
    dataSource: LegacyRecapMigrationDataSource
  },
): Promise<ReconcileLegacyRecapsResult> {
  const candidates = await deps.dataSource.listRecapsForSchool(schoolId)

  let completedSummariesCreated = 0
  let expiredDraftsCreated = 0
  let statusOnlySkipped = 0
  let transcriptsMigrated = 0
  let unconsentedTranscriptsDeleted = 0

  for (const row of candidates) {
    if (row.schoolId !== schoolId) continue
    const plan = classifyLegacyRecapForDm29(row)

    let migratedTranscriptId: string | null = null
    if (plan.transcript.kind === 'migrate_to_lesson_transcript') {
      const savedTranscript = await deps.store.upsertLessonTranscript({
        school_id: schoolId,
        lesson_id: row.lessonId,
        recording_id: plan.transcript.recordingId,
        recording_version: 1,
        storage_key: plan.transcript.storageKey,
        provider: 'deepgram',
        model: 'nova-3',
        language: 'en',
        status: 'ready',
        delete_after: plan.transcript.deleteAfter,
        ready_at: row.updatedAt,
      })
      migratedTranscriptId = savedTranscript.id
      transcriptsMigrated += 1
    } else if (plan.transcript.kind === 'delete_unconsented_r2_object') {
      await deps.dataSource.deleteUnconsentedTranscriptObject(schoolId, plan.transcript.storageKey)
      unconsentedTranscriptsDeleted += 1
    }

    if (plan.summary.kind === 'create_completed_summary') {
      await deps.dataSource.upsertCompletedEarlierSummary({
        schoolId,
        lessonId: row.lessonId,
        courseId: row.courseId,
        earlierSummary: plan.summary.earlierSummary,
        completedBy: plan.summary.completedBy,
        completedAt: plan.summary.completedAt,
      })
      await deps.dataSource.updateLessonStatusFromRecap(schoolId, row.lessonId, 'complete')
      completedSummariesCreated += 1
    } else if (plan.summary.kind === 'create_expired_kavi_draft') {
      const auditReq = await deps.store.createRequest({
        school_id: schoolId,
        requested_by: null,
        feature: 'summary_from_recording',
        route_kind: 'job',
        read_lesson_notes: false,
        template_id: 'legacy_live_class_recap',
        template_version: 1,
        provider: 'legacy',
        model: 'legacy_recap',
        related_type: 'lesson',
        related_id: row.lessonId,
        status: 'cancelled',
        price_table_date: KAVI_PRICE_TABLE_DATE,
        started_at: row.createdAt,
      })
      await deps.store.completeRequest({
        school_id: schoolId,
        id: auditReq.id,
        status: 'cancelled',
        failure_code: 'legacy_recap_expired_dm29',
        finished_at: row.updatedAt,
      })
      await deps.store.createDraft({
        school_id: schoolId,
        request_id: auditReq.id,
        feature: 'summary_from_recording',
        related_type: 'lesson',
        related_id: row.lessonId,
        recording_version: 1,
        transcript_id: migratedTranscriptId,
        output: { legacy_draft_body: plan.summary.legacyDraftBody },
        status: 'expired',
        created_at: row.createdAt,
      })
      await deps.dataSource.updateLessonStatusFromRecap(schoolId, row.lessonId, 'awaiting_summary')
      expiredDraftsCreated += 1
    } else {
      statusOnlySkipped += 1
    }
  }

  return {
    processed: candidates.length,
    completedSummariesCreated,
    expiredDraftsCreated,
    statusOnlySkipped,
    transcriptsMigrated,
    unconsentedTranscriptsDeleted,
  }
}

export class InMemoryLegacyRecapMigrationDataSource implements LegacyRecapMigrationDataSource {
  private readonly recaps: LegacyRecapCandidate[] = []
  readonly earlierSummaries = new Map<string, MigratedEarlierSummaryRecord>()
  readonly lessonStatuses = new Map<string, 'complete' | 'awaiting_summary'>()
  readonly deletedTranscriptKeys: Array<{ schoolId: string; storageKey: string }> = []

  seedRecap(row: LegacyRecapCandidate): void {
    this.recaps.push(row)
  }

  async listRecapsForSchool(schoolId: string): Promise<LegacyRecapCandidate[]> {
    return this.recaps.filter((r) => r.schoolId === schoolId)
  }

  async upsertCompletedEarlierSummary(record: MigratedEarlierSummaryRecord): Promise<void> {
    this.earlierSummaries.set(`${record.schoolId}:${record.lessonId}`, record)
  }

  async updateLessonStatusFromRecap(
    schoolId: string,
    lessonId: string,
    status: 'complete' | 'awaiting_summary',
  ): Promise<void> {
    this.lessonStatuses.set(`${schoolId}:${lessonId}`, status)
  }

  async deleteUnconsentedTranscriptObject(schoolId: string, storageKey: string): Promise<void> {
    this.deletedTranscriptKeys.push({ schoolId, storageKey })
  }
}

export class SupabaseLegacyRecapMigrationDataSource implements LegacyRecapMigrationDataSource {
  private readonly db: SupabaseClient<any>
  private readonly jobStore: DurableJobStore

  constructor(client: SupabaseClient<any>, jobStore: DurableJobStore = durableJobStore) {
    this.db = client
    this.jobStore = jobStore
  }

  async listRecapsForSchool(schoolId: string): Promise<LegacyRecapCandidate[]> {
    const { data: rows, error } = await this.db
      .from('live_class_recaps')
      .select(
        'id, school_id, live_class_id, course_id, tutor_id, status, draft_body, published_body, raw_transcript_key, approved_by, published_at, created_at, updated_at',
      )
      .eq('school_id', schoolId)
    if (error) {
      throw new Error(`Failed to list live_class_recaps (${error.code ?? 'db_error'})`)
    }

    const candidates: LegacyRecapCandidate[] = []
    for (const row of Array.isArray(rows) ? rows : []) {
      const lessonId = String(row.live_class_id)
      const courseId = typeof row.course_id === 'string' ? row.course_id : null

      const [{ data: rec }, { data: lessonRow }] = await Promise.all([
        this.db
          .from('live_class_recordings')
          .select('id, delete_after')
          .eq('live_class_id', lessonId)
          .maybeSingle(),
        this.db
          .from('live_classes')
          .select('students_managed')
          .eq('school_id', schoolId)
          .eq('id', lessonId)
          .maybeSingle(),
      ])

      let studentIds: string[] = []
      if (lessonRow?.students_managed) {
        const { data: lessonStudents } = await this.db
          .from('lesson_students')
          .select('student_id')
          .eq('school_id', schoolId)
          .eq('lesson_id', lessonId)
          .is('removed_at', null)
        studentIds = (Array.isArray(lessonStudents) ? lessonStudents : [])
          .map((r: any) => r?.student_id)
          .filter((v): v is string => typeof v === 'string')
      } else if (courseId) {
        const { data: enrolments } = await this.db
          .from('enrolments')
          .select('student_id')
          .eq('school_id', schoolId)
          .eq('course_id', courseId)
        studentIds = (Array.isArray(enrolments) ? enrolments : [])
          .map((r: any) => r?.student_id)
          .filter((v): v is string => typeof v === 'string')
      }

      const uniqueStudents = Array.from(new Set(studentIds))
      let allStudentsConsented = false
      if (uniqueStudents.length > 0) {
        const { data: consents } = await this.db
          .from('student_details')
          .select('student_id, recording_consent')
          .eq('school_id', schoolId)
          .in('student_id', uniqueStudents)
        const consentedSet = new Set(
          (Array.isArray(consents) ? consents : [])
            .filter(
              (c: any) => c?.recording_consent === true && typeof c?.student_id === 'string',
            )
            .map((c: any) => String(c.student_id)),
        )
        allStudentsConsented = uniqueStudents.every((sid) => consentedSet.has(sid))
      }

      candidates.push({
        recapId: String(row.id),
        schoolId,
        lessonId,
        courseId,
        tutorId: typeof row.tutor_id === 'string' ? row.tutor_id : null,
        status: (row.status as LegacyRecapStatus) ?? 'pending',
        draftBody: typeof row.draft_body === 'string' ? row.draft_body : null,
        publishedBody: typeof row.published_body === 'string' ? row.published_body : null,
        rawTranscriptKey: typeof row.raw_transcript_key === 'string' ? row.raw_transcript_key : null,
        approvedBy: typeof row.approved_by === 'string' ? row.approved_by : null,
        publishedAt: typeof row.published_at === 'string' ? row.published_at : null,
        createdAt: String(row.created_at ?? new Date().toISOString()),
        updatedAt: String(row.updated_at ?? new Date().toISOString()),
        recordingId: rec?.id ? String(rec.id) : null,
        recordingDeleteAfter: typeof rec?.delete_after === 'string' ? rec.delete_after : null,
        allStudentsConsented,
      })
    }

    return candidates
  }

  async upsertCompletedEarlierSummary(record: MigratedEarlierSummaryRecord): Promise<void> {
    const { error } = await this.db.from('lesson_summaries').upsert(
      {
        school_id: record.schoolId,
        lesson_id: record.lessonId,
        course_id: record.courseId,
        earlier_summary: record.earlierSummary,
        status: 'complete',
        kavi_draft_used: false,
        completed_by: record.completedBy,
        completed_at: record.completedAt,
        updated_at: record.completedAt,
      },
      { onConflict: 'school_id,lesson_id' },
    )
    if (error) {
      throw new Error(`Failed to upsert migrated earlier_summary (${error.code ?? 'db_error'})`)
    }
  }

  async updateLessonStatusFromRecap(
    schoolId: string,
    lessonId: string,
    status: 'complete' | 'awaiting_summary',
  ): Promise<void> {
    // live_classes_status_check allows ('scheduled','starting','ready','live','ending','completed','interrupted','cancelled').
    // Both completed summaries and lessons awaiting summary stay 'completed' on live_classes.
    const dbStatus = status === 'complete' || status === 'awaiting_summary' ? 'completed' : 'completed'
    const { error } = await this.db
      .from('live_classes')
      .update({ status: dbStatus })
      .eq('school_id', schoolId)
      .eq('id', lessonId)
      .neq('status', 'cancelled')
    if (error) {
      throw new Error(`Failed to update lesson status for DM-29 (${error.code ?? 'db_error'})`)
    }
  }

  async deleteUnconsentedTranscriptObject(schoolId: string, storageKey: string): Promise<void> {
    await enqueueObjectDeletion(storageKey, schoolId, this.jobStore)
  }
}
