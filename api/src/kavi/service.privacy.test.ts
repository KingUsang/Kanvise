import { describe, expect, it } from 'vitest'
import { loadKaviConfig } from './config'
import { KAVI_STREAM_FEATURES, type KaviStreamInputMap } from './contracts'
import {
  KaviPrivacyViolationError,
  assertPrivacySafePromptContext,
  issueLessonNotesAccessGrant,
} from './privacy-guard'
import { FakeTranscriptionProvider, FakeWritingProvider } from './providers/fake'
import { type KaviActor, KaviService } from './service'
import { InMemoryKaviStore } from './store'

const SCHOOL_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const SCHOOL_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const TUTOR_A = '11111111-1111-4111-8111-111111111111'
const COURSE_1 = '22222222-2222-4222-8222-222222222222'
const LESSON_1 = '33333333-3333-4333-8333-333333333333'
const RECORDING_1 = '44444444-4444-4444-8444-444444444444'
const TOPIC_1 = '55555555-5555-4555-8555-555555555555'
const STUDENT_1 = '66666666-6666-4666-8666-666666666666'
const CHECK_1 = '77777777-7777-4777-8777-777777777777'
const ATTEMPT_1 = '88888888-8888-4888-8888-888888888888'
const HOMEWORK_1 = '99999999-9999-4999-8999-999999999999'
const SUBMISSION_1 = '12121212-1212-4212-8212-121212121212'

const actorA: KaviActor = {
  personId: TUTOR_A,
  schoolId: SCHOOL_A,
  role: 'admin',
}

const actorB: KaviActor = {
  personId: '90909090-9090-4090-8090-909090909090',
  schoolId: SCHOOL_B,
  role: 'admin',
}

const SAMPLE_INPUTS: KaviStreamInputMap = {
  course_plan: {
    course_id: COURSE_1,
    prompt: 'SS2 Mathematics course on linear equations, factorising quadratics, and graphs.',
  },
  regenerate_untouched_modules: {
    course_id: COURSE_1,
  },
  starting_check_questions: {
    course_id: COURSE_1,
    topic_ids: [TOPIC_1],
  },
  suggested_topic_order: {
    starting_check_id: CHECK_1,
    attempt_id: ATTEMPT_1,
  },
  lesson_plan: {
    lesson_id: LESSON_1,
    extra_context: 'Focus on subtracting negative coefficients in simultaneous equations',
  },
  summary_from_notes: {
    lesson_id: LESSON_1,
  },
  homework_suggestion: {
    lesson_id: LESSON_1,
  },
  homework_feedback: {
    homework_id: HOMEWORK_1,
    submission_id: SUBMISSION_1,
  },
  quiz_questions: {
    course_id: COURSE_1,
    topic_ids: [TOPIC_1],
    count: 5,
    difficulty: 'mixed',
  },
  ask_kavi: {
    student_id: STUDENT_1,
    question: 'How is Casey doing on simultaneous equations?',
  },
  suggestion_cards: {
    scope: 'dashboard',
    max_cards: 3,
  },
}

describe('Kavi hard privacy, consent, retry, and tenant isolation rules', () => {
  it('proves NO feature other than summary_from_notes can ever access or send lesson_notes (engineer-brief done rule)', async () => {
    const store = new InMemoryKaviStore()
    const fakeWriter = new FakeWritingProvider({ tickMs: 0 })
    const service = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test', KAVI_FAKE_TICK_MS: '1' }),
      store,
      writingProvider: fakeWriter,
    })

    // Wire a real lesson_notes context ONLY on summary_from_notes using its grant
    service.registerContextBuilder('summary_from_notes', async ({ input, lessonNotesGrant }) => {
      expect(lessonNotesGrant).not.toBeNull()
      expect(lessonNotesGrant?.lessonId).toBe(input.lesson_id)
      return {
        kind: 'ready',
        relatedType: 'lesson',
        relatedId: input.lesson_id,
        readLessonNotes: true,
        promptContext: {
          lesson_id: input.lesson_id,
          lesson_notes: 'SECRET_TUTOR_LESSON_NOTE_MARKER: practised elimination on 4 questions.',
          allowed_topic_ids: [TOPIC_1],
        },
        fixtureHints: { topicIds: [TOPIC_1] },
      }
    })

    // Run every stream feature and assert:
    // 1. Only summary_from_notes receives a LessonNotesAccessGrant
    // 2. Only summary_from_notes records read_lesson_notes=true or sends the marker
    // 3. Attempting to inject lesson_notes into any other feature throws KaviPrivacyViolationError
    for (const feature of KAVI_STREAM_FEATURES) {
      if (feature !== 'summary_from_notes') {
        expect(() =>
          issueLessonNotesAccessGrant({
            feature,
            routeKind: 'stream',
            schoolId: SCHOOL_A,
            lessonId: LESSON_1,
          }),
        ).toThrow(KaviPrivacyViolationError)

        expect(() =>
          assertPrivacySafePromptContext({
            feature,
            routeKind: 'stream',
            context: { lesson_notes: 'Should never pass' },
          }),
        ).toThrow(KaviPrivacyViolationError)
      }

      await service.runFeatureStream({
        actor: actorA,
        feature,
        input: SAMPLE_INPUTS[feature],
        callbacks: {
          onStatus: () => {},
          onItem: () => {},
          onDone: () => {},
          onError: () => {},
        },
      })
    }

    // Even summary_from_recording (job route) is strictly forbidden from reading lesson_notes
    expect(() =>
      assertPrivacySafePromptContext({
        feature: 'summary_from_recording',
        routeKind: 'job',
        context: { lesson_notes: 'Forbidden on recording summary' },
      }),
    ).toThrow(KaviPrivacyViolationError)

    const allRequests = await store.listRequests(SCHOOL_A)
    expect(allRequests).toHaveLength(KAVI_STREAM_FEATURES.length)

    for (const req of allRequests) {
      if (req.feature === 'summary_from_notes') {
        expect(req.read_lesson_notes).toBe(true)
      } else {
        expect(req.read_lesson_notes).toBe(false)
      }
    }

    for (const call of fakeWriter.recordedCalls) {
      if (call.feature === 'summary_from_notes') {
        expect(call.userPrompt).toContain('SECRET_TUTOR_LESSON_NOTE_MARKER')
      } else {
        expect(call.userPrompt).not.toContain('SECRET_TUTOR_LESSON_NOTE_MARKER')
        expect(call.userPrompt).not.toContain('lesson_notes')
      }
    }
  })

  it('blocks student_notes, emails, phone numbers, and unauthorized student names across features', () => {
    for (const feature of [...KAVI_STREAM_FEATURES, 'summary_from_recording'] as const) {
      expect(() =>
        assertPrivacySafePromptContext({
          feature,
          routeKind: feature === 'summary_from_recording' ? 'job' : 'stream',
          context: { student_notes: 'Gets anxious before tests' },
        }),
      ).toThrow(KaviPrivacyViolationError)

      expect(() =>
        assertPrivacySafePromptContext({
          feature,
          routeKind: feature === 'summary_from_recording' ? 'job' : 'stream',
          context: { detail: 'Contact student at casey@example.com' },
        }),
      ).toThrow(KaviPrivacyViolationError)

      expect(() =>
        assertPrivacySafePromptContext({
          feature,
          routeKind: feature === 'summary_from_recording' ? 'job' : 'stream',
          context: { student_phone: '+2348012345678' },
        }),
      ).toThrow(KaviPrivacyViolationError)
    }

    // Student first names forbidden in quiz_questions & course_plan, allowed in ask_kavi
    expect(() =>
      assertPrivacySafePromptContext({
        feature: 'quiz_questions',
        routeKind: 'stream',
        context: { student_first_name: 'Casey' },
      }),
    ).toThrow(KaviPrivacyViolationError)

    expect(() =>
      assertPrivacySafePromptContext({
        feature: 'ask_kavi',
        routeKind: 'stream',
        context: { student_first_name: 'Casey' },
      }),
    ).not.toThrow()
  })

  it('enforces recording consent, 5-minute (300s) floor, and CFG-K summary switch before transcribing', async () => {
    const store = new InMemoryKaviStore()
    const fakeTranscriber = new FakeTranscriptionProvider()
    const service = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test' }),
      store,
      transcriptionProvider: fakeTranscriber,
    })

    // 1. Missing consent -> skipped, 0 provider calls
    const noConsent = await service.transcribeRecordingWithGates({
      schoolId: SCHOOL_A,
      lessonId: LESSON_1,
      recordingId: RECORDING_1,
      recordingVersion: 1,
      allStudentsConsented: false,
      durationSeconds: 1_200,
      audio: new Uint8Array([1, 2, 3]),
      contentType: 'video/mp4',
    })
    expect(noConsent.outcome).toBe('skipped')
    expect(noConsent.transcriptRecord.skipped_reason).toBe('consent_missing')
    expect(fakeTranscriber.recordedCalls).toHaveLength(0)

    // 2. Under 5 minutes (299s) -> skipped, 0 provider calls
    const tooShort = await service.transcribeRecordingWithGates({
      schoolId: SCHOOL_A,
      lessonId: LESSON_1,
      recordingId: RECORDING_1,
      recordingVersion: 2,
      allStudentsConsented: true,
      durationSeconds: 299,
      audio: new Uint8Array([1, 2, 3]),
      contentType: 'video/mp4',
    })
    expect(tooShort.outcome).toBe('skipped')
    expect(tooShort.transcriptRecord.skipped_reason).toBe('too_short')
    expect(fakeTranscriber.recordedCalls).toHaveLength(0)

    // 3. Exactly 300s + all students consented -> transcribes & records ready row
    const ok = await service.transcribeRecordingWithGates({
      schoolId: SCHOOL_A,
      lessonId: LESSON_1,
      recordingId: RECORDING_1,
      recordingVersion: 3,
      allStudentsConsented: true,
      durationSeconds: 300,
      audio: new Uint8Array([1, 2, 3]),
      contentType: 'video/mp4',
    })
    expect(ok.outcome).toBe('ready')
    expect(ok.transcriptRecord.status).toBe('ready')
    expect(ok.transcriptRecord.speaker_count).toBe(2)
    expect(fakeTranscriber.recordedCalls).toHaveLength(1)

    // 4. CFG-K switch off -> skipped with kavi_off
    await store.updateAccountSettings(SCHOOL_A, { draft_lesson_summaries: false })
    const switchedOff = await service.transcribeRecordingWithGates({
      schoolId: SCHOOL_A,
      lessonId: LESSON_1,
      recordingId: RECORDING_1,
      recordingVersion: 4,
      allStudentsConsented: true,
      durationSeconds: 600,
      audio: new Uint8Array([1, 2, 3]),
      contentType: 'video/mp4',
    })
    expect(switchedOff.outcome).toBe('skipped')
    expect(switchedOff.transcriptRecord.skipped_reason).toBe('kavi_off')
    expect(fakeTranscriber.recordedCalls).toHaveLength(1)
  })

  it('retries once on invalid provider JSON schema, emits clear_items=true, and isolates tenants', async () => {
    const store = new InMemoryKaviStore()
    const fakeWriter = new FakeWritingProvider({ tickMs: 0 })
    const service = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test' }),
      store,
      writingProvider: fakeWriter,
    })

    const statuses: Array<{ state: string; clear_items: boolean }> = []
    let doneDraftId = ''

    await service.runFeatureStream({
      actor: actorA,
      feature: 'course_plan',
      input: SAMPLE_INPUTS.course_plan,
      fakeScenario: 'retry_once',
      callbacks: {
        onStatus: (ev) => statuses.push({ state: ev.state, clear_items: ev.clear_items }),
        onItem: () => {},
        onDone: (ev) => {
          doneDraftId = ev.draft_id
        },
        onError: () => {
          throw new Error('Expected retry_once to recover on second attempt')
        },
      },
    })

    expect(statuses).toEqual([
      { state: 'preparing', clear_items: false },
      { state: 'retrying', clear_items: true },
    ])
    expect(doneDraftId).toBeTruthy()
    expect(fakeWriter.recordedCalls).toHaveLength(2)
    expect(fakeWriter.recordedCalls[1].userPrompt).toContain('Previous output failed validation')

    const reqs = await store.listRequests(SCHOOL_A)
    expect(reqs[0].retried).toBe(true)
    expect(reqs[0].status).toBe('succeeded')

    // Tenant B must never see or mutate Tenant A's draft
    const tenantBLookup = await service.getLatestDraftWithState({
      actor: actorB,
      feature: 'course_plan',
      relatedType: 'course',
      relatedId: COURSE_1,
    })
    expect(tenantBLookup.draft).toBeNull()

    await expect(
      service.updateDraftStatus({
        actor: actorB,
        draftId: doneDraftId,
        status: 'used',
      }),
    ).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' })
  })
})
