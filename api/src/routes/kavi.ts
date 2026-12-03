import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { z } from 'zod'
import type { DurableJobStore } from '../jobs/durable-jobs'
import { ApiError, created, ok, uuidParam, validationError } from '../lib/api-contract'
import { supabase } from '../lib/supabase'
import {
  accountContextMiddleware,
  jwtVerificationMiddleware,
  profileResolutionMiddleware,
  requireMembershipRole,
} from '../middleware/auth'
import type { AccountContext, AppVariables } from '../types'
import {
  type KaviPublicDraft,
  type KaviStreamFeature,
  kaviDraftStatusUpdateSchema,
  kaviFeedbackCreateSchema,
  kaviLatestDraftQuerySchema,
  kaviSettingsPatchSchema,
  kaviStreamFeatureSchema,
  kaviStreamInputSchemas,
  kaviSuggestionRefreshRequestSchema,
  suggestionCardsScopeSchema,
} from '../kavi/contracts'
import {
  SupabaseAssessmentsDataSource,
  createQuizQuestionsContextBuilder,
  createStartingCheckQuestionsContextBuilder,
  createSuggestedTopicOrderContextBuilder,
} from '../kavi/features/assessments'
import {
  SupabaseCoursePlanDataSource,
  createCoursePlanContextBuilder,
  createRegenerateUntouchedModulesContextBuilder,
} from '../kavi/features/course-plan'
import {
  SupabaseHomeworkDataSource,
  createHomeworkFeedbackContextBuilder,
  createHomeworkSuggestionContextBuilder,
} from '../kavi/features/homework'
import {
  type InsightsDataSource,
  SupabaseInsightsDataSource,
  createAskKaviContextBuilder,
  createSuggestionCardsContextBuilder,
  filterCardsToVisibleCourses,
  refreshKaviSuggestionsOnDemand,
} from '../kavi/features/insights'
import {
  SupabaseLessonsDataSource,
  createLessonPlanContextBuilder,
  createSummaryFromNotesContextBuilder,
} from '../kavi/features/lessons'
import { notifyKaviDraftReady } from '../kavi/notifier'
import type { FakeScenario } from '../kavi/providers/types'
import { createSupabaseRelatedResourceAuthorizer } from '../kavi/resource-auth'
import {
  type KaviActor,
  KaviAccessError,
  KaviConcurrencyError,
  KaviConflictError,
  KaviService,
} from '../kavi/service'
import { type KaviDraftRecord, SupabaseKaviStore } from '../kavi/store'

export const KAVI_REQUEST_ID_HEADER = 'X-Kavi-Request-Id'

function toPublicDraftDto(record: KaviDraftRecord): KaviPublicDraft {
  return {
    id: record.id,
    request_id: record.request_id,
    feature: record.feature,
    related_type: record.related_type,
    related_id: record.related_id,
    recording_version: record.recording_version,
    transcript_id: record.transcript_id,
    output: record.output as any,
    draft: record.output as any,
    status: record.status,
    expires_at: record.expires_at,
    created_at: record.created_at,
  }
}

const FAKE_SCENARIO_HEADER = 'X-Kavi-Fake-Scenario'
const fakeScenarioSchema = z.enum([
  'happy',
  'retry_once',
  'couldnt_generate',
  'unreadable_work',
  'slow',
  'rate_limited',
])

function actorFromContext(c: { get: (key: any) => any }): KaviActor {
  const user = c.get('user')
  const account = c.get('account') as AccountContext
  return {
    personId: String(user.id),
    schoolId: account.id,
    role: account.role,
  }
}

function rethrowMappedKaviError(err: unknown): never {
  if (err instanceof KaviAccessError) {
    throw new ApiError(err.status, err.code, err.message)
  }
  if (err instanceof KaviConflictError) {
    throw new ApiError(err.status, err.code, err.message)
  }
  if (err instanceof KaviConcurrencyError) {
    throw new ApiError(
      409,
      'KAVI_STREAM_IN_PROGRESS',
      'Kavi is already drafting this for you. Wait for it to finish or press Stop first.',
    )
  }
  throw err
}

export function createKaviRouter(
  serviceInstance?: KaviService,
  options?: {
    insightsDataSource?: InsightsDataSource
    jobStore?: DurableJobStore
  },
) {
  const router = new Hono<{ Variables: AppVariables }>()
  let lazyService: KaviService | null = serviceInstance ?? null
  let lazyInsightsDataSource: InsightsDataSource | null = options?.insightsDataSource ?? null

  const getInsightsDataSource = (): InsightsDataSource => {
    if (!lazyInsightsDataSource) {
      lazyInsightsDataSource = new SupabaseInsightsDataSource(supabase as any)
    }
    return lazyInsightsDataSource
  }

  const getService = (): KaviService => {
    if (!lazyService) {
      const store = new SupabaseKaviStore(supabase as any)
      const coursePlanDataSource = new SupabaseCoursePlanDataSource(supabase as any)
      const assessmentsDataSource = new SupabaseAssessmentsDataSource(supabase as any)
      const lessonsDataSource = new SupabaseLessonsDataSource(supabase as any)
      const homeworkDataSource = new SupabaseHomeworkDataSource(supabase as any)
      const insightsDataSource = getInsightsDataSource()

      lazyService = new KaviService({
        store,
        authorizeRelatedResource: createSupabaseRelatedResourceAuthorizer({
          db: supabase as any,
          assessmentsDataSource,
          lessonsDataSource,
          insightsDataSource,
        }),
        authorizeStudentSuggestions: (actor, studentId) =>
          insightsDataSource.authorizeStudentInsightsAccess(actor, studentId),
        filterStudentSuggestionCards: (cards, visibleCourseIds) =>
          filterCardsToVisibleCourses(cards, visibleCourseIds),
        contextBuilders: {
          course_plan: createCoursePlanContextBuilder(coursePlanDataSource),
          regenerate_untouched_modules:
            createRegenerateUntouchedModulesContextBuilder(coursePlanDataSource),
          starting_check_questions:
            createStartingCheckQuestionsContextBuilder(assessmentsDataSource),
          suggested_topic_order:
            createSuggestedTopicOrderContextBuilder(assessmentsDataSource),
          quiz_questions: createQuizQuestionsContextBuilder(assessmentsDataSource),
          lesson_plan: createLessonPlanContextBuilder(lessonsDataSource),
          summary_from_notes: createSummaryFromNotesContextBuilder(lessonsDataSource),
          homework_suggestion: createHomeworkSuggestionContextBuilder(
            homeworkDataSource,
            store,
          ),
          homework_feedback: createHomeworkFeedbackContextBuilder(homeworkDataSource),
          ask_kavi: createAskKaviContextBuilder(insightsDataSource),
          suggestion_cards: createSuggestionCardsContextBuilder(insightsDataSource),
        },
        onBackgroundDraftReady: async ({
          schoolId,
          recipientPersonId,
          feature,
          relatedId,
          targetLabel,
        }) => {
          if (feature === 'course_plan' || feature === 'summary_from_recording') {
            await notifyKaviDraftReady({
              schoolId,
              recipientPersonId,
              feature,
              relatedId,
              targetLabel,
            })
          }
        },
      })
    }
    return lazyService
  }

  router.use('*', jwtVerificationMiddleware)
  router.use('*', profileResolutionMiddleware)
  router.use('*', accountContextMiddleware)
  router.use('*', requireMembershipRole('admin', 'tutor'))

  // GET /kavi/availability — configured state + CFG-K settings
  router.get('/availability', async (c) => {
    try {
      const data = await getService().getAvailability(actorFromContext(c))
      return ok(c, { data })
    } catch (err) {
      rethrowMappedKaviError(err)
    }
  })

  // PATCH /kavi/settings — update CFG-K account settings (admins / independent tutors)
  router.patch('/settings', async (c) => {
    const raw = await c.req.json().catch(() => null)
    const parsed = kaviSettingsPatchSchema.safeParse(raw)
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0]
      throw validationError('Invalid Kavi settings payload.', field ? String(field) : undefined)
    }
    try {
      const data = await getService().updateSettings(actorFromContext(c), parsed.data)
      return ok(c, { data })
    } catch (err) {
      rethrowMappedKaviError(err)
    }
  })

  // POST /kavi/:feature/stream — SSE stream for all 11 interactive features (DM-23)
  router.post('/:feature/stream', async (c) => {
    const featureParsed = kaviStreamFeatureSchema.safeParse(c.req.param('feature'))
    if (!featureParsed.success) {
      throw new ApiError(404, 'NOT_FOUND', 'Unknown Kavi feature.')
    }
    const feature: KaviStreamFeature = featureParsed.data

    const rawBody = await c.req.json().catch(() => null)
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw validationError('Request body must be a JSON object.')
    }

    const inputSchema = kaviStreamInputSchemas[feature]
    const parsedInput = inputSchema.safeParse(rawBody)
    if (!parsedInput.success) {
      const firstField = parsedInput.error.issues[0]?.path[0]
      throw validationError(
        'Check the request fields and try again.',
        firstField !== undefined ? String(firstField) : undefined,
      )
    }

    const service = getService()
    const actor = actorFromContext(c)

    let prepared: Awaited<ReturnType<KaviService['prepareFeatureStream']>>
    try {
      prepared = await service.prepareFeatureStream({
        actor,
        feature,
        input: parsedInput.data as any,
      })
    } catch (err) {
      rethrowMappedKaviError(err)
    }

    const rawScenario = c.req.header(FAKE_SCENARIO_HEADER)
    const scenarioParsed = rawScenario ? fakeScenarioSchema.safeParse(rawScenario) : null
    const fakeScenario: FakeScenario | undefined = scenarioParsed?.success
      ? scenarioParsed.data
      : undefined

    c.header('Cache-Control', 'no-cache, no-transform')
    c.header('X-Accel-Buffering', 'no')
    c.header(KAVI_REQUEST_ID_HEADER, prepared.slot.requestId)

    return streamSSE(c, async (stream) => {
      stream.onAbort(() => {
        prepared.slot.notifyClientDisconnected()
      })

      let eventCounter = 0
      const sendFrame = async (event: string, payload: unknown) => {
        if (stream.aborted) {
          throw new Error('sse_client_aborted')
        }
        eventCounter += 1
        await stream.writeSSE({
          id: String(eventCounter),
          event,
          data: JSON.stringify(payload),
        })
      }

      await service.runFeatureStream({
        actor,
        feature,
        input: parsedInput.data as any,
        prepared,
        fakeScenario,
        callbacks: {
          onStatus: (ev) => sendFrame('status', ev),
          onItem: (ev) => sendFrame('item', ev),
          onDone: (ev) => sendFrame('done', ev),
          onError: (ev) => sendFrame('error', ev),
        },
      })
    })
  })

  // POST /kavi/requests/:id/cancel — Explicit Stop button (DM-23)
  router.post('/requests/:id/cancel', uuidParam('id'), async (c) => {
    try {
      const data = await getService().cancelRequest(actorFromContext(c), c.req.param('id'))
      return ok(c, { data })
    } catch (err) {
      rethrowMappedKaviError(err)
    }
  })

  // GET /kavi/drafts/latest — Reload recovery & recording summary status (DM-23, DM-24)
  router.get('/drafts/latest', async (c) => {
    const parsed = kaviLatestDraftQuerySchema.safeParse({
      feature: c.req.query('feature'),
      related_type: c.req.query('related_type'),
      related_id: c.req.query('related_id'),
    })
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0]
      throw validationError('Invalid draft lookup query.', field ? String(field) : undefined)
    }
    try {
      const service = getService()
      const actor = actorFromContext(c)
      const rawState = await service.getLatestDraftWithState({
        actor,
        feature: parsed.data.feature,
        relatedType: parsed.data.related_type,
        relatedId: parsed.data.related_id,
      })
      const activeStream = service.getActiveStreamInfo({
        actor,
        feature: parsed.data.feature,
        relatedId: parsed.data.related_id,
      })
      const publicDraft = rawState.draft ? toPublicDraftDto(rawState.draft) : null
      const data =
        'recording_state' in rawState
          ? {
              recording_state: rawState.recording_state,
              in_progress: rawState.recording_state === 'preparing' || activeStream.in_progress,
              active_request_id: activeStream.active_request_id,
              draft: publicDraft,
            }
          : {
              in_progress: activeStream.in_progress,
              active_request_id: activeStream.active_request_id,
              draft: publicDraft,
            }
      return ok(c, { data })
    } catch (err) {
      rethrowMappedKaviError(err)
    }
  })

  // PATCH /kavi/drafts/:id/status — Mark draft used, partly_used, or discarded (DM-28)
  router.patch('/drafts/:id/status', uuidParam('id'), async (c) => {
    const raw = await c.req.json().catch(() => null)
    const parsed = kaviDraftStatusUpdateSchema.safeParse(raw)
    if (!parsed.success) {
      throw validationError('Invalid draft status update.', 'status')
    }
    try {
      const updated = await getService().updateDraftStatus({
        actor: actorFromContext(c),
        draftId: c.req.param('id'),
        status: parsed.data.status,
      })
      return ok(c, { data: { id: updated.id, status: updated.status } })
    } catch (err) {
      rethrowMappedKaviError(err)
    }
  })

  // GET /kavi/suggestions — Non-blocking read of ready suggestion cards (03 DB-06, 06 STU-05)
  router.get('/suggestions', async (c) => {
    const scopeParsed = suggestionCardsScopeSchema.safeParse(c.req.query('scope') ?? 'dashboard')
    if (!scopeParsed.success) {
      throw validationError('Invalid suggestions scope.', 'scope')
    }
    const studentId = c.req.query('student_id')
    if (scopeParsed.data === 'student') {
      if (!studentId || !z.uuid().safeParse(studentId).success) {
        throw validationError('student_id must be a valid UUID when scope is student.', 'student_id')
      }
    }
    try {
      const data = await getService().getReadySuggestions({
        actor: actorFromContext(c),
        scope: scopeParsed.data,
        studentId: studentId ?? undefined,
      })
      return ok(c, { data })
    } catch (err) {
      rethrowMappedKaviError(err)
    }
  })

  // POST /kavi/suggestions/refresh — On-demand or background suggestion refresh (03 DB-06, 06 STU-05)
  router.post('/suggestions/refresh', async (c) => {
    const raw = await c.req.json().catch(() => ({}))
    const parsed = kaviSuggestionRefreshRequestSchema.safeParse(raw ?? {})
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0]
      throw validationError(
        'Invalid suggestion refresh payload.',
        field ? String(field) : undefined,
      )
    }

    const rawScenario = c.req.header(FAKE_SCENARIO_HEADER)
    const scenarioParsed = rawScenario ? fakeScenarioSchema.safeParse(rawScenario) : null
    const fakeScenario: FakeScenario | undefined = scenarioParsed?.success
      ? scenarioParsed.data
      : undefined

    try {
      const service = getService()
      const data = await refreshKaviSuggestionsOnDemand({
        actor: actorFromContext(c),
        request: parsed.data,
        service,
        store: service.store,
        dataSource: getInsightsDataSource(),
        jobStore: options?.jobStore,
        fakeScenario,
      })
      if (data.status === 'queued') {
        return c.json({ data }, 202)
      }
      return ok(c, { data })
    } catch (err) {
      rethrowMappedKaviError(err)
    }
  })

  // POST /kavi/feedback — Thumbs up/down/not_now on Kavi drafts & rule cards (DM-27, DM-28)
  router.post('/feedback', async (c) => {
    const raw = await c.req.json().catch(() => null)
    const parsed = kaviFeedbackCreateSchema.safeParse(raw)
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0]
      throw validationError('Invalid feedback payload.', field ? String(field) : undefined)
    }
    try {
      const record = await getService().submitFeedback({
        actor: actorFromContext(c),
        body: parsed.data,
      })
      return created(c, { data: { id: record.id } })
    } catch (err) {
      rethrowMappedKaviError(err)
    }
  })

  return router
}

export const kaviRouter = createKaviRouter()
