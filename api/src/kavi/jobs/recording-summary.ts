import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import {
  type DurableJob,
  type DurableJobHandlers,
  type DurableJobStore,
  durableJobStore,
  jobAccountId,
  runDurableJobs,
} from '../../jobs/durable-jobs'
import { enqueueObjectDeletion } from '../../jobs/storage-cleanup'
import { supabase } from '../../lib/supabase'
import type { NotificationDependencies } from '../../notifications/service'
import {
  assertPrivateFileKey,
  buildPrivateFileKey,
  createPresignedDownload,
  readPrivateObject,
  uploadPrivateObject,
} from '../../storage/r2'
import { type KaviRuntimeConfig, loadKaviConfig } from '../config'
import {
  KAVI_RECORDING_MIN_SECONDS,
  type KaviSummaryDraftJobPayload,
  type KaviTranscribeJobPayload,
  buildKaviSummaryDraftDedupeKey,
  buildKaviTranscribeDedupeKey,
  kaviSummaryDraftJobPayloadSchema,
  kaviTranscribeJobPayloadSchema,
} from '../contracts'
import { notifyKaviDraftReady } from '../notifier'
import type { FakeScenario, TranscriptUtterance } from '../providers/types'
import { KaviService } from '../service'
import { type KaviStore, SupabaseKaviStore } from '../store'
import { getTemplateForFeature } from '../templates'

export const KAVI_TRANSCRIBE_JOB = 'kavi_transcribe'
export const KAVI_SUMMARY_DRAFT_JOB = 'kavi_summary_draft'

/** `20 DM-24`: up to 3 attempts per job, 5 minutes (300s) apart. */
export const KAVI_RECORDING_JOB_MAX_ATTEMPTS = 3
export const KAVI_RECORDING_JOB_RETRY_SECONDS = 300
export const KAVI_RECORDING_JOB_LEASE_SECONDS = 360

const storedUtteranceSchema = z.strictObject({
  speaker: z.number().int().min(0),
  startSeconds: z.number().min(0),
  endSeconds: z.number().min(0),
  confidence: z.number().min(0).max(1),
  transcript: z.string(),
})

export const storedTranscriptObjectSchema = z.strictObject({
  schema_version: z.literal(1),
  school_id: z.uuid(),
  lesson_id: z.uuid(),
  recording_id: z.uuid(),
  recording_version: z.number().int().min(1),
  provider: z.string().min(1),
  model: z.string().min(1),
  language: z.string().min(1),
  duration_seconds: z.number().min(0),
  speaker_count: z.number().int().min(0),
  transcript: z.string(),
  utterances: z.array(storedUtteranceSchema),
  created_at: z.string().min(1),
})
export type StoredTranscriptObject = z.infer<typeof storedTranscriptObjectSchema>

/**
 * Snapshot read by `kavi_transcribe` and `kavi_summary_draft`.
 *
 * Structural privacy guarantee (`00 §16`, `20 DM-25`):
 * Neither `lesson_notes` nor `student_notes` exists on this record or is
 * queried by `RecordingSummaryDataSource`.
 */
export interface RecordingLessonSnapshot {
  readonly schoolId: string
  readonly lessonId: string
  readonly recordingId: string
  readonly currentRecordingVersion: number
  readonly lessonStatus: string
  readonly recordingStatus: string
  readonly audioStorageKey: string | null
  readonly audioContentType: string
  readonly durationSeconds: number
  readonly deleteAfter: string | null
  readonly allStudentsConsented: boolean
  readonly tutorId: string | null
  readonly courseId: string | null
  readonly lessonTopic: string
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

export interface RecordingSummaryDataSource {
  getRecordingSnapshot(
    schoolId: string,
    lessonId: string,
    recordingId: string,
  ): Promise<RecordingLessonSnapshot | null>

  openRecordingAudio(
    schoolId: string,
    storageKey: string,
  ): Promise<Uint8Array | ReadableStream<Uint8Array>>

  writeTranscriptObject(params: {
    schoolId: string
    lessonId: string
    recordingVersion: number
    payload: StoredTranscriptObject
  }): Promise<string>

  readTranscriptObject(
    schoolId: string,
    storageKey: string,
  ): Promise<StoredTranscriptObject>

  deleteTranscriptObject(schoolId: string, storageKey: string): Promise<void>

  cancelQueuedJobsByDedupePrefixes(
    schoolId: string,
    dedupePrefixes: readonly string[],
  ): Promise<number>
}

export const MAX_COMPACT_TRANSCRIPT_CHARS = 18_000
const TIMELINE_WINDOW_COUNT = 6
const PURE_FILLER_UTTERANCE_RE =
  /^(?:uh-huh|uh huh|mm-hmm|mm hmm|mhm|yeah|yep|yes|okay|ok|alright|all right|right|sure|got it|i see|thank you|thanks)[.!?,]*$/i

export function formatTimestampMmSs(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

/**
 * Compacts 45–90+ minute diarized transcripts for LLM summarisation:
 * 1. Drops standalone 1–2 word audio backchannels ("yeah", "uh-huh", "okay").
 * 2. Merges consecutive turns by the same speaker within 45s into one timestamped line.
 * 3. If total length still exceeds `maxChars` (~4,300 tokens), samples evenly across
 *    6 timeline windows from start to finish so 60–90 min classes never blow context/TPM
 *    limits and every phase of the lesson (opening, middle, wrap-up) stays represented.
 */
export function compactTranscriptForPrompt(
  transcriptObj: Pick<StoredTranscriptObject, 'transcript' | 'utterances'>,
  maxChars: number = MAX_COMPACT_TRANSCRIPT_CHARS,
): {
  lines: string[]
  rawChars: number
  compactedChars: number
  windowed: boolean
} {
  const rawChars =
    transcriptObj.transcript.length ||
    transcriptObj.utterances.reduce((sum, u) => sum + u.transcript.length, 0)

  if (transcriptObj.utterances.length === 0) {
    const plain = transcriptObj.transcript.trim()
    if (!plain) {
      return { lines: [], rawChars: 0, compactedChars: 0, windowed: false }
    }
    if (plain.length <= maxChars) {
      return { lines: [plain], rawChars, compactedChars: plain.length, windowed: false }
    }
    const perWindow = Math.floor(maxChars / TIMELINE_WINDOW_COUNT)
    const step = Math.floor(plain.length / TIMELINE_WINDOW_COUNT)
    const slices: string[] = []
    for (let w = 0; w < TIMELINE_WINDOW_COUNT; w++) {
      const start = w * step
      slices.push(plain.slice(start, start + perWindow).trim())
    }
    const joinedLen = slices.reduce((s, line) => s + line.length, 0)
    return { lines: slices, rawChars, compactedChars: joinedLen, windowed: true }
  }

  const merged: Array<{ startSeconds: number; speaker: number; text: string }> = []
  for (const u of transcriptObj.utterances) {
    const text = u.transcript.trim().replace(/\s+/g, ' ')
    if (!text) continue
    if (PURE_FILLER_UTTERANCE_RE.test(text)) continue

    const prev = merged[merged.length - 1]
    if (
      prev &&
      prev.speaker === u.speaker &&
      u.startSeconds - prev.startSeconds <= 45 &&
      prev.text.length + text.length <= 420
    ) {
      prev.text = `${prev.text} ${text}`
    } else {
      merged.push({
        startSeconds: u.startSeconds,
        speaker: u.speaker,
        text,
      })
    }
  }

  const formattedLines = merged.map(
    (m) => `[${formatTimestampMmSs(m.startSeconds)} S${m.speaker + 1}] ${m.text}`,
  )
  const fullLen = formattedLines.reduce((sum, line) => sum + line.length + 1, 0)
  if (fullLen <= maxChars || formattedLines.length <= TIMELINE_WINDOW_COUNT) {
    return {
      lines: formattedLines,
      rawChars,
      compactedChars: fullLen,
      windowed: false,
    }
  }

  // Evenly budget across 6 chronological windows so opening, mid-lesson misconceptions,
  // and closing wrap-up are all preserved on 60–90+ minute recordings.
  const budgetPerWindow = Math.floor(maxChars / TIMELINE_WINDOW_COUNT)
  const turnsPerWindow = Math.ceil(formattedLines.length / TIMELINE_WINDOW_COUNT)
  const selected: string[] = []
  let compactedChars = 0

  for (let w = 0; w < TIMELINE_WINDOW_COUNT; w++) {
    const chunk = formattedLines.slice(w * turnsPerWindow, (w + 1) * turnsPerWindow)
    let usedInWindow = 0
    for (const line of chunk) {
      if (usedInWindow + line.length > budgetPerWindow && usedInWindow > 0) {
        break
      }
      selected.push(line)
      usedInWindow += line.length + 1
      compactedChars += line.length + 1
    }
  }

  return {
    lines: selected,
    rawChars,
    compactedChars,
    windowed: true,
  }
}

function isLessonSummaryAlreadyClosed(lessonStatus: string): boolean {
  const normalized = lessonStatus.trim().toLowerCase()
  return (
    normalized === 'complete' ||
    normalized === 'completed' ||
    normalized === 'no_summary_needed' ||
    normalized === 'cancelled' ||
    normalized === 'missed'
  )
}

export interface KaviRecordingJobDependencies {
  readonly service: KaviService
  readonly store: KaviStore
  readonly dataSource: RecordingSummaryDataSource
  readonly jobStore?: DurableJobStore
  readonly notificationDeps?: NotificationDependencies
  readonly config?: KaviRuntimeConfig
  readonly fakeScenario?: FakeScenario
  readonly logger?: Pick<Console, 'info' | 'warn' | 'error'>
}

/**
 * Enqueues step 1 (`kavi_transcribe`) when a lesson recording becomes `ready`
 * (`07 CR-07`, `08 SM-01`, `20 DM-24`).
 *
 * When `recordingSummaryEnabled === false` (accuracy-benchmark gate, `20 DM-27`)
 * or `mode === 'off'`, returns `{ enqueued: false }` so the tutor sees the
 * manual / lesson-notes route cleanly.
 */
export async function enqueueKaviRecordingPipeline(
  params: {
    schoolId: string
    lessonId: string
    recordingId: string
    recordingVersion?: number
    deleteAfter?: string | null
  },
  deps: {
    store: KaviStore
    jobStore?: DurableJobStore
    config?: KaviRuntimeConfig
  },
): Promise<{ enqueued: boolean; jobId: string | null }> {
  const config = deps.config ?? loadKaviConfig()
  const jobStore = deps.jobStore ?? durableJobStore
  const recordingVersion = params.recordingVersion ?? 1

  if (config.mode === 'off' || !config.recordingSummaryEnabled) {
    return { enqueued: false, jobId: null }
  }

  const settings = await deps.store.getAccountSettings(params.schoolId)
  if (!settings.draft_lesson_summaries) {
    await deps.store.upsertLessonTranscript({
      school_id: params.schoolId,
      lesson_id: params.lessonId,
      recording_id: params.recordingId,
      recording_version: recordingVersion,
      status: 'skipped',
      skipped_reason: 'kavi_off',
      delete_after: params.deleteAfter ?? null,
    })
    return { enqueued: false, jobId: null }
  }

  await deps.store.upsertLessonTranscript({
    school_id: params.schoolId,
    lesson_id: params.lessonId,
    recording_id: params.recordingId,
    recording_version: recordingVersion,
    status: 'pending',
    delete_after: params.deleteAfter ?? null,
  })

  const payload: KaviTranscribeJobPayload = {
    schema_version: 1,
    school_id: params.schoolId,
    lesson_id: params.lessonId,
    recording_id: params.recordingId,
    recording_version: recordingVersion,
  }

  const jobId = await jobStore.enqueue({
    jobType: KAVI_TRANSCRIBE_JOB,
    dedupeKey: buildKaviTranscribeDedupeKey(params.lessonId, recordingVersion),
    payload,
    maxAttempts: KAVI_RECORDING_JOB_MAX_ATTEMPTS,
  })

  return { enqueued: true, jobId }
}

/**
 * Non-throwing hook called from recording finalization / PlugNMeet webhooks
 * when `live_class_recordings.status` becomes `'ready'`.
 *
 * `20 DM-24`: "The recording itself is never held up: students can watch it
 * whatever happens to the transcript."
 */
export async function enqueueKaviRecordingPipelineSafe(params: {
  schoolId: string
  lessonId: string
  recordingId: string
  recordingVersion?: number
  deleteAfter?: string | null
}): Promise<void> {
  try {
    const config = loadKaviConfig()
    if (config.mode === 'off' || !config.recordingSummaryEnabled) {
      return
    }
    const store = new SupabaseKaviStore(supabase as any)
    await enqueueKaviRecordingPipeline(params, { store, config })
  } catch (error) {
    console.error('[kavi] failed to enqueue recording summary pipeline', {
      schoolId: params.schoolId,
      lessonId: params.lessonId,
      recordingId: params.recordingId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Lesson restart handler (`07 CR-06`, `08 SM-02`, `20 DM-24`):
 * When a restarted lesson increments `recording_version`, cancels queued jobs
 * for earlier versions and marks any earlier `ready` recording drafts `expired`.
 */
export async function handleLessonRestartForKavi(
  params: {
    schoolId: string
    lessonId: string
    newRecordingVersion: number
  },
  deps: Pick<KaviRecordingJobDependencies, 'store' | 'dataSource'>,
): Promise<{ cancelledJobs: number; expiredDrafts: number }> {
  const prefixes: string[] = []
  for (let v = 1; v < params.newRecordingVersion; v += 1) {
    prefixes.push(buildKaviTranscribeDedupeKey(params.lessonId, v))
    prefixes.push(`kavi_summary_draft:${params.lessonId}:${v}:`)
  }

  const cancelledJobs =
    prefixes.length > 0
      ? await deps.dataSource.cancelQueuedJobsByDedupePrefixes(params.schoolId, prefixes)
      : 0

  const expiredDrafts = await deps.store.expireOlderRecordingDrafts({
    schoolId: params.schoolId,
    lessonId: params.lessonId,
    beforeRecordingVersion: params.newRecordingVersion,
  })

  return { cancelledJobs, expiredDrafts }
}

/**
 * Summary completion / "No summary needed" handler (`08 SM-04, SM-07`, `20 DM-24`):
 * Cancels any pending step-2 `kavi_summary_draft` job while leaving any already
 * created transcript on its normal recording retention schedule.
 */
export async function handleLessonSummaryFinalizedForKavi(
  params: {
    schoolId: string
    lessonId: string
  },
  deps: Pick<KaviRecordingJobDependencies, 'dataSource'>,
): Promise<{ cancelledJobs: number }> {
  const cancelledJobs = await deps.dataSource.cancelQueuedJobsByDedupePrefixes(
    params.schoolId,
    [`kavi_summary_draft:${params.lessonId}:`],
  )
  return { cancelledJobs }
}

/**
 * Recording deletion (`17 REC-06`, `12 CFG-L`) & student data deletion (`06 STU-11`, `20 DM-25`):
 * - Cancels any queued transcription or summary jobs for the lesson.
 * - Purges private R2 transcript objects and sets `deleted_at` on `lesson_transcripts`.
 * - Purges `summary_from_recording` drafts unless a tutor already completed the summary
 *   (`preserveUsedDrafts: summaryAlreadyCompleted`).
 */
export async function purgeLessonTranscriptsAndUnusedDrafts(
  params: {
    schoolId: string
    lessonId: string
    summaryAlreadyCompleted: boolean
  },
  deps: Pick<KaviRecordingJobDependencies, 'store' | 'dataSource'>,
): Promise<{
  cancelledJobs: number
  purgedTranscripts: number
  purgedDrafts: number
}> {
  const cancelledJobs = await deps.dataSource.cancelQueuedJobsByDedupePrefixes(
    params.schoolId,
    [
      `kavi_transcribe:${params.lessonId}:`,
      `kavi_summary_draft:${params.lessonId}:`,
    ],
  )

  const transcripts = await deps.store.listLessonTranscripts(params.schoolId, params.lessonId)
  let purgedTranscripts = 0

  for (const row of transcripts) {
    if (row.deleted_at !== null) continue
    if (row.storage_key) {
      await deps.dataSource.deleteTranscriptObject(params.schoolId, row.storage_key)
    }
    await deps.store.markLessonTranscriptDeleted(params.schoolId, row.id)
    purgedTranscripts += 1
  }

  const purgedDrafts = await deps.store.purgeUnusedRecordingDrafts({
    schoolId: params.schoolId,
    lessonId: params.lessonId,
    preserveUsedDrafts: params.summaryAlreadyCompleted,
  })

  return {
    cancelledJobs,
    purgedTranscripts,
    purgedDrafts,
  }
}

/**
 * Builds the two idempotent `durable_jobs` handlers (`kavi_transcribe` and
 * `kavi_summary_draft`) per `20 DM-24`.
 */
export function createKaviRecordingJobHandlers(
  deps: KaviRecordingJobDependencies,
): DurableJobHandlers {
  const jobStore = deps.jobStore ?? durableJobStore
  const logger = deps.logger ?? console
  const summaryTemplate = getTemplateForFeature('summary_from_recording')

  const handleTranscribe = async (job: DurableJob): Promise<void> => {
    const payload = kaviTranscribeJobPayloadSchema.parse(job.payload)
    const snapshot = await deps.dataSource.getRecordingSnapshot(
      payload.school_id,
      payload.lesson_id,
      payload.recording_id,
    )

    if (!snapshot || snapshot.schoolId !== payload.school_id) {
      return
    }

    // Stale version or restarted live lesson or deleted recording -> clean exit
    if (
      snapshot.currentRecordingVersion !== payload.recording_version ||
      snapshot.lessonStatus === 'live' ||
      snapshot.recordingStatus === 'deleted' ||
      isLessonSummaryAlreadyClosed(snapshot.lessonStatus)
    ) {
      return
    }

    // Idempotency: if a crash occurred right after step 1 saved a ready transcript,
    // skip re-transcribing and ensure step 2 is queued.
    const existingTranscript = await deps.store.getLatestLessonTranscript(
      payload.school_id,
      payload.lesson_id,
    )
    if (
      existingTranscript &&
      existingTranscript.recording_version === payload.recording_version &&
      existingTranscript.status === 'ready' &&
      existingTranscript.storage_key
    ) {
      const step2Payload: KaviSummaryDraftJobPayload = {
        schema_version: 1,
        school_id: payload.school_id,
        lesson_id: payload.lesson_id,
        recording_id: payload.recording_id,
        recording_version: payload.recording_version,
        transcript_id: existingTranscript.id,
        template_version: summaryTemplate.version,
      }
      await jobStore.enqueue({
        jobType: KAVI_SUMMARY_DRAFT_JOB,
        dedupeKey: buildKaviSummaryDraftDedupeKey(
          payload.lesson_id,
          payload.recording_version,
          summaryTemplate.version,
        ),
        payload: step2Payload,
        maxAttempts: KAVI_RECORDING_JOB_MAX_ATTEMPTS,
      })
      return
    }

    const settings = await deps.store.getAccountSettings(payload.school_id)
    const config = deps.config ?? loadKaviConfig()
    const willCallProvider =
      snapshot.allStudentsConsented &&
      snapshot.durationSeconds >= KAVI_RECORDING_MIN_SECONDS &&
      settings.draft_lesson_summaries &&
      config.recordingSummaryEnabled &&
      config.mode !== 'off'

    if (willCallProvider && !snapshot.audioStorageKey) {
      throw new Error('Verified R2 recording object key is missing.')
    }

    // Never download R2 audio bytes if any consent, duration, or settings gate rejects!
    const audioStreamOrEmpty =
      willCallProvider && snapshot.audioStorageKey
        ? await deps.dataSource.openRecordingAudio(payload.school_id, snapshot.audioStorageKey)
        : new Uint8Array(0)

    const keyterms = snapshot.courseTopics.map((t) => t.title).slice(0, 20)

    const result = await deps.service.transcribeRecordingWithGates({
      schoolId: payload.school_id,
      lessonId: payload.lesson_id,
      recordingId: payload.recording_id,
      recordingVersion: payload.recording_version,
      allStudentsConsented: snapshot.allStudentsConsented,
      durationSeconds: snapshot.durationSeconds,
      audio: audioStreamOrEmpty,
      contentType: snapshot.audioContentType || 'video/mp4',
      keyterms,
      deleteAfter: snapshot.deleteAfter,
      durableJobId: job.id,
      fakeScenario: deps.fakeScenario,
      storeTranscriptPayload: async (transcribed) => {
        const storedPayload: StoredTranscriptObject = {
          schema_version: 1,
          school_id: payload.school_id,
          lesson_id: payload.lesson_id,
          recording_id: payload.recording_id,
          recording_version: payload.recording_version,
          provider: transcribed.provider,
          model: transcribed.model,
          language: transcribed.language,
          duration_seconds:
            transcribed.durationSeconds > 0 ? transcribed.durationSeconds : snapshot.durationSeconds,
          speaker_count: transcribed.speakerCount,
          transcript: transcribed.transcript,
          utterances: transcribed.utterances.map((u) => ({
            speaker: u.speaker,
            startSeconds: u.startSeconds,
            endSeconds: u.endSeconds,
            confidence: u.confidence,
            transcript: u.transcript,
          })),
          created_at: new Date().toISOString(),
        }
        return deps.dataSource.writeTranscriptObject({
          schoolId: payload.school_id,
          lessonId: payload.lesson_id,
          recordingVersion: payload.recording_version,
          payload: storedPayload,
        })
      },
    })

    if (result.outcome !== 'ready') {
      return
    }

    // Re-check whether the lesson restarted or summary completed while Deepgram ran
    const afterSnapshot = await deps.dataSource.getRecordingSnapshot(
      payload.school_id,
      payload.lesson_id,
      payload.recording_id,
    )
    if (
      !afterSnapshot ||
      afterSnapshot.currentRecordingVersion !== payload.recording_version ||
      afterSnapshot.lessonStatus === 'live' ||
      isLessonSummaryAlreadyClosed(afterSnapshot.lessonStatus)
    ) {
      return
    }

    const step2Payload: KaviSummaryDraftJobPayload = {
      schema_version: 1,
      school_id: payload.school_id,
      lesson_id: payload.lesson_id,
      recording_id: payload.recording_id,
      recording_version: payload.recording_version,
      transcript_id: result.transcriptRecord.id,
      template_version: summaryTemplate.version,
    }

    await jobStore.enqueue({
      jobType: KAVI_SUMMARY_DRAFT_JOB,
      dedupeKey: buildKaviSummaryDraftDedupeKey(
        payload.lesson_id,
        payload.recording_version,
        summaryTemplate.version,
      ),
      payload: step2Payload,
      maxAttempts: KAVI_RECORDING_JOB_MAX_ATTEMPTS,
    })
  }

  const handleSummaryDraft = async (job: DurableJob): Promise<void> => {
    const payload = kaviSummaryDraftJobPayloadSchema.parse(job.payload)
    const snapshot = await deps.dataSource.getRecordingSnapshot(
      payload.school_id,
      payload.lesson_id,
      payload.recording_id,
    )

    if (!snapshot || snapshot.schoolId !== payload.school_id) {
      return
    }

    // Stale version, restarted lesson, deleted recording, or summary already finalized -> clean exit
    if (
      snapshot.currentRecordingVersion !== payload.recording_version ||
      snapshot.lessonStatus === 'live' ||
      snapshot.recordingStatus === 'deleted' ||
      isLessonSummaryAlreadyClosed(snapshot.lessonStatus)
    ) {
      return
    }

    // Idempotency: if a valid draft already exists for this recording_version, do not regenerate
    const existingDraft = await deps.store.getLatestRecordingDraft({
      schoolId: payload.school_id,
      lessonId: payload.lesson_id,
      recordingVersion: payload.recording_version,
    })
    if (
      existingDraft &&
      (existingDraft.status === 'ready' ||
        existingDraft.status === 'used' ||
        existingDraft.status === 'partly_used')
    ) {
      return
    }

    const transcriptRow = await deps.store.getLessonTranscriptById(
      payload.school_id,
      payload.transcript_id,
    )
    if (
      !transcriptRow ||
      transcriptRow.deleted_at !== null ||
      transcriptRow.status !== 'ready' ||
      !transcriptRow.storage_key
    ) {
      return
    }

    const transcriptObj = await deps.dataSource.readTranscriptObject(
      payload.school_id,
      transcriptRow.storage_key,
    )

    const allowedTopicIds = snapshot.courseTopics.map((t) => t.id)
    const isFinalAttempt = job.attempts >= job.max_attempts

    const compacted = compactTranscriptForPrompt(transcriptObj)

    const generated = await deps.service.generateBackgroundDraft({
      schoolId: payload.school_id,
      requestedBy: null,
      feature: 'summary_from_recording',
      routeKind: 'job',
      relatedType: 'lesson',
      relatedId: payload.lesson_id,
      recordingVersion: payload.recording_version,
      transcriptId: transcriptRow.id,
      durableJobId: job.id,
      recordFailedDraftOnTerminalFailure: isFinalAttempt,
      fakeScenario: deps.fakeScenario,
      promptContext: {
        lesson_id: snapshot.lessonId,
        lesson_duration_minutes: Math.round(snapshot.durationSeconds / 60),
        lesson_topic: snapshot.lessonTopic,
        student_first_names: snapshot.studentFirstNames,
        allowed_topic_ids: allowedTopicIds,
        course_topics: snapshot.courseTopics,
        ticked_objectives_in_lesson: snapshot.tickedObjectivesInLesson,
        quick_check_totals: snapshot.quickCheckTotals,
        previous_what_to_work_on: snapshot.lastWhatToWorkOn,
        diarized_utterances: compacted.lines,
      },
      fixtureHints: {
        lessonId: snapshot.lessonId,
        courseId: snapshot.courseId ?? undefined,
        topicIds: allowedTopicIds.length > 0 ? allowedTopicIds : undefined,
      },
    })

    if (generated.outcome !== 'ready') {
      return
    }

    // Re-check if lesson restarted right while Anthropic finished; if so, expire immediately
    const afterSnapshot = await deps.dataSource.getRecordingSnapshot(
      payload.school_id,
      payload.lesson_id,
      payload.recording_id,
    )
    if (
      afterSnapshot &&
      (afterSnapshot.currentRecordingVersion > payload.recording_version ||
        afterSnapshot.lessonStatus === 'live')
    ) {
      await deps.store.expireOlderRecordingDrafts({
        schoolId: payload.school_id,
        lessonId: payload.lesson_id,
        beforeRecordingVersion: Math.max(
          afterSnapshot.currentRecordingVersion,
          payload.recording_version + 1,
        ),
      })
      return
    }

    // Notify ONLY the lesson's tutor via NTF-305 ("Kavi's draft is ready"); never students!
    if (snapshot.tutorId && (!afterSnapshot || !isLessonSummaryAlreadyClosed(afterSnapshot.lessonStatus))) {
      try {
        await notifyKaviDraftReady(
          {
            schoolId: payload.school_id,
            recipientPersonId: snapshot.tutorId,
            feature: 'summary_from_recording',
            relatedId: payload.lesson_id,
            targetLabel: snapshot.lessonTopic || 'your lesson',
          },
          deps.notificationDeps,
        )
      } catch (notifyErr) {
        logger.error('kavi.summary_draft.notify_failed', {
          lessonId: payload.lesson_id,
          draftId: generated.draftRecord.id,
          error: notifyErr instanceof Error ? notifyErr.message : String(notifyErr),
        })
      }
    }
  }

  return {
    [KAVI_TRANSCRIBE_JOB]: handleTranscribe,
    [KAVI_SUMMARY_DRAFT_JOB]: handleSummaryDraft,
  }
}

/**
 * In-memory `RecordingSummaryDataSource` + `DurableJobStore` harness for
 * deterministic unit & integration testing without network or DB dependencies.
 */
export class InMemoryRecordingSummaryDataSource implements RecordingSummaryDataSource {
  private readonly snapshots = new Map<string, RecordingLessonSnapshot>()
  private readonly audioObjects = new Map<string, Uint8Array>()
  private readonly transcriptObjects = new Map<string, StoredTranscriptObject>()
  readonly deletedTranscriptKeys: string[] = []
  readonly cancelledDedupePrefixes: Array<{ schoolId: string; prefixes: readonly string[] }> = []

  private linkedQueue: InMemoryKaviJobQueue | null = null

  attachJobQueue(queue: InMemoryKaviJobQueue): void {
    this.linkedQueue = queue
  }

  seedSnapshot(snapshot: RecordingLessonSnapshot, audioBytes?: Uint8Array): void {
    this.snapshots.set(
      `${snapshot.schoolId}:${snapshot.lessonId}:${snapshot.recordingId}`,
      snapshot,
    )
    if (snapshot.audioStorageKey && audioBytes) {
      this.audioObjects.set(`${snapshot.schoolId}:${snapshot.audioStorageKey}`, audioBytes)
    }
  }

  updateSnapshot(
    schoolId: string,
    lessonId: string,
    recordingId: string,
    patch: Partial<RecordingLessonSnapshot>,
  ): void {
    const key = `${schoolId}:${lessonId}:${recordingId}`
    const current = this.snapshots.get(key)
    if (!current) return
    this.snapshots.set(key, { ...current, ...patch })
  }

  hasTranscriptObject(schoolId: string, storageKey: string): boolean {
    return this.transcriptObjects.has(`${schoolId}:${storageKey}`)
  }

  async getRecordingSnapshot(
    schoolId: string,
    lessonId: string,
    recordingId: string,
  ): Promise<RecordingLessonSnapshot | null> {
    return this.snapshots.get(`${schoolId}:${lessonId}:${recordingId}`) ?? null
  }

  async openRecordingAudio(schoolId: string, storageKey: string): Promise<Uint8Array> {
    const bytes = this.audioObjects.get(`${schoolId}:${storageKey}`)
    if (!bytes) {
      throw new Error(`Recording audio object not found (${storageKey})`)
    }
    return bytes
  }

  async writeTranscriptObject(params: {
    schoolId: string
    lessonId: string
    recordingVersion: number
    payload: StoredTranscriptObject
  }): Promise<string> {
    const fileKey = buildPrivateFileKey(
      params.schoolId,
      'live_class_transcript',
      params.lessonId,
      'json',
      `v${params.recordingVersion}-${randomUUID()}`,
    )
    this.transcriptObjects.set(`${params.schoolId}:${fileKey}`, params.payload)
    return fileKey
  }

  async readTranscriptObject(
    schoolId: string,
    storageKey: string,
  ): Promise<StoredTranscriptObject> {
    assertPrivateFileKey(storageKey, schoolId, 'live_class_transcript')
    const obj = this.transcriptObjects.get(`${schoolId}:${storageKey}`)
    if (!obj) {
      throw new Error(`Transcript object not found (${storageKey})`)
    }
    return storedTranscriptObjectSchema.parse(obj)
  }

  async deleteTranscriptObject(schoolId: string, storageKey: string): Promise<void> {
    assertPrivateFileKey(storageKey, schoolId, 'live_class_transcript')
    this.transcriptObjects.delete(`${schoolId}:${storageKey}`)
    this.deletedTranscriptKeys.push(storageKey)
  }

  async cancelQueuedJobsByDedupePrefixes(
    schoolId: string,
    dedupePrefixes: readonly string[],
  ): Promise<number> {
    this.cancelledDedupePrefixes.push({ schoolId, prefixes: [...dedupePrefixes] })
    if (!this.linkedQueue) return 0
    return this.linkedQueue.cancelByDedupePrefixes(schoolId, dedupePrefixes)
  }
}

interface StoredQueueJob {
  id: string
  job_type: string
  dedupe_key: string
  payload: Record<string, unknown>
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  attempts: number
  max_attempts: number
  last_retry_seconds: number | null
  last_error: string | null
}

/**
 * Deterministic in-memory `DurableJobStore` honoring dedupe keys, `max_attempts`,
 * 5-minute retry recording, and cancellation for Phase 6 tests.
 */
export class InMemoryKaviJobQueue implements DurableJobStore {
  private readonly jobs = new Map<string, StoredQueueJob>()

  listJobs(): StoredQueueJob[] {
    return Array.from(this.jobs.values()).map((j) => ({ ...j }))
  }

  async enqueue(input: {
    jobType: string
    dedupeKey: string
    payload?: Record<string, unknown>
    runAt?: Date
    maxAttempts?: number
  }): Promise<string> {
    for (const existing of this.jobs.values()) {
      if (
        existing.dedupe_key === input.dedupeKey &&
        (existing.status === 'queued' ||
          existing.status === 'running' ||
          existing.status === 'completed')
      ) {
        return existing.id
      }
    }
    const id = randomUUID()
    this.jobs.set(id, {
      id,
      job_type: input.jobType,
      dedupe_key: input.dedupeKey,
      payload: input.payload ?? {},
      status: 'queued',
      attempts: 0,
      max_attempts: input.maxAttempts ?? 5,
      last_retry_seconds: null,
      last_error: null,
    })
    return id
  }

  async claim(jobTypes: string[], _worker: string, limit: number): Promise<DurableJob[]> {
    const claimed: DurableJob[] = []
    for (const row of this.jobs.values()) {
      if (claimed.length >= limit) break
      if (row.status === 'queued' && jobTypes.includes(row.job_type)) {
        row.status = 'running'
        row.attempts += 1
        claimed.push({
          id: row.id,
          job_type: row.job_type,
          payload: row.payload,
          attempts: row.attempts,
          max_attempts: row.max_attempts,
        })
      }
    }
    return claimed
  }

  async complete(id: string): Promise<boolean> {
    const row = this.jobs.get(id)
    if (!row || row.status !== 'running') return false
    row.status = 'completed'
    return true
  }

  async fail(id: string, _worker: string, message: string, retrySeconds: number): Promise<boolean> {
    const row = this.jobs.get(id)
    if (!row || row.status !== 'running') return false
    row.last_error = message
    row.last_retry_seconds = retrySeconds
    row.status = row.attempts >= row.max_attempts ? 'failed' : 'queued'
    return true
  }

  async extend(id: string): Promise<boolean> {
    const row = this.jobs.get(id)
    return Boolean(row && row.status === 'running')
  }

  async cancel(id: string): Promise<boolean> {
    const row = this.jobs.get(id)
    if (!row || (row.status !== 'queued' && row.status !== 'running')) return false
    row.status = 'cancelled'
    return true
  }

  cancelByDedupePrefixes(schoolId: string, prefixes: readonly string[]): number {
    let count = 0
    for (const row of this.jobs.values()) {
      if (row.status !== 'queued' && row.status !== 'running') continue
      const jobSchool = jobAccountId(row.payload)
      if (jobSchool !== schoolId) continue
      if (prefixes.some((p) => row.dedupe_key.startsWith(p))) {
        row.status = 'cancelled'
        count += 1
      }
    }
    return count
  }
}

/**
 * Production Supabase + private Cloudflare R2 implementation of `RecordingSummaryDataSource`.
 * Strictly scoped by `school_id`; never selects `lesson_notes` or `student_notes`.
 */
export class SupabaseRecordingSummaryDataSource implements RecordingSummaryDataSource {
  private readonly db: SupabaseClient<any>
  private readonly jobStore: DurableJobStore

  constructor(client: SupabaseClient<any>, jobStore: DurableJobStore = durableJobStore) {
    this.db = client
    this.jobStore = jobStore
  }

  async getRecordingSnapshot(
    schoolId: string,
    lessonId: string,
    recordingId: string,
  ): Promise<RecordingLessonSnapshot | null> {
    const [{ data: lesson, error: lessonErr }, { data: recording, error: recErr }] =
      await Promise.all([
        this.db
          .from('live_classes')
          .select('id, school_id, course_id, tutor_id, title, status, students_managed')
          .eq('school_id', schoolId)
          .eq('id', lessonId)
          .maybeSingle(),
        this.db
          .from('live_class_recordings')
          .select(
            'id, live_class_id, r2_file_key, content_type, status, duration_seconds, version, delete_after, started_at, ended_at',
          )
          .eq('id', recordingId)
          .eq('live_class_id', lessonId)
          .maybeSingle(),
      ])

    if (lessonErr) throw new Error(`Failed to load live_classes (${lessonErr.code ?? 'db_error'})`)
    if (recErr) throw new Error(`Failed to load live_class_recordings (${recErr.code ?? 'db_error'})`)
    if (!lesson || !recording) return null

    const courseId = typeof lesson.course_id === 'string' ? lesson.course_id : null

    // Resolve lesson students & verify EVERY student has recording consent (`00 §14d`, `20 DM-24`)
    let studentIds: string[] = []
    if (lesson.students_managed) {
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

    const uniqueStudentIds = Array.from(new Set(studentIds))
    let allStudentsConsented = false
    let studentFirstNames: string[] = []

    if (uniqueStudentIds.length > 0) {
      const [{ data: consents }, { data: profiles }] = await Promise.all([
        this.db
          .from('student_details')
          .select('student_id, recording_consent')
          .eq('school_id', schoolId)
          .in('student_id', uniqueStudentIds),
        this.db
          .from('user_profiles')
          .select('id, first_name')
          .in('id', uniqueStudentIds),
      ])

      const consentedSet = new Set(
        (Array.isArray(consents) ? consents : [])
          .filter(
            (row: any) => row?.recording_consent === true && typeof row?.student_id === 'string',
          )
          .map((row: any) => String(row.student_id)),
      )
      allStudentsConsented = uniqueStudentIds.every((sid) => consentedSet.has(sid))

      studentFirstNames = (Array.isArray(profiles) ? profiles : [])
        .map((p: any) => (typeof p?.first_name === 'string' ? p.first_name.trim() : ''))
        .filter((n) => n.length > 0)
    }

    let durationSeconds = Number(recording.duration_seconds ?? 0)
    if (
      (!Number.isFinite(durationSeconds) || durationSeconds <= 0) &&
      recording.started_at &&
      recording.ended_at
    ) {
      const diffSec =
        (new Date(recording.ended_at).getTime() - new Date(recording.started_at).getTime()) / 1000
      if (Number.isFinite(diffSec) && diffSec > 0) {
        durationSeconds = Math.round(diffSec)
      }
    }

    let courseTopics: Array<{ id: string; title: string; objectives: string[] }> = []
    let tickedObjectivesInLesson: string[] = []
    let lastWhatToWorkOn: string | null = null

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
        const modIds = (Array.isArray(mods) ? mods : []).map((m: any) => m.id)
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
          courseTopics = tRows.map((t: any) => ({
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
      schoolId,
      lessonId,
      recordingId: String(recording.id),
      currentRecordingVersion:
        typeof recording.version === 'number' && recording.version >= 1
          ? recording.version
          : 1,
      lessonStatus: String(lesson.status ?? 'completed'),
      recordingStatus: String(recording.status ?? 'pending'),
      audioStorageKey: typeof recording.r2_file_key === 'string' ? recording.r2_file_key : null,
      audioContentType: String(recording.content_type ?? 'video/mp4'),
      durationSeconds: Math.max(0, durationSeconds),
      deleteAfter: typeof recording.delete_after === 'string' ? recording.delete_after : null,
      allStudentsConsented,
      tutorId: typeof lesson.tutor_id === 'string' ? lesson.tutor_id : null,
      courseId,
      lessonTopic: String(lesson.title ?? ''),
      studentFirstNames,
      courseTopics,
      tickedObjectivesInLesson,
      quickCheckTotals: [],
      lastWhatToWorkOn,
    }
  }

  async openRecordingAudio(
    schoolId: string,
    storageKey: string,
  ): Promise<Uint8Array | ReadableStream<Uint8Array>> {
    assertPrivateFileKey(storageKey, schoolId, 'live_class_recording')
    const signedUrl = await createPresignedDownload(storageKey, schoolId, 30 * 60)
    const response = await fetch(signedUrl, { signal: AbortSignal.timeout(15 * 60_000) })
    if (!response.ok || !response.body) {
      throw new Error(`R2 recording stream failed (${response.status})`)
    }
    return response.body as ReadableStream<Uint8Array>
  }

  async writeTranscriptObject(params: {
    schoolId: string
    lessonId: string
    recordingVersion: number
    payload: StoredTranscriptObject
  }): Promise<string> {
    const fileKey = buildPrivateFileKey(
      params.schoolId,
      'live_class_transcript',
      params.lessonId,
      'json',
      `v${params.recordingVersion}-${randomUUID()}`,
    )
    const body = Buffer.from(JSON.stringify(params.payload), 'utf8')
    await uploadPrivateObject({
      fileKey,
      schoolId: params.schoolId,
      body,
      contentType: 'application/json',
    })
    return fileKey
  }

  async readTranscriptObject(
    schoolId: string,
    storageKey: string,
  ): Promise<StoredTranscriptObject> {
    assertPrivateFileKey(storageKey, schoolId, 'live_class_transcript')
    const bytes = await readPrivateObject(storageKey, schoolId)
    const parsed = JSON.parse(Buffer.from(bytes).toString('utf8'))
    return storedTranscriptObjectSchema.parse(parsed)
  }

  async deleteTranscriptObject(schoolId: string, storageKey: string): Promise<void> {
    assertPrivateFileKey(storageKey, schoolId, 'live_class_transcript')
    await enqueueObjectDeletion(storageKey, schoolId, this.jobStore)
  }

  async cancelQueuedJobsByDedupePrefixes(
    schoolId: string,
    dedupePrefixes: readonly string[],
  ): Promise<number> {
    if (!this.jobStore.cancel || dedupePrefixes.length === 0) return 0
    let cancelled = 0
    for (const prefix of dedupePrefixes) {
      const { data: rows, error } = await this.db
        .from('durable_jobs')
        .select('id, payload')
        .in('status', ['queued', 'pending', 'running'])
        .like('dedupe_key', `${prefix}%`)
      if (error || !Array.isArray(rows)) continue
      for (const row of rows) {
        if (jobAccountId(row.payload) !== schoolId) continue
        const ok = await this.jobStore.cancel(String(row.id)).catch(() => false)
        if (ok) cancelled += 1
      }
    }
    return cancelled
  }
}

/**
 * Scheduled runner invoked by `scheduler.ts` with its own lease so long-running
 * Deepgram transcriptions never head-of-line-block fast notification jobs.
 */
export async function runKaviRecordingDurableJobs() {
  const config = loadKaviConfig()
  if (config.mode === 'off' || !config.recordingSummaryEnabled) {
    return { name: 'kavi_recording_jobs', processed: 0, failures: 0 }
  }

  const store = new SupabaseKaviStore(supabase as any)
  const service = new KaviService({ config, store })
  const dataSource = new SupabaseRecordingSummaryDataSource(supabase as any)
  const handlers = createKaviRecordingJobHandlers({
    service,
    store,
    dataSource,
    config,
  })

  return runDurableJobs({
    handlers,
    limit: 2,
    leaseSeconds: KAVI_RECORDING_JOB_LEASE_SECONDS,
    retryDelayForJob: () => KAVI_RECORDING_JOB_RETRY_SECONDS,
  })
}
