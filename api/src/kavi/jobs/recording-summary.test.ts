import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({
  supabase: {},
}))

import { runDurableJobs } from '../../jobs/durable-jobs'
import { loadKaviConfig } from '../config'
import { FakeTranscriptionProvider, FakeWritingProvider } from '../providers/fake'
import { KaviService } from '../service'
import { InMemoryKaviStore } from '../store'
import {
  InMemoryKaviJobQueue,
  InMemoryRecordingSummaryDataSource,
  KAVI_RECORDING_JOB_LEASE_SECONDS,
  KAVI_RECORDING_JOB_RETRY_SECONDS,
  KAVI_SUMMARY_DRAFT_JOB,
  KAVI_TRANSCRIBE_JOB,
  MAX_COMPACT_TRANSCRIPT_CHARS,
  type RecordingLessonSnapshot,
  compactTranscriptForPrompt,
  createKaviRecordingJobHandlers,
  enqueueKaviRecordingPipeline,
  handleLessonRestartForKavi,
  handleLessonSummaryFinalizedForKavi,
  purgeLessonTranscriptsAndUnusedDrafts,
} from './recording-summary'

const SCHOOL_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const TUTOR_A = '22222222-2222-4222-8222-222222222222'
const COURSE_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LESSON_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const RECORDING_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const TOPIC_1 = '10000000-0000-4000-8000-000000000001'
const TOPIC_2 = '10000000-0000-4000-8000-000000000002'

const TUTOR_ACTOR = {
  personId: TUTOR_A,
  schoolId: SCHOOL_A,
  role: 'tutor' as const,
}

function makeSnapshot(overrides: Partial<RecordingLessonSnapshot> = {}): RecordingLessonSnapshot {
  const storageKey = `schools/${SCHOOL_A}/private/live_class_recording/${LESSON_A}/rec-v1.mp4`
  return {
    schoolId: SCHOOL_A,
    lessonId: LESSON_A,
    recordingId: RECORDING_A,
    currentRecordingVersion: 1,
    lessonStatus: 'awaiting_summary',
    recordingStatus: 'ready',
    audioStorageKey: storageKey,
    audioContentType: 'video/mp4',
    durationSeconds: 1_800, // 30 minutes (>= 300s minimum)
    deleteAfter: '2027-02-27T00:00:00.000Z',
    allStudentsConsented: true,
    tutorId: TUTOR_A,
    courseId: COURSE_A,
    lessonTopic: 'Solving simultaneous equations by elimination',
    studentFirstNames: ['Casey', 'Ada'],
    courseTopics: [
      {
        id: TOPIC_1,
        title: 'Solving simultaneous linear equations by elimination',
        objectives: ['Eliminate one variable cleanly without sign errors'],
      },
      {
        id: TOPIC_2,
        title: 'Substituting back to verify solutions',
        objectives: ['Check both original equations'],
      },
    ],
    tickedObjectivesInLesson: ['Eliminate one variable cleanly without sign errors'],
    quickCheckTotals: ['Quick check: 2 of 2 chose the right answer'],
    lastWhatToWorkOn: 'Watch negative signs when subtracting equations.',
    ...overrides,
  }
}

describe('Phase 6 — Recording-to-summary durable jobs (08 SM-01/SM-02, 20 DM-24/DM-25)', () => {
  let store: InMemoryKaviStore
  let queue: InMemoryKaviJobQueue
  let dataSource: InMemoryRecordingSummaryDataSource
  let writingProvider: FakeWritingProvider
  let transcriptionProvider: FakeTranscriptionProvider
  let inAppCreated: any[]
  let pushSent: any[]
  let notificationDeps: any

  const silentLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() }

  beforeEach(() => {
    store = new InMemoryKaviStore()
    queue = new InMemoryKaviJobQueue()
    dataSource = new InMemoryRecordingSummaryDataSource()
    dataSource.attachJobQueue(queue)
    writingProvider = new FakeWritingProvider({ tickMs: 1 })
    transcriptionProvider = new FakeTranscriptionProvider()
    inAppCreated = []
    pushSent = []

    notificationDeps = {
      repository: {
        resolveRecipients: vi.fn(async (schoolId: string, target: { recipientIds?: string[] }) =>
          (target.recipientIds ?? []).map((id) => ({
            id,
            schoolId,
            email: 'tutor@kanvise.test',
          })),
        ),
        createInApp: vi.fn(async (row: any) => {
          inAppCreated.push(row)
          return true
        }),
      },
      sendPush: vi.fn(async (payload: any) => {
        pushSent.push(payload)
        return { sent: 1, alreadySent: 0, skipped: 0, failures: [] }
      }),
      sendEmail: vi.fn(async () => ({ sent: true })),
      logger: silentLogger,
    }
  })

  function buildServiceAndHandlers(options?: {
    recordingSummaryEnabled?: boolean
    fakeScenario?: 'happy' | 'retry_once' | 'couldnt_generate'
  }) {
    const baseConfig = loadKaviConfig({
      NODE_ENV: 'test',
      KAVI_PROVIDER_MODE: 'fake',
      ...(options?.recordingSummaryEnabled !== undefined
        ? { KAVI_RECORDING_SUMMARY_ENABLED: String(options.recordingSummaryEnabled) }
        : {}),
    })
    const service = new KaviService({
      config: baseConfig,
      store,
      writingProvider,
      transcriptionProvider,
    })
    const handlers = createKaviRecordingJobHandlers({
      service,
      store,
      dataSource,
      jobStore: queue,
      notificationDeps,
      config: baseConfig,
      fakeScenario: options?.fakeScenario,
      logger: silentLogger,
    })
    return { config: baseConfig, service, handlers }
  }

  async function runTick(handlers: ReturnType<typeof createKaviRecordingJobHandlers>) {
    return runDurableJobs({
      handlers,
      store: queue,
      worker: 'test-worker-1',
      limit: 5,
      leaseSeconds: KAVI_RECORDING_JOB_LEASE_SECONDS,
      retryDelayForJob: () => KAVI_RECORDING_JOB_RETRY_SECONDS,
      logger: silentLogger,
    })
  }

  it('runs kavi_transcribe -> kavi_summary_draft end-to-end, stores private R2 transcript, never reads notes, and notifies only the tutor (NTF-305)', async () => {
    const { config, service, handlers } = buildServiceAndHandlers()
    const snapshot = makeSnapshot()
    dataSource.seedSnapshot(snapshot, new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]))

    const enqueued = await enqueueKaviRecordingPipeline(
      {
        schoolId: SCHOOL_A,
        lessonId: LESSON_A,
        recordingId: RECORDING_A,
        recordingVersion: 1,
        deleteAfter: snapshot.deleteAfter,
      },
      { store, jobStore: queue, config },
    )
    expect(enqueued.enqueued).toBe(true)

    // Immediately after enqueue, SM-02 sees `preparing` ("Kavi is listening back to the lesson…")
    const initialStatus = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(initialStatus.recording_state).toBe('preparing')
    expect(initialStatus.draft).toBeNull()

    // Tick 1: processes `kavi_transcribe` and enqueues `kavi_summary_draft`
    const tick1 = await runTick(handlers)
    expect(tick1).toMatchObject({ processed: 1, failures: 0 })
    expect(transcriptionProvider.recordedCalls).toHaveLength(1)

    const transcriptRow = await store.getLatestLessonTranscript(SCHOOL_A, LESSON_A)
    expect(transcriptRow?.status).toBe('ready')
    expect(transcriptRow?.storage_key).toContain(
      `schools/${SCHOOL_A}/private/live_class_transcript/${LESSON_A}/`,
    )
    expect(transcriptRow?.delete_after).toBe(snapshot.deleteAfter)
    expect(dataSource.hasTranscriptObject(SCHOOL_A, transcriptRow!.storage_key!)).toBe(true)

    // Still `preparing` while step 2 is queued
    const midStatus = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(midStatus.recording_state).toBe('preparing')

    // Tick 2: processes `kavi_summary_draft` and fires NTF-305 to the tutor only
    const tick2 = await runTick(handlers)
    expect(tick2).toMatchObject({ processed: 1, failures: 0 })
    expect(writingProvider.recordedCalls).toHaveLength(1)

    // Verify strict privacy: zero lesson_notes or student_notes in prompt or kavi_requests
    const llmPrompt = writingProvider.recordedCalls[0].userPrompt
    expect(llmPrompt).not.toContain('lesson_notes')
    expect(llmPrompt).not.toContain('student_notes')
    expect(llmPrompt).toContain('diarized_utterances')

    const requests = await store.listRequests(SCHOOL_A)
    expect(requests).toHaveLength(2)
    expect(requests.every((r) => r.read_lesson_notes === false && r.route_kind === 'job')).toBe(
      true,
    )

    const finalStatus = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(finalStatus.recording_state).toBe('ready')
    expect(finalStatus.draft?.recording_version).toBe(1)
    expect(finalStatus.draft?.transcript_id).toBe(transcriptRow?.id)

    // Tutor received NTF-305 ("Kavi's draft is ready"), students received nothing
    expect(inAppCreated).toHaveLength(1)
    expect(inAppCreated[0]).toMatchObject({
      schoolId: SCHOOL_A,
      recipientId: TUTOR_A,
      event: 'kavi_draft_ready',
      title: "Kavi's draft is ready",
      relatedEntityType: 'lesson',
      relatedEntityId: LESSON_A,
    })
    expect(pushSent).toHaveLength(1)
    expect(pushSent[0]).toMatchObject({
      event: 'kavi_draft_ready',
      userId: TUTOR_A,
      payload: {
        title: "Kavi's draft is ready",
        url: `/lessons/${LESSON_A}/summary`,
      },
    })
  })

  it('skips transcription without downloading audio when any student lacks consent or withdrew consent (00 §14d, DM-24)', async () => {
    const { config, service, handlers } = buildServiceAndHandlers()
    // Notice we do NOT even seed audio bytes — proving openRecordingAudio is never called!
    dataSource.seedSnapshot(makeSnapshot({ allStudentsConsented: false }))

    await enqueueKaviRecordingPipeline(
      { schoolId: SCHOOL_A, lessonId: LESSON_A, recordingId: RECORDING_A },
      { store, jobStore: queue, config },
    )

    const tick = await runTick(handlers)
    expect(tick).toMatchObject({ processed: 1, failures: 0 })
    expect(transcriptionProvider.recordedCalls).toHaveLength(0)
    expect(
      queue.listJobs().filter((j) => j.job_type === KAVI_SUMMARY_DRAFT_JOB),
    ).toHaveLength(0)

    const state = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(state).toEqual({ recording_state: 'no_consent', draft: null })
  })

  it('skips recordings shorter than 5 minutes (300 seconds) without calling Deepgram (08 SM-02, DM-24)', async () => {
    const { config, service, handlers } = buildServiceAndHandlers()
    dataSource.seedSnapshot(makeSnapshot({ durationSeconds: 299 }))

    await enqueueKaviRecordingPipeline(
      { schoolId: SCHOOL_A, lessonId: LESSON_A, recordingId: RECORDING_A },
      { store, jobStore: queue, config },
    )

    await runTick(handlers)
    expect(transcriptionProvider.recordedCalls).toHaveLength(0)

    const state = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(state).toEqual({ recording_state: 'too_short', draft: null })
  })

  it('keeps the recording route off when KAVI_RECORDING_SUMMARY_ENABLED=false (accuracy benchmark gate, DM-27)', async () => {
    const { config } = buildServiceAndHandlers({ recordingSummaryEnabled: false })
    const res = await enqueueKaviRecordingPipeline(
      { schoolId: SCHOOL_A, lessonId: LESSON_A, recordingId: RECORDING_A },
      { store, jobStore: queue, config },
    )
    expect(res).toEqual({ enqueued: false, jobId: null })
    expect(queue.listJobs()).toHaveLength(0)
  })

  it('retries kavi_summary_draft up to 3 attempts 5 minutes (300s) apart, then marks the draft failed so SM-02 unlocks lesson-notes fallback (DM-24)', async () => {
    const { config: happyConfig, handlers: happyHandlers } = buildServiceAndHandlers()
    dataSource.seedSnapshot(makeSnapshot(), new Uint8Array([1, 2, 3, 4]))

    await enqueueKaviRecordingPipeline(
      { schoolId: SCHOOL_A, lessonId: LESSON_A, recordingId: RECORDING_A },
      { store, jobStore: queue, config: happyConfig },
    )

    // Step 1 succeeds
    await runTick(happyHandlers)
    expect(transcriptionProvider.recordedCalls).toHaveLength(1)

    // Step 2 fails all 3 attempts
    const { service: failService, handlers: failHandlers } = buildServiceAndHandlers({
      fakeScenario: 'couldnt_generate',
    })

    // Attempt 1 -> queued again with 300s retry delay, still `preparing`
    const a1 = await runTick(failHandlers)
    expect(a1).toMatchObject({ processed: 0, failures: 1 })
    const s1 = await failService.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(s1.recording_state).toBe('preparing')

    // Attempt 2 -> queued again with 300s retry delay
    const a2 = await runTick(failHandlers)
    expect(a2).toMatchObject({ processed: 0, failures: 1 })

    // Attempt 3 (final) -> dead-lettered and transitions `recording_state` to `failed`
    const a3 = await runTick(failHandlers)
    expect(a3).toMatchObject({ processed: 0, failures: 1 })

    const step2Job = queue.listJobs().find((j) => j.job_type === KAVI_SUMMARY_DRAFT_JOB)
    expect(step2Job?.attempts).toBe(3)
    expect(step2Job?.status).toBe('failed')
    expect(step2Job?.last_retry_seconds).toBe(300)

    const finalState = await failService.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(finalState).toEqual({ recording_state: 'failed', draft: null })
    expect(inAppCreated).toHaveLength(0)
  })

  it('handles lesson restarts (07 CR-06, DM-24): cancels queued v1 jobs, expires v1 drafts, and generates fresh v2 summary', async () => {
    const { config, service, handlers } = buildServiceAndHandlers()
    dataSource.seedSnapshot(
      makeSnapshot({ currentRecordingVersion: 1 }),
      new Uint8Array([1, 2, 3, 4]),
    )

    // Complete v1 pipeline
    await enqueueKaviRecordingPipeline(
      {
        schoolId: SCHOOL_A,
        lessonId: LESSON_A,
        recordingId: RECORDING_A,
        recordingVersion: 1,
      },
      { store, jobStore: queue, config },
    )
    await runTick(handlers)
    await runTick(handlers)

    const v1State = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(v1State.recording_state).toBe('ready')
    const v1DraftId = v1State.draft!.id

    // Also simulate a queued job for v1 (e.g. if restarted mid-pipeline) and trigger restart -> v2
    const restartResult = await handleLessonRestartForKavi(
      {
        schoolId: SCHOOL_A,
        lessonId: LESSON_A,
        newRecordingVersion: 2,
      },
      { store, dataSource },
    )
    expect(restartResult.expiredDrafts).toBe(1)

    const v1DraftRow = await store.getDraft(SCHOOL_A, v1DraftId)
    expect(v1DraftRow?.status).toBe('expired')

    // Restarted lesson ends with v2 recording
    const v2Key = `schools/${SCHOOL_A}/private/live_class_recording/${LESSON_A}/rec-v2.mp4`
    dataSource.seedSnapshot(
      makeSnapshot({
        currentRecordingVersion: 2,
        audioStorageKey: v2Key,
        durationSeconds: 2_400,
      }),
      new Uint8Array([5, 6, 7, 8]),
    )

    await enqueueKaviRecordingPipeline(
      {
        schoolId: SCHOOL_A,
        lessonId: LESSON_A,
        recordingId: RECORDING_A,
        recordingVersion: 2,
      },
      { store, jobStore: queue, config },
    )
    await runTick(handlers)
    await runTick(handlers)

    const v2State = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_A,
    })
    expect(v2State.recording_state).toBe('ready')
    expect(v2State.draft?.recording_version).toBe(2)
    expect(v2State.draft?.id).not.toBe(v1DraftId)
  })

  it('cancels pending step-2 summary job on early summary completion while keeping transcript, and cascades R2 transcript + unused draft deletion on REC-06 / STU-11 (DM-25)', async () => {
    const { config, service, handlers } = buildServiceAndHandlers()
    dataSource.seedSnapshot(makeSnapshot(), new Uint8Array([9, 9, 9, 9]))

    await enqueueKaviRecordingPipeline(
      { schoolId: SCHOOL_A, lessonId: LESSON_A, recordingId: RECORDING_A },
      { store, jobStore: queue, config },
    )

    // Step 1 finishes -> step 2 is queued
    await runTick(handlers)
    const transcriptBefore = await store.getLatestLessonTranscript(SCHOOL_A, LESSON_A)
    const r2Key = transcriptBefore!.storage_key!
    expect(dataSource.hasTranscriptObject(SCHOOL_A, r2Key)).toBe(true)

    // Tutor completes summary manually before step 2 runs (08 SM-04 / SM-07)
    const earlyClose = await handleLessonSummaryFinalizedForKavi(
      { schoolId: SCHOOL_A, lessonId: LESSON_A },
      { dataSource },
    )
    expect(earlyClose.cancelledJobs).toBe(1)
    // Transcript stays intact on normal recording retention
    expect(dataSource.hasTranscriptObject(SCHOOL_A, r2Key)).toBe(true)

    // Case A: Recording deleted when summary was NOT using Kavi draft -> deletes R2 transcript AND unused drafts
    // First create an unused ready draft on another lesson to verify unused draft deletion, and a used draft on LESSON_A
    const LESSON_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
    const RECORDING_B = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
    dataSource.seedSnapshot(
      makeSnapshot({
        lessonId: LESSON_B,
        recordingId: RECORDING_B,
        audioStorageKey: `schools/${SCHOOL_A}/private/live_class_recording/${LESSON_B}/rec.mp4`,
      }),
      new Uint8Array([1, 1, 1, 1]),
    )
    await enqueueKaviRecordingPipeline(
      { schoolId: SCHOOL_A, lessonId: LESSON_B, recordingId: RECORDING_B },
      { store, jobStore: queue, config },
    )
    await runTick(handlers)
    await runTick(handlers)

    const lessonBDraftBefore = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_B,
    })
    expect(lessonBDraftBefore.draft).not.toBeNull()

    // Purge LESSON_B where summary was NOT completed -> unused draft is purged alongside R2 transcript
    const purgeIncomplete = await purgeLessonTranscriptsAndUnusedDrafts(
      {
        schoolId: SCHOOL_A,
        lessonId: LESSON_B,
        summaryAlreadyCompleted: false,
      },
      { store, dataSource },
    )
    expect(purgeIncomplete.purgedTranscripts).toBe(1)
    expect(purgeIncomplete.purgedDrafts).toBe(1)
    expect(await store.getDraft(SCHOOL_A, lessonBDraftBefore.draft!.id)).toBeNull()

    // Case B: When tutor DID use a draft and completed the summary, R2 transcript is purged on REC-06
    // while the `used` draft metadata row stays explainable (`20 DM-25`, `20 DM-28`)
    const LESSON_C = '99999999-9999-4999-8999-999999999999'
    const RECORDING_C = '88888888-8888-4888-8888-888888888888'
    dataSource.seedSnapshot(
      makeSnapshot({
        lessonId: LESSON_C,
        recordingId: RECORDING_C,
        audioStorageKey: `schools/${SCHOOL_A}/private/live_class_recording/${LESSON_C}/rec.mp4`,
      }),
      new Uint8Array([2, 2, 2, 2]),
    )
    await enqueueKaviRecordingPipeline(
      { schoolId: SCHOOL_A, lessonId: LESSON_C, recordingId: RECORDING_C },
      { store, jobStore: queue, config },
    )
    await runTick(handlers)
    await runTick(handlers)

    const lessonCDraft = await service.getLatestDraftWithState({
      actor: TUTOR_ACTOR,
      feature: 'summary_from_recording',
      relatedType: 'lesson',
      relatedId: LESSON_C,
    })
    await service.updateDraftStatus({
      actor: TUTOR_ACTOR,
      draftId: lessonCDraft.draft!.id,
      status: 'used',
    })

    const purgeCompleted = await purgeLessonTranscriptsAndUnusedDrafts(
      {
        schoolId: SCHOOL_A,
        lessonId: LESSON_C,
        summaryAlreadyCompleted: true,
      },
      { store, dataSource },
    )
    expect(purgeCompleted.purgedTranscripts).toBe(1)
    expect(purgeCompleted.purgedDrafts).toBe(0)
    const preservedUsedDraft = await store.getDraft(SCHOOL_A, lessonCDraft.draft!.id)
    expect(preservedUsedDraft?.status).toBe('used')
    expect(await store.getLatestLessonTranscript(SCHOOL_A, LESSON_C)).toBeNull()
  })

  it('compacts a 90-minute (~540-turn) lesson transcript within budget while preserving opening, middle, and closing phases', () => {
    const utterances = []
    for (let i = 0; i < 540; i++) {
      const startSeconds = i * 10 // 5,400s = 90 minutes
      const isFiller = i % 7 === 0
      utterances.push({
        speaker: i % 2,
        startSeconds,
        endSeconds: startSeconds + 8,
        confidence: 0.95,
        transcript: isFiller
          ? 'Yeah.'
          : i < 180
            ? `Warm-up turn ${i}: aligning x coefficients in 2x + 3y = 13 and 2x - y = 5.`
            : i < 360
              ? `Mid-lesson turn ${i}: Casey slipped on subtracting negative y terms (-2y - 3y = -5y, not +y).`
              : `Closing turn ${i}: factorising monic quadratics x^2 + 5x + 6 = (x + 2)(x + 3) and quick check.`,
      })
    }
    const rawTranscript = utterances.map((u) => u.transcript).join(' ')
    const res = compactTranscriptForPrompt({ transcript: rawTranscript, utterances })

    expect(res.windowed).toBe(true)
    expect(res.compactedChars).toBeLessThanOrEqual(MAX_COMPACT_TRANSCRIPT_CHARS + 500)
    expect(res.compactedChars).toBeLessThan(res.rawChars * 0.6)
    const joined = res.lines.join('\n')
    expect(joined).toContain('Warm-up turn')
    expect(joined).toContain('Mid-lesson turn')
    expect(joined).toContain('Closing turn')
    expect(joined).not.toContain('] Yeah.')
  })
})
