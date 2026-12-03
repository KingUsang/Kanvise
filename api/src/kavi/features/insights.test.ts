import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runDurableJobs } from '../../jobs/durable-jobs'
import { mapApiError, requestIdMiddleware } from '../../lib/api-contract'
import { loadKaviConfig } from '../config'
import { InMemoryKaviJobQueue } from '../jobs/recording-summary'
import { FakeWritingProvider } from '../providers/fake'
import type { WritingProvider, WritingProviderRequest, WritingProviderResult } from '../providers/types'
import { KaviService } from '../service'
import { InMemoryKaviStore } from '../store'
import {
  InMemoryInsightsDataSource,
  createAskKaviContextBuilder,
  createKaviSuggestionRefreshJobHandlers,
  createSuggestionCardsContextBuilder,
  enqueueKaviSuggestionRefresh,
  filterCardsToVisibleCourses,
} from './insights'

const authState = vi.hoisted(() => ({
  user: { id: '11111111-1111-4111-8111-111111111111', role: 'admin' } as any,
  account: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    membershipId: 'm-1',
    role: 'admin',
  } as any,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {},
}))

vi.mock('../../middleware/auth', async () => {
  const actual = await vi.importActual<typeof import('../../middleware/auth')>(
    '../../middleware/auth',
  )
  return {
    ...actual,
    jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
    profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => {
      c.set('user', authState.user)
      await next()
    },
    accountContextMiddleware: async (c: any, next: () => Promise<void>) => {
      c.set('account', authState.account)
      await next()
    },
  }
})

import { createKaviRouter } from '../../routes/kavi'

const SCHOOL_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ADMIN_A = '11111111-1111-4111-8111-111111111111'
const TUTOR_MATH = '22222222-2222-4222-8222-222222222222'
const TUTOR_FRENCH = '33333333-3333-4333-8333-333333333333'
const STUDENT_CASEY = '44444444-4444-4444-8444-444444444444'
const STUDENT_NEW = '55555555-5555-4555-8555-555555555555'

const COURSE_MATH = '66666666-6666-4666-8666-666666666666'
const COURSE_FRENCH = '77777777-7777-4777-8777-777777777777'

const LESSON_1 = '88888888-8888-4888-8888-888888888881'
const LESSON_2 = '88888888-8888-4888-8888-888888888882'
const LESSON_NEXT = '88888888-8888-4888-8888-888888888883'
const TOPIC_ELIM = '99999999-9999-4999-8999-999999999991'
const TOPIC_FRENCH = '99999999-9999-4999-8999-999999999992'
const SUMMARY_MATH_1 = '10101010-1010-4010-8010-101010101001'
const SUMMARY_MATH_2 = '10101010-1010-4010-8010-101010101002'
const SUMMARY_FRENCH_1 = '10101010-1010-4010-8010-101010101003'
const STATUS_ROW_1 = '20202020-2020-4020-8020-202020202001'

function parseSseFrames(rawSse: string): Array<{ event: string; data: any }> {
  return rawSse
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      let event = 'message'
      const dataLines: string[] = []
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
      }
      return {
        event,
        data: dataLines.length > 0 ? JSON.parse(dataLines.join('\n')) : null,
      }
    })
}

describe('Phase 8 — Insights: Ask Kavi, ahead-of-time & on-demand suggestion cards, and usage rollups', () => {
  let store: InMemoryKaviStore
  let dataSource: InMemoryInsightsDataSource
  let queue: InMemoryKaviJobQueue
  let fakeWriter: FakeWritingProvider
  let service: KaviService
  let app: Hono

  beforeEach(() => {
    authState.user = { id: ADMIN_A, role: 'admin' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-admin', role: 'admin' }

    store = new InMemoryKaviStore()
    dataSource = new InMemoryInsightsDataSource()
    queue = new InMemoryKaviJobQueue()
    fakeWriter = new FakeWritingProvider({ tickMs: 2 })

    dataSource.seedCourseAssignment(SCHOOL_A, COURSE_MATH, [TUTOR_MATH])
    dataSource.seedCourseAssignment(SCHOOL_A, COURSE_FRENCH, [TUTOR_FRENCH])

    dataSource.seedStudent({
      schoolId: SCHOOL_A,
      studentId: STUDENT_CASEY,
      firstName: 'Casey',
      goal: 'Confident with simultaneous equations and quadratic factorising by end of term',
      courseIds: [COURSE_MATH, COURSE_FRENCH],
      completedSummaries: [
        {
          id: SUMMARY_MATH_1,
          courseId: COURSE_MATH,
          lessonId: LESSON_1,
          completedAt: '2026-11-20T16:00:00.000Z',
          whatWeCovered: ['Simultaneous linear equations by elimination'],
          whatWentWell: 'Casey aligned x-coefficients independently.',
          whatToWorkOn: 'Subtracting negative y-terms carefully.',
        },
        {
          id: SUMMARY_MATH_2,
          courseId: COURSE_MATH,
          lessonId: LESSON_2,
          completedAt: '2026-11-24T16:00:00.000Z',
          whatWeCovered: ['Simultaneous linear equations by elimination'],
          whatWentWell: 'Substituted solutions back to check.',
          whatToWorkOn: 'Still slipped on minus signs in question 4.',
        },
        {
          id: SUMMARY_FRENCH_1,
          courseId: COURSE_FRENCH,
          lessonId: '88888888-8888-4888-8888-888888888889',
          completedAt: '2026-11-25T16:00:00.000Z',
          whatWeCovered: ['Passé composé with avoir'],
          whatWentWell: 'Accurate regular past participles.',
          whatToWorkOn: 'Irregular verbs être and faire.',
        },
      ],
      topicStatuses: [
        {
          id: STATUS_ROW_1,
          courseId: COURSE_MATH,
          topicId: TOPIC_ELIM,
          topicTitle: 'Simultaneous linear equations by elimination',
          status: 'needs_work',
        },
      ],
      markedHomework: [],
      quizResults: [],
      startingCheckResults: [],
      attendance: [],
      upcomingLessons: [
        {
          id: LESSON_NEXT,
          courseId: COURSE_MATH,
          scheduledAt: '2026-12-01T15:00:00.000Z',
          topicTitle: null,
        },
      ],
    })

    dataSource.seedStudent({
      schoolId: SCHOOL_A,
      studentId: STUDENT_NEW,
      firstName: 'Ada',
      goal: null,
      courseIds: [COURSE_MATH],
      completedSummaries: [
        {
          id: '10101010-1010-4010-8010-101010101099',
          courseId: COURSE_MATH,
          lessonId: LESSON_1,
          completedAt: '2026-11-26T16:00:00.000Z',
          whatWeCovered: ['Indices'],
          whatWentWell: 'Good start.',
          whatToWorkOn: 'Negative indices.',
        },
      ],
      topicStatuses: [],
      markedHomework: [],
      quizResults: [],
      startingCheckResults: [],
      attendance: [],
      upcomingLessons: [],
    })

    service = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test', KAVI_FAKE_TICK_MS: '2' }),
      store,
      writingProvider: fakeWriter,
      authorizeStudentSuggestions: (actor, studentId) =>
        dataSource.authorizeStudentInsightsAccess(actor, studentId),
      filterStudentSuggestionCards: (cards, visibleCourseIds) =>
        filterCardsToVisibleCourses(cards, visibleCourseIds),
      contextBuilders: {
        ask_kavi: createAskKaviContextBuilder(dataSource),
        suggestion_cards: createSuggestionCardsContextBuilder(dataSource),
      },
    })

    app = new Hono()
    app.use('/*', requestIdMiddleware)
    app.onError(mapApiError)
    app.route('/kavi', createKaviRouter(service, { insightsDataSource: dataSource, jobStore: queue }))
  })

  it('streams grounded ask_kavi answers + suggestion cards, scopes tutor prompts strictly to assigned courses, and never reads notes (06 STU-05, DM-25)', async () => {
    // Switch caller to TUTOR_MATH (who teaches COURSE_MATH, NOT COURSE_FRENCH)
    authState.user = { id: TUTOR_MATH, role: 'tutor' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-math', role: 'tutor' }

    const res = await app.request('/kavi/ask_kavi/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        student_id: STUDENT_CASEY,
        question: 'How is Casey doing with simultaneous equations?',
      }),
    })
    expect(res.status).toBe(200)

    const frames = parseSseFrames(await res.text())
    const answerItem = frames.find((f) => f.event === 'item' && f.data.item_kind === 'answer')
    expect(answerItem).toBeDefined()

    const done = frames.find((f) => f.event === 'done')
    expect(done).toBeDefined()
    expect(done!.data.draft.based_on[0].source_id).toBe(SUMMARY_MATH_1)

    // Verify COURSE_FRENCH summary was NEVER leaked into TUTOR_MATH's prompt!
    const prompt = fakeWriter.recordedCalls[0].userPrompt
    expect(prompt).toContain(SUMMARY_MATH_1)
    expect(prompt).not.toContain(SUMMARY_FRENCH_1)
    expect(prompt).not.toContain('Passé composé')
    expect(prompt).not.toContain('student_notes')
    expect(prompt).not.toContain('lesson_notes')
  })

  it('returns not_enough (fewer_than_two_summaries) at $0 cost when a student has < 2 completed summaries, and 403 for unassigned tutors (06 STU-05)', async () => {
    const res = await app.request('/kavi/ask_kavi/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        student_id: STUDENT_NEW,
        question: 'How is Ada getting on so far?',
      }),
    })
    expect(res.status).toBe(200)
    const frames = parseSseFrames(await res.text())
    const errFrame = frames.find((f) => f.event === 'error')
    expect(errFrame?.data).toMatchObject({
      code: 'KAVI_NOT_ENOUGH',
      kind: 'not_enough',
      reason_code: 'fewer_than_two_summaries',
    })
    expect(fakeWriter.recordedCalls).toHaveLength(0)

    // Unassigned tutor (TUTOR_FRENCH does not teach STUDENT_NEW's COURSE_MATH) -> 403 FORBIDDEN
    authState.user = { id: TUTOR_FRENCH, role: 'tutor' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-fr', role: 'tutor' }

    const forbidden = await app.request('/kavi/ask_kavi/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        student_id: STUDENT_NEW,
        question: 'How is Ada doing?',
      }),
    })
    expect(forbidden.status).toBe(403)
  })

  it('rejects hallucinated citation source_ids via finalizeDraft and repairs on retry (20 DM-22)', async () => {
    let callCount = 0
    const hallucinatingThenGroundedWriter: WritingProvider = {
      providerName: 'fake',
      async generateStructured(req: WritingProviderRequest): Promise<WritingProviderResult> {
        return this.streamStructured(req)
      },
      async streamStructured(req: WritingProviderRequest): Promise<WritingProviderResult> {
        callCount += 1
        const badOrGoodId =
          callCount === 1 ? 'ffffffff-ffff-4fff-8fff-ffffffffffff' : SUMMARY_MATH_1
        return {
          provider: 'fake',
          model: 'fake',
          rawText: JSON.stringify({
            answer: 'Casey aligns coefficients well when solving by elimination.',
            based_on: [
              {
                source_type: 'lesson_summary',
                source_id: badOrGoodId,
                label: 'Summary of 20 Nov',
              },
            ],
            suggestions: [],
          }),
          inputTokens: 300,
          outputTokens: 90,
          retriedUpstream: false,
        }
      },
    }

    const customService = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test' }),
      store,
      writingProvider: hallucinatingThenGroundedWriter,
      contextBuilders: {
        ask_kavi: createAskKaviContextBuilder(dataSource),
      },
    })

    const customApp = new Hono()
    customApp.onError(mapApiError)
    customApp.route('/kavi', createKaviRouter(customService, { insightsDataSource: dataSource }))

    const res = await customApp.request('/kavi/ask_kavi/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        student_id: STUDENT_CASEY,
        question: 'How is Casey doing?',
      }),
    })
    const frames = parseSseFrames(await res.text())
    const retryStatus = frames.find(
      (f) => f.event === 'status' && f.data.state === 'retrying' && f.data.clear_items === true,
    )
    expect(retryStatus).toBeDefined()

    const done = frames.find((f) => f.event === 'done')
    expect(done?.data.draft.based_on[0].source_id).toBe(SUMMARY_MATH_1)
    expect(callCount).toBe(2)
  })

  it('supports BOTH ahead-of-time background suggestion jobs (kavi_suggestion_refresh) and on-demand refresh with strict per-tutor isolation (03 DB-06, DB-07)', async () => {
    const handlers = createKaviSuggestionRefreshJobHandlers({
      service,
      dataSource,
      logger: { warn: vi.fn(), error: vi.fn() },
    })

    // 1. Ahead-of-time: summary completion for TUTOR_MATH enqueues `kavi_suggestion_refresh`
    const queued = await enqueueKaviSuggestionRefresh(
      {
        schoolId: SCHOOL_A,
        tutorId: TUTOR_MATH,
        courseId: COURSE_MATH,
        trigger: 'summary_completed',
        sourceEntityId: SUMMARY_MATH_2,
      },
      { store, jobStore: queue },
    )
    expect(queued.enqueued).toBe(true)

    const jobResult = await runDurableJobs({
      handlers,
      store: queue,
      worker: 'worker-insights',
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    })
    expect(jobResult).toMatchObject({ processed: 1, failures: 0 })

    // TUTOR_MATH reads ready ahead-of-time dashboard cards at zero extra LLM calls!
    const callsBeforeGet = fakeWriter.recordedCalls.length
    authState.user = { id: TUTOR_MATH, role: 'tutor' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-math', role: 'tutor' }

    const mathDashRes = await app.request('/kavi/suggestions?scope=dashboard')
    expect(mathDashRes.status).toBe(200)
    const mathDashBody = await mathDashRes.json()
    expect(mathDashBody.data.cards).toHaveLength(1)
    expect(fakeWriter.recordedCalls).toHaveLength(callsBeforeGet)

    // TUTOR_FRENCH never sees TUTOR_MATH's dashboard cards (strict per-tutor scoping!)
    authState.user = { id: TUTOR_FRENCH, role: 'tutor' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-fr', role: 'tutor' }

    const frenchDashRes = await app.request('/kavi/suggestions?scope=dashboard')
    expect((await frenchDashRes.json()).data).toEqual({ draft_id: null, cards: [] })

    // 2. On-demand synchronous refresh (`POST /kavi/suggestions/refresh`, `mode: 'sync'`) for student scope
    authState.user = { id: ADMIN_A, role: 'admin' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-admin', role: 'admin' }

    const syncRefresh = await app.request('/kavi/suggestions/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        scope: 'student',
        student_id: STUDENT_CASEY,
        mode: 'sync',
      }),
    })
    expect(syncRefresh.status).toBe(200)
    const syncBody = await syncRefresh.json()
    expect(syncBody.data.status).toBe('ready')
    expect(syncBody.data.cards).toHaveLength(1)

    // On-demand async refresh (`mode: 'async'`) returns 202 queued
    const asyncRefresh = await app.request('/kavi/suggestions/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        scope: 'dashboard',
        course_id: COURSE_MATH,
        mode: 'async',
      }),
    })
    expect(asyncRefresh.status).toBe(202)
    expect((await asyncRefresh.json()).data.status).toBe('queued')

    // Upstream failure on refresh returns graceful `unavailable` + empty cards (03 DB-06: no error card)
    const failedRefresh = await app.request('/kavi/suggestions/refresh', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Kavi-Fake-Scenario': 'couldnt_generate',
      },
      body: JSON.stringify({ scope: 'dashboard', mode: 'sync' }),
    })
    expect(failedRefresh.status).toBe(200)
    expect((await failedRefresh.json()).data).toEqual({
      status: 'unavailable',
      draft_id: null,
      cards: [],
    })

    // 3. Feedback (`not_now` + `reason_chip`) on rule card AND daily `kavi_usage` rollup (`20 DM-27, DM-28`)
    const ruleFeedback = await app.request('/kavi/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rule_card_key: `rule:needs_work_twice:${STUDENT_CASEY}:${TOPIC_ELIM}`,
        feature: 'suggestion_cards',
        rating: 'not_now',
        reason_chip: 'already_planned',
      }),
    })
    expect(ruleFeedback.status).toBe(201)

    const today = new Date().toISOString().slice(0, 10)
    const usageRollup = await store.rollupDailyUsage(SCHOOL_A, today)
    expect(usageRollup.length).toBeGreaterThanOrEqual(1)
    const sugRollup = usageRollup.find((u) => u.feature === 'suggestion_cards')
    expect(sugRollup).toBeDefined()
    expect(sugRollup!.requests_count).toBeGreaterThanOrEqual(2)
    expect(sugRollup!.succeeded_count).toBeGreaterThanOrEqual(2)
  })
})
