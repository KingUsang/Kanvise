/**
 * TEMPORARY LOCAL KAVI TEST WORKBENCH (`http://localhost:3099`)
 *
 * Purpose:
 * Lets developers visually test all 12 Kavi features (live SSE streaming, Stop
 * cancellation, CFG-K settings, handwritten homework vision uploads, Deepgram
 * Nova-3 audio transcription -> summary pipeline, EdTech rubric scoring, and
 * USD cost accounting) in a browser WITHOUT modifying `web/` or requiring
 * unreleased Supabase migrations.
 *
 * Removal before final PR (if desired):
 *   Remove-Item api/src/scripts/kavi-lab.ts, api/src/scripts/kavi-lab-env.ts
 */
import './kavi-lab-env'
import fs from 'node:fs'
import path from 'node:path'
import { serve } from '@hono/node-server'
import dotenv from 'dotenv'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { runDurableJobs } from '../jobs/durable-jobs'
import {
  activeWritingKeyForConfig,
  type KaviProviderMode,
  type KaviRuntimeConfig,
  loadKaviConfig,
} from '../kavi/config'
import {
  type KaviFeature,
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
import { evaluateFeatureDraftQuality } from '../kavi/eval/rubrics'
import {
  InMemoryAssessmentsDataSource,
  createQuizQuestionsContextBuilder,
  createStartingCheckQuestionsContextBuilder,
  createSuggestedTopicOrderContextBuilder,
} from '../kavi/features/assessments'
import {
  InMemoryCoursePlanDataSource,
  createCoursePlanContextBuilder,
  createRegenerateUntouchedModulesContextBuilder,
} from '../kavi/features/course-plan'
import {
  InMemoryHomeworkDataSource,
  createHomeworkFeedbackContextBuilder,
  createHomeworkSuggestionContextBuilder,
} from '../kavi/features/homework'
import {
  InMemoryInsightsDataSource,
  createAskKaviContextBuilder,
  createKaviSuggestionRefreshJobHandlers,
  createSuggestionCardsContextBuilder,
  enqueueKaviSuggestionRefresh,
  filterCardsToVisibleCourses,
  refreshKaviSuggestionsOnDemand,
} from '../kavi/features/insights'
import {
  InMemoryLessonsDataSource,
  createLessonPlanContextBuilder,
  createSummaryFromNotesContextBuilder,
} from '../kavi/features/lessons'
import {
  InMemoryKaviJobQueue,
  InMemoryRecordingSummaryDataSource,
  KAVI_RECORDING_JOB_LEASE_SECONDS,
  KAVI_RECORDING_JOB_RETRY_SECONDS,
  createKaviRecordingJobHandlers,
  enqueueKaviRecordingPipeline,
} from '../kavi/jobs/recording-summary'
import type { FakeScenario } from '../kavi/providers/types'
import {
  type KaviActor,
  KaviAccessError,
  KaviConcurrencyError,
  KaviConflictError,
  KaviService,
} from '../kavi/service'
import { InMemoryKaviStore } from '../kavi/store'
import { ApiError, mapApiError, requestIdMiddleware, validationError } from '../lib/api-contract'
import type { MembershipRole } from '../types'

const LAB_PORT = Number(process.env.KAVI_LAB_PORT || 3099)

// Fixed UUIDs pre-seeded in memory so every feature works out-of-the-box
const SEED = {
  SCHOOL_ID: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  ADMIN_ID: '11111111-1111-4111-8111-111111111111',
  TUTOR_ID: '22222222-2222-4222-8222-222222222222',
  LEARNER_ID: '33333333-3333-4333-8333-333333333333',
  COURSE_ID: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  TOPIC_1: '10000000-0000-4000-8000-000000000001',
  TOPIC_2: '10000000-0000-4000-8000-000000000002',
  TOPIC_3: '10000000-0000-4000-8000-000000000003',
  MOD_USED: '70000000-0000-4000-8000-000000000001',
  MOD_UNTOUCHED_1: '70000000-0000-4000-8000-000000000002',
  MOD_UNTOUCHED_2: '70000000-0000-4000-8000-000000000003',
  CHECK_ID: '50000000-0000-4000-8000-000000000001',
  ATTEMPT_ID: '50000000-0000-4000-8000-000000000002',
  LESSON_ID: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  RECORDING_ID: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  HOMEWORK_ID: 'hhhhhhhh-hhhh-4hhh-8hhh-hhhhhhhhhhhh'.replace(/h/g, '8'),
  SUBMISSION_ID: '99999999-9999-4999-8999-999999999999',
  STUDENT_CASEY: '44444444-4444-4444-8444-444444444444',
  STUDENT_ADA_NEW: '55555555-5555-4555-8555-555555555555',
  SUMMARY_1: '10101010-1010-4010-8010-101010101001',
  SUMMARY_2: '10101010-1010-4010-8010-101010101002',
}

function resolveEnvFromDisk(): NodeJS.ProcessEnv {
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), 'api/.env'),
  ]
  const merged: NodeJS.ProcessEnv = { ...process.env }
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      const parsed = dotenv.parse(fs.readFileSync(file, 'utf8'))
      Object.assign(merged, parsed)
      break
    }
  }
  return merged
}

const store = new InMemoryKaviStore()
const queue = new InMemoryKaviJobQueue()
const coursePlanDS = new InMemoryCoursePlanDataSource()
const assessmentsDS = new InMemoryAssessmentsDataSource()
const lessonsDS = new InMemoryLessonsDataSource()
const homeworkDS = new InMemoryHomeworkDataSource()
const insightsDS = new InMemoryInsightsDataSource()
const recordingDS = new InMemoryRecordingSummaryDataSource()
recordingDS.attachJobQueue(queue)

const notificationLog: Array<{ at: string; title: string; recipient: string; url: string }> = []

let currentLessonNotes =
  'Covered solving simultaneous linear equations by elimination (Q1-Q6). Casey aligned coefficients cleanly on Q1-Q4, but mixed up negative signs when subtracting equations on Q5 and Q6.'
let currentHomeworkTypedAnswer =
  '1) 2x + y = 9 and x - y = 3 -> Adding gives 3x = 12 so x = 4, then y = 1.\n2) 3x - 2y = 7 and x - 2y = 1 -> Subtracting: 2x = 6 so x = 3, then 3 - 2y = 1 -> -2y = 2 -> y = -1.'
let currentHomeworkImages: Array<{
  key: string
  bytes: Uint8Array
  name: string
  contentType: string
}> = []

function seedAllFixtures() {
  coursePlanDS.seedTeachingContext(SEED.SCHOOL_ID, {
    teachingMode: 'team',
    audience: 'children_teens',
    classFormat: 'small_groups',
    subjects: ['Mathematics', 'Further Mathematics'],
  })
  coursePlanDS.seedCourse({
    id: SEED.COURSE_ID,
    schoolId: SEED.SCHOOL_ID,
    name: 'SS2 Further Mathematics',
    subject: 'Mathematics',
    description: 'Algebraic manipulation, simultaneous equations, quadratics, and coordinate geometry.',
    level: 'SS2',
    status: 'active',
  })
  coursePlanDS.assignTutor(SEED.SCHOOL_ID, SEED.COURSE_ID, SEED.TUTOR_ID)
  coursePlanDS.seedPlanModules(SEED.SCHOOL_ID, SEED.COURSE_ID, [
    {
      id: SEED.MOD_USED,
      title: 'Module 1: Simultaneous Linear Equations',
      description: 'Elimination and substitution methods.',
      whyThisOrder: 'Foundation before quadratics.',
      position: 0,
      isEdited: false,
      topics: [
        {
          id: SEED.TOPIC_1,
          title: 'Solving simultaneous linear equations by elimination',
          objectives: [
            'Align coefficients and eliminate one variable cleanly without sign errors',
            'Substitute back into both original equations to verify the solution',
          ],
          hasAnyStudentStatus: true,
          hasLinkedLesson: true,
        },
      ],
    },
    {
      id: SEED.MOD_UNTOUCHED_1,
      title: 'Module 2: Quadratics Draft',
      description: 'Placeholder draft module not yet taught or edited.',
      whyThisOrder: null,
      position: 1,
      isEdited: false,
      topics: [
        {
          id: SEED.TOPIC_2,
          title: 'Factorising monic and non-monic quadratic expressions',
          objectives: ['Factorise ax^2 + bx + c accurately and find roots'],
          hasAnyStudentStatus: false,
          hasLinkedLesson: false,
        },
      ],
    },
    {
      id: SEED.MOD_UNTOUCHED_2,
      title: 'Module 3: Coordinate Geometry Draft',
      description: 'Placeholder draft module not yet taught or edited.',
      whyThisOrder: null,
      position: 2,
      isEdited: false,
      topics: [
        {
          id: SEED.TOPIC_3,
          title: 'Gradient, midpoint, and equation of a straight line',
          objectives: ['Find gradient and y = mx + c from two points'],
          hasAnyStudentStatus: false,
          hasLinkedLesson: false,
        },
      ],
    },
  ])

  assessmentsDS.seedCourse({
    schoolId: SEED.SCHOOL_ID,
    courseId: SEED.COURSE_ID,
    name: 'SS2 Further Mathematics',
    subject: 'Mathematics',
    level: 'SS2',
    assignedTutorIds: [SEED.TUTOR_ID],
  })
  assessmentsDS.seedCourseTopics(SEED.SCHOOL_ID, SEED.COURSE_ID, [
    {
      id: SEED.TOPIC_1,
      title: 'Solving simultaneous linear equations by elimination',
      moduleTitle: 'Module 1',
      modulePosition: 0,
      position: 0,
      objectives: [
        'Align coefficients and eliminate one variable cleanly without sign errors',
        'Substitute back into both original equations to verify the solution',
      ],
    },
    {
      id: SEED.TOPIC_2,
      title: 'Factorising quadratic expressions',
      moduleTitle: 'Module 2',
      modulePosition: 1,
      position: 0,
      objectives: [
        'Identify factor pairs for monic and non-monic quadratics',
        'Solve quadratic equations by factorising',
      ],
    },
    {
      id: SEED.TOPIC_3,
      title: 'Equation of a straight line and gradients',
      moduleTitle: 'Module 3',
      modulePosition: 2,
      position: 0,
      objectives: ['Compute gradient between two points and write y = mx + c'],
    },
  ])

  assessmentsDS.seedStartingCheckAttempt({
    startingCheckId: SEED.CHECK_ID,
    attemptId: SEED.ATTEMPT_ID,
    schoolId: SEED.SCHOOL_ID,
    courseId: SEED.COURSE_ID,
    courseSubject: 'Mathematics',
    courseLevel: 'SS2',
    status: 'finished',
    outcomes: [
      {
        topicId: SEED.TOPIC_1,
        topicTitle: 'Solving simultaneous linear equations by elimination',
        modulePosition: 0,
        topicPosition: 0,
        result: 'didnt_know',
      },
      {
        topicId: SEED.TOPIC_2,
        topicTitle: 'Factorising quadratic expressions',
        modulePosition: 1,
        topicPosition: 0,
        result: 'not_sure_yet',
      },
      {
        topicId: SEED.TOPIC_3,
        topicTitle: 'Equation of a straight line and gradients',
        modulePosition: 2,
        topicPosition: 0,
        result: 'knew',
      },
    ],
  })

  lessonsDS.seedLessonForPlan(
    {
      lessonId: SEED.LESSON_ID,
      schoolId: SEED.SCHOOL_ID,
      courseId: SEED.COURSE_ID,
      tutorId: SEED.TUTOR_ID,
      lessonTopic: 'Solving simultaneous linear equations by elimination',
      durationMinutes: 45,
      linkedPlanTopic: {
        id: SEED.TOPIC_1,
        title: 'Solving simultaneous linear equations by elimination',
        objectives: [
          'Align coefficients and eliminate one variable cleanly without sign errors',
          'Substitute back into both original equations to verify the solution',
        ],
      },
      surroundingTopics: [
        { id: SEED.TOPIC_1, title: 'Solving simultaneous linear equations by elimination' },
        { id: SEED.TOPIC_2, title: 'Factorising quadratic expressions' },
      ],
      lastCompletedSummary: {
        whatWeCovered: ['Linear equations in one unknown'],
        whatToWorkOn: 'Checking negative signs when moving terms across the equals sign.',
      },
    },
    [SEED.TUTOR_ID],
  )

  syncLessonSummarySeed(false)
  syncHomeworkSeed()

  insightsDS.seedCourseAssignment(SEED.SCHOOL_ID, SEED.COURSE_ID, [SEED.TUTOR_ID])
  insightsDS.seedStudent({
    schoolId: SEED.SCHOOL_ID,
    studentId: SEED.STUDENT_CASEY,
    firstName: 'Casey',
    goal: 'Score an A in SS2 end-of-term Further Mathematics',
    courseIds: [SEED.COURSE_ID],
    completedSummaries: [
      {
        id: SEED.SUMMARY_1,
        courseId: SEED.COURSE_ID,
        lessonId: SEED.LESSON_ID,
        completedAt: '2026-11-20T16:00:00.000Z',
        whatWeCovered: ['Simultaneous linear equations by elimination'],
        whatWentWell: 'Casey aligned x-coefficients without hints on questions 1 to 4.',
        whatToWorkOn: 'Subtracting negative y-terms carefully when signs differ.',
      },
      {
        id: SEED.SUMMARY_2,
        courseId: SEED.COURSE_ID,
        lessonId: SEED.LESSON_ID,
        completedAt: '2026-11-24T16:00:00.000Z',
        whatWeCovered: ['Word problems leading to simultaneous equations'],
        whatWentWell: 'Translated rate and cost problems into equations accurately.',
        whatToWorkOn: 'Still slipped on minus signs when subtracting equation (2) from (1).',
      },
    ],
    topicStatuses: [
      {
        id: '20202020-2020-4020-8020-202020202001',
        courseId: SEED.COURSE_ID,
        topicId: SEED.TOPIC_1,
        topicTitle: 'Solving simultaneous linear equations by elimination',
        status: 'needs_work',
      },
      {
        id: '20202020-2020-4020-8020-202020202002',
        courseId: SEED.COURSE_ID,
        topicId: SEED.TOPIC_2,
        topicTitle: 'Factorising quadratic expressions',
        status: 'next',
      },
    ],
    markedHomework: [
      {
        id: '30303030-3030-4030-8030-303030303001',
        courseId: SEED.COURSE_ID,
        title: 'Elimination Practice Set A',
        markLabel: '4/6',
        feedback: 'Great setup; watch -2y - (+y) = -3y.',
        markedAt: '2026-11-25T12:00:00.000Z',
      },
    ],
    quizResults: [],
    startingCheckResults: [],
    attendance: [
      {
        id: '40404040-4040-4040-8040-404040404001',
        courseId: SEED.COURSE_ID,
        lessonId: SEED.LESSON_ID,
        status: 'attended',
        occurredAt: '2026-11-24T15:00:00.000Z',
      },
    ],
    upcomingLessons: [
      {
        id: SEED.LESSON_ID,
        courseId: SEED.COURSE_ID,
        scheduledAt: '2026-12-02T15:00:00.000Z',
        topicTitle: null,
      },
    ],
  })

  insightsDS.seedStudent({
    schoolId: SEED.SCHOOL_ID,
    studentId: SEED.STUDENT_ADA_NEW,
    firstName: 'Ada',
    goal: 'Build confidence in algebra',
    courseIds: [SEED.COURSE_ID],
    completedSummaries: [
      {
        id: '10101010-1010-4010-8010-101010101099',
        courseId: SEED.COURSE_ID,
        lessonId: SEED.LESSON_ID,
        completedAt: '2026-11-27T16:00:00.000Z',
        whatWeCovered: ['Introduction to linear equations'],
        whatWentWell: 'Solved single-step equations confidently.',
        whatToWorkOn: 'Two-step equations with fractions.',
      },
    ],
    topicStatuses: [],
    markedHomework: [],
    quizResults: [],
    startingCheckResults: [],
    attendance: [],
    upcomingLessons: [],
  })
}

function syncLessonSummarySeed(hasUsableRecording: boolean) {
  lessonsDS.seedLessonForSummary(
    {
      lessonId: SEED.LESSON_ID,
      schoolId: SEED.SCHOOL_ID,
      courseId: SEED.COURSE_ID,
      tutorId: SEED.TUTOR_ID,
      lessonTopic: 'Solving simultaneous linear equations by elimination',
      hasUsableRecordingSummaryRoute: hasUsableRecording,
      studentFirstNames: ['Casey'],
      courseTopics: [
        {
          id: SEED.TOPIC_1,
          title: 'Solving simultaneous linear equations by elimination',
          objectives: ['Align coefficients and eliminate one variable cleanly without sign errors'],
        },
        {
          id: SEED.TOPIC_2,
          title: 'Factorising quadratic expressions',
          objectives: ['Factorise monic quadratics'],
        },
      ],
      tickedObjectivesInLesson: [
        'Align coefficients and eliminate one variable cleanly without sign errors',
      ],
      quickCheckTotals: ['Quick check: 3 of 4 chose the right answer'],
      lastWhatToWorkOn: 'Checking negative signs when moving terms across the equals sign.',
    },
    currentLessonNotes,
    [SEED.TUTOR_ID],
  )
}

function syncHomeworkSeed() {
  homeworkDS.seedLesson(
    {
      lessonId: SEED.LESSON_ID,
      schoolId: SEED.SCHOOL_ID,
      courseId: SEED.COURSE_ID,
      tutorId: SEED.TUTOR_ID,
      lessonTopic: 'Solving simultaneous linear equations by elimination',
      courseTopics: [
        { id: SEED.TOPIC_1, title: 'Solving simultaneous linear equations by elimination' },
      ],
      completedSummary: {
        whatWentWell: 'Casey set up both equations and aligned coefficients.',
        whatToWorkOn: 'Subtracting negative terms on Q5 and Q6.',
      },
    },
    [SEED.TUTOR_ID],
  )

  for (const img of currentHomeworkImages) {
    homeworkDS.seedFileBytes(SEED.SCHOOL_ID, img.key, img.bytes)
  }

  homeworkDS.seedSubmission(
    {
      homeworkId: SEED.HOMEWORK_ID,
      submissionId: SEED.SUBMISSION_ID,
      schoolId: SEED.SCHOOL_ID,
      courseId: SEED.COURSE_ID,
      title: 'Elimination Method Practice (5 Questions)',
      instructions:
        'Solve each pair of simultaneous equations by elimination, showing every subtraction step clearly and checking your answer in both equations.',
      linkedTopicTitles: ['Solving simultaneous linear equations by elimination'],
      studentFirstName: 'Casey',
      typedAnswer: currentHomeworkTypedAnswer || null,
      files: currentHomeworkImages.map((i) => ({
        fileKey: i.key,
        contentType: i.contentType,
        sizeBytes: i.bytes.byteLength,
      })),
    },
    [SEED.TUTOR_ID],
  )
}

seedAllFixtures()

let activeModeOverride: KaviProviderMode | null = null
let activeService!: KaviService
let activeConfig!: KaviRuntimeConfig

function rebuildService(preferredMode?: KaviProviderMode): {
  mode: KaviProviderMode
  vendor: string
  writingModel: string
  transcribeModel: string
  hasWritingKey: boolean
  hasDeepgramKey: boolean
  warning?: string
} {
  const diskEnv = resolveEnvFromDisk()
  if (preferredMode) activeModeOverride = preferredMode

  let warning: string | undefined
  let cfg: KaviRuntimeConfig

  try {
    const requestedMode = activeModeOverride ?? (diskEnv.KAVI_PROVIDER_MODE as KaviProviderMode | undefined) ?? 'fake'
    cfg = loadKaviConfig({
      ...diskEnv,
      NODE_ENV: 'development',
      KAVI_PROVIDER_MODE: requestedMode,
      KAVI_RECORDING_SUMMARY_ENABLED: 'true',
      KAVI_FAKE_TICK_MS: '60',
    })
  } catch (err) {
    warning = err instanceof Error ? err.message : String(err)
    activeModeOverride = 'fake'
    cfg = loadKaviConfig({
      ...diskEnv,
      NODE_ENV: 'development',
      KAVI_PROVIDER_MODE: 'fake',
      KAVI_RECORDING_SUMMARY_ENABLED: 'true',
      KAVI_FAKE_TICK_MS: '60',
    })
  }

  activeConfig = cfg
  activeService = new KaviService({
    config: cfg,
    store,
    authorizeStudentSuggestions: (actor, studentId) =>
      insightsDS.authorizeStudentInsightsAccess(actor, studentId),
    filterStudentSuggestionCards: (cards, visibleCourseIds) =>
      filterCardsToVisibleCourses(cards, visibleCourseIds),
    contextBuilders: {
      course_plan: createCoursePlanContextBuilder(coursePlanDS),
      regenerate_untouched_modules: createRegenerateUntouchedModulesContextBuilder(coursePlanDS),
      starting_check_questions: createStartingCheckQuestionsContextBuilder(assessmentsDS),
      suggested_topic_order: createSuggestedTopicOrderContextBuilder(assessmentsDS),
      quiz_questions: createQuizQuestionsContextBuilder(assessmentsDS),
      lesson_plan: createLessonPlanContextBuilder(lessonsDS),
      summary_from_notes: createSummaryFromNotesContextBuilder(lessonsDS),
      homework_suggestion: createHomeworkSuggestionContextBuilder(homeworkDS, store),
      homework_feedback: createHomeworkFeedbackContextBuilder(homeworkDS),
      ask_kavi: createAskKaviContextBuilder(insightsDS),
      suggestion_cards: createSuggestionCardsContextBuilder(insightsDS),
    },
    onBackgroundDraftReady: ({ recipientPersonId, feature, relatedId, targetLabel }) => {
      notificationLog.unshift({
        at: new Date().toISOString(),
        title: feature === 'course_plan' ? "Kavi's plan is ready" : "Kavi's draft is ready",
        recipient: recipientPersonId,
        url:
          feature === 'course_plan'
            ? `/courses/${relatedId}?tab=plan (${targetLabel})`
            : `/lessons/${relatedId}/summary (${targetLabel})`,
      })
    },
  })

  return {
    mode: cfg.mode,
    vendor: cfg.mode === 'fake' ? 'fake' : cfg.writingVendor,
    writingModel: cfg.mode === 'fake' ? 'fake' : cfg.writingModel,
    transcribeModel: cfg.deepgramApiKey && cfg.mode === 'live' ? cfg.transcribeModel : 'fake',
    hasWritingKey: Boolean(activeWritingKeyForConfig(cfg)),
    hasDeepgramKey: Boolean(cfg.deepgramApiKey),
    warning,
  }
}

rebuildService()

function resolveLabActor(reqHeaders: (name: string) => string | undefined): KaviActor {
  const roleRaw = (reqHeaders('x-lab-role') || 'admin').toLowerCase()
  const role: MembershipRole =
    roleRaw === 'learner' ? 'learner' : roleRaw === 'tutor' ? 'tutor' : 'admin'
  const personId =
    role === 'admin' ? SEED.ADMIN_ID : role === 'tutor' ? SEED.TUTOR_ID : SEED.LEARNER_ID
  return {
    personId,
    schoolId: SEED.SCHOOL_ID,
    role,
  }
}

function mapKaviErr(err: unknown): never {
  if (err instanceof KaviAccessError) throw new ApiError(err.status, err.code, err.message)
  if (err instanceof KaviConflictError) throw new ApiError(err.status, err.code, err.message)
  if (err instanceof KaviConcurrencyError) {
    throw new ApiError(
      409,
      'KAVI_STREAM_IN_PROGRESS',
      'Kavi is already drafting this for you. Wait for it to finish or press Stop first.',
    )
  }
  throw err
}

const app = new Hono()
app.use('/*', requestIdMiddleware)
app.onError(mapApiError)

// ── Lab Control & Inspection Endpoints ───────────────────────────────────────

app.get('/lab/state', async (c) => {
  const diskEnv = resolveEnvFromDisk()
  const probeCfg = loadKaviConfig({ ...diskEnv, NODE_ENV: 'development', KAVI_PROVIDER_MODE: 'fake' })
  const today = new Date().toISOString().slice(0, 10)
  const [settings, requests, feedback, usage, latestTranscript] = await Promise.all([
    store.getAccountSettings(SEED.SCHOOL_ID),
    store.listRequests(SEED.SCHOOL_ID),
    store.listFeedback(SEED.SCHOOL_ID),
    store.rollupDailyUsage(SEED.SCHOOL_ID, today),
    store.getLatestLessonTranscript(SEED.SCHOOL_ID, SEED.LESSON_ID),
  ])

  return c.json({
    seed: SEED,
    runtime: {
      mode: activeConfig.mode,
      vendor: activeConfig.mode === 'fake' ? 'fake' : activeConfig.writingVendor,
      configuredVendorInEnv: probeCfg.writingVendor,
      writingModel: activeConfig.mode === 'fake' ? 'fake' : activeConfig.writingModel,
      transcribeProvider:
        activeConfig.mode === 'live' && activeConfig.deepgramApiKey ? 'deepgram' : 'fake',
      transcribeModel: activeConfig.transcribeModel,
      hasWritingKeyInEnv: Boolean(activeWritingKeyForConfig(probeCfg)),
      hasDeepgramKeyInEnv: Boolean(probeCfg.deepgramApiKey),
    },
    settings,
    lessonNotes: currentLessonNotes,
    homeworkSubmission: {
      typedAnswer: currentHomeworkTypedAnswer,
      attachedImages: currentHomeworkImages.map((i) => ({ name: i.name, bytes: i.bytes.byteLength })),
    },
    latestTranscript,
    notifications: notificationLog.slice(0, 10),
    requests: requests.slice(0, 20),
    feedback: feedback.slice(0, 15),
    usage,
  })
})

app.post('/lab/mode', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const mode: KaviProviderMode = body?.mode === 'live' ? 'live' : 'fake'
  const info = rebuildService(mode)
  return c.json({ data: info })
})

app.post('/lab/seed/lesson-notes', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  currentLessonNotes = typeof body?.lessonNotes === 'string' ? body.lessonNotes : ''
  const usableRecording = Boolean(body?.hasUsableRecording)
  syncLessonSummarySeed(usableRecording)
  return c.json({ ok: true, length: currentLessonNotes.trim().length })
})

app.post('/lab/seed/homework-submission', async (c) => {
  const form = await c.req.parseBody()
  currentHomeworkTypedAnswer = typeof form.typedAnswer === 'string' ? form.typedAnswer : ''
  if (form.clearImages === 'true') {
    currentHomeworkImages = []
  }
  const uploaded = form.image
  if (uploaded instanceof File && uploaded.size > 0) {
    const bytes = new Uint8Array(await uploaded.arrayBuffer())
    const ext = uploaded.name.split('.').pop()?.toLowerCase() || 'png'
    const key = `schools/${SEED.SCHOOL_ID}/private/submission/${SEED.SUBMISSION_ID}/${Date.now()}.${ext}`
    currentHomeworkImages = [
      { key, bytes, name: uploaded.name, contentType: uploaded.type || 'image/png' },
    ]
  }
  syncHomeworkSeed()
  return c.json({
    ok: true,
    typedAnswerLength: currentHomeworkTypedAnswer.length,
    images: currentHomeworkImages.map((i) => ({ name: i.name, bytes: i.bytes.byteLength })),
  })
})

app.post('/lab/evaluate-rubric', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const feature = body?.feature as KaviFeature
  const draft = body?.draft
  const settings = await store.getAccountSettings(SEED.SCHOOL_ID)
  const report = evaluateFeatureDraftQuality({
    feature,
    draft,
    settings,
    expectedLessonMinutes: feature === 'lesson_plan' ? 45 : undefined,
    allowedCitationSourceIds: [
      SEED.SUMMARY_1,
      SEED.SUMMARY_2,
      '20202020-2020-4020-8020-202020202001',
      '20202020-2020-4020-8020-202020202002',
      '30303030-3030-4030-8030-303030303001',
      '40404040-4040-4040-8040-404040404001',
    ],
  })
  return c.json({ data: report })
})

app.post('/lab/run-recording-pipeline', async (c) => {
  const form = await c.req.parseBody()
  const allConsented = form.allStudentsConsented !== 'false'
  const durationSeconds = Number(form.durationSeconds || 1800)
  const recordingVersion = Number(form.recordingVersion || 1)

  let audioBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])
  let contentType = 'video/mp4'
  const file = form.audioFile

  if (file instanceof File && file.size > 0) {
    audioBytes = new Uint8Array(await file.arrayBuffer())
    contentType = file.type || 'audio/wav'
  }

  const audioStorageKey = `schools/${SEED.SCHOOL_ID}/private/live_class_recording/${SEED.LESSON_ID}/v${recordingVersion}.media`
  recordingDS.seedSnapshot(
    {
      schoolId: SEED.SCHOOL_ID,
      lessonId: SEED.LESSON_ID,
      recordingId: SEED.RECORDING_ID,
      currentRecordingVersion: recordingVersion,
      lessonStatus: 'awaiting_summary',
      recordingStatus: 'ready',
      audioStorageKey,
      audioContentType: contentType,
      durationSeconds,
      deleteAfter: '2027-02-27T00:00:00.000Z',
      allStudentsConsented: allConsented,
      tutorId: SEED.TUTOR_ID,
      courseId: SEED.COURSE_ID,
      lessonTopic: 'Solving simultaneous linear equations by elimination',
      studentFirstNames: ['Casey'],
      courseTopics: [
        {
          id: SEED.TOPIC_1,
          title: 'Solving simultaneous linear equations by elimination',
          objectives: ['Align coefficients and eliminate one variable cleanly without sign errors'],
        },
        {
          id: SEED.TOPIC_2,
          title: 'Factorising quadratic expressions',
          objectives: ['Factorise monic quadratics'],
        },
      ],
      tickedObjectivesInLesson: [
        'Align coefficients and eliminate one variable cleanly without sign errors',
      ],
      quickCheckTotals: ['Quick check: 3 of 4 chose the right answer'],
      lastWhatToWorkOn: 'Watch negative signs when subtracting equations.',
    },
    audioBytes,
  )

  const notificationDeps: any = {
    repository: {
      resolveRecipients: async (schoolId: string, target: { recipientIds?: string[] }) =>
        (target.recipientIds ?? []).map((id) => ({ id, schoolId, email: 'tutor@kanvise.test' })),
      createInApp: async (row: any) => {
        notificationLog.unshift({
          at: new Date().toISOString(),
          title: row.title,
          recipient: row.recipientId,
          url: `/lessons/${row.relatedEntityId}/summary`,
        })
        return true
      },
    },
    sendPush: async () => ({ sent: 1, alreadySent: 0, skipped: 0, failures: [] }),
    sendEmail: async () => ({ sent: true }),
    logger: console,
  }

  const handlers = createKaviRecordingJobHandlers({
    service: activeService,
    store,
    dataSource: recordingDS,
    jobStore: queue,
    notificationDeps,
    config: activeConfig,
  })

  await enqueueKaviRecordingPipeline(
    {
      schoolId: SEED.SCHOOL_ID,
      lessonId: SEED.LESSON_ID,
      recordingId: SEED.RECORDING_ID,
      recordingVersion,
    },
    { store, jobStore: queue, config: activeConfig },
  )

  // Run step 1 (transcribe) then step 2 (summary draft)
  const step1 = await runDurableJobs({
    handlers,
    store: queue,
    worker: 'lab-worker',
    leaseSeconds: KAVI_RECORDING_JOB_LEASE_SECONDS,
    retryDelayForJob: () => KAVI_RECORDING_JOB_RETRY_SECONDS,
  })
  const step2 = await runDurableJobs({
    handlers,
    store: queue,
    worker: 'lab-worker',
    leaseSeconds: KAVI_RECORDING_JOB_LEASE_SECONDS,
    retryDelayForJob: () => KAVI_RECORDING_JOB_RETRY_SECONDS,
  })

  const state = await activeService.getLatestDraftWithState({
    actor: { personId: SEED.TUTOR_ID, schoolId: SEED.SCHOOL_ID, role: 'tutor' },
    feature: 'summary_from_recording',
    relatedType: 'lesson',
    relatedId: SEED.LESSON_ID,
  })
  const transcriptRow = await store.getLatestLessonTranscript(SEED.SCHOOL_ID, SEED.LESSON_ID)
  let transcriptContent = null
  if (transcriptRow?.storage_key) {
    transcriptContent = await recordingDS
      .readTranscriptObject(SEED.SCHOOL_ID, transcriptRow.storage_key)
      .catch(() => null)
  }

  return c.json({
    data: {
      step1,
      step2,
      recording_state: state.recording_state,
      transcriptRecord: transcriptRow,
      transcriptContent,
      draft: state.draft,
    },
  })
})

app.post('/lab/enqueue-ahead-suggestions', async (c) => {
  const actor = resolveLabActor((k) => c.req.header(k))
  const queued = await enqueueKaviSuggestionRefresh(
    {
      schoolId: actor.schoolId,
      tutorId: actor.personId,
      courseId: SEED.COURSE_ID,
      trigger: 'summary_completed',
      sourceEntityId: `manual-${Date.now()}`,
    },
    { store, jobStore: queue, config: activeConfig },
  )
  const handlers = createKaviSuggestionRefreshJobHandlers({
    service: activeService,
    dataSource: insightsDS,
    resolveActorRole: async () => (actor.role === 'admin' ? 'admin' : 'tutor'),
  })
  const ran = await runDurableJobs({ handlers, store: queue, worker: 'lab-worker' })
  const ready = await activeService.getReadySuggestions({ actor, scope: 'dashboard' })
  return c.json({ data: { queued, ran, ready } })
})

// ── Real Kavi API Endpoints Mounted on the Active Lab Service ────────────────

app.get('/kavi/availability', async (c) => {
  try {
    const actor = resolveLabActor((k) => c.req.header(k))
    return c.json({ data: await activeService.getAvailability(actor) })
  } catch (err) {
    mapKaviErr(err)
  }
})

app.patch('/kavi/settings', async (c) => {
  const parsed = kaviSettingsPatchSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) throw validationError('Invalid settings payload.')
  try {
    const actor = resolveLabActor((k) => c.req.header(k))
    return c.json({ data: await activeService.updateSettings(actor, parsed.data) })
  } catch (err) {
    mapKaviErr(err)
  }
})

app.post('/kavi/:feature/stream', async (c) => {
  const featureParsed = kaviStreamFeatureSchema.safeParse(c.req.param('feature'))
  if (!featureParsed.success) throw new ApiError(404, 'NOT_FOUND', 'Unknown Kavi feature.')
  const feature: KaviStreamFeature = featureParsed.data

  const rawBody = await c.req.json().catch(() => null)
  const parsedInput = kaviStreamInputSchemas[feature].safeParse(rawBody)
  if (!parsedInput.success) {
    throw validationError(parsedInput.error.issues[0]?.message || 'Invalid input.')
  }

  const actor = resolveLabActor((k) => c.req.header(k))
  const fakeScenario = (c.req.header('x-kavi-fake-scenario') || undefined) as
    | FakeScenario
    | undefined

  let prepared: Awaited<ReturnType<KaviService['prepareFeatureStream']>>
  try {
    prepared = await activeService.prepareFeatureStream({
      actor,
      feature,
      input: parsedInput.data as any,
    })
  } catch (err) {
    mapKaviErr(err)
  }

  c.header('Cache-Control', 'no-cache, no-transform')
  c.header('X-Accel-Buffering', 'no')

  return streamSSE(c, async (stream) => {
    stream.onAbort(() => prepared.slot.notifyClientDisconnected())
    let idx = 0
    const send = async (event: string, payload: unknown) => {
      if (stream.aborted) throw new Error('sse_aborted')
      idx += 1
      await stream.writeSSE({ id: String(idx), event, data: JSON.stringify(payload) })
    }
    await activeService.runFeatureStream({
      actor,
      feature,
      input: parsedInput.data as any,
      prepared,
      fakeScenario,
      callbacks: {
        onStatus: (ev) => send('status', ev),
        onItem: (ev) => send('item', ev),
        onDone: (ev) => send('done', ev),
        onError: (ev) => send('error', ev),
      },
    })
  })
})

app.post('/kavi/requests/:id/cancel', async (c) => {
  try {
    const actor = resolveLabActor((k) => c.req.header(k))
    return c.json({ data: await activeService.cancelRequest(actor, c.req.param('id')) })
  } catch (err) {
    mapKaviErr(err)
  }
})

app.get('/kavi/drafts/latest', async (c) => {
  const parsed = kaviLatestDraftQuerySchema.safeParse({
    feature: c.req.query('feature'),
    related_type: c.req.query('related_type'),
    related_id: c.req.query('related_id'),
  })
  if (!parsed.success) throw validationError('Invalid query.')
  try {
    const actor = resolveLabActor((k) => c.req.header(k))
    return c.json({
      data: await activeService.getLatestDraftWithState({
        actor,
        feature: parsed.data.feature,
        relatedType: parsed.data.related_type,
        relatedId: parsed.data.related_id,
      }),
    })
  } catch (err) {
    mapKaviErr(err)
  }
})

app.patch('/kavi/drafts/:id/status', async (c) => {
  const parsed = kaviDraftStatusUpdateSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) throw validationError('Invalid status.')
  try {
    const actor = resolveLabActor((k) => c.req.header(k))
    const updated = await activeService.updateDraftStatus({
      actor,
      draftId: c.req.param('id'),
      status: parsed.data.status,
    })
    return c.json({ data: { id: updated.id, status: updated.status } })
  } catch (err) {
    mapKaviErr(err)
  }
})

app.get('/kavi/suggestions', async (c) => {
  const scopeParsed = suggestionCardsScopeSchema.safeParse(c.req.query('scope') ?? 'dashboard')
  if (!scopeParsed.success) throw validationError('Invalid scope.')
  try {
    const actor = resolveLabActor((k) => c.req.header(k))
    return c.json({
      data: await activeService.getReadySuggestions({
        actor,
        scope: scopeParsed.data,
        studentId: c.req.query('student_id') ?? undefined,
      }),
    })
  } catch (err) {
    mapKaviErr(err)
  }
})

app.post('/kavi/suggestions/refresh', async (c) => {
  const parsed = kaviSuggestionRefreshRequestSchema.safeParse(await c.req.json().catch(() => ({})))
  if (!parsed.success) throw validationError('Invalid suggestion refresh payload.')
  const fakeScenario = (c.req.header('x-kavi-fake-scenario') || undefined) as
    | FakeScenario
    | undefined
  try {
    const actor = resolveLabActor((k) => c.req.header(k))
    const data = await refreshKaviSuggestionsOnDemand({
      actor,
      request: parsed.data,
      service: activeService,
      store,
      dataSource: insightsDS,
      jobStore: queue,
      fakeScenario,
    })
    return c.json({ data }, data.status === 'queued' ? 202 : 200)
  } catch (err) {
    mapKaviErr(err)
  }
})

app.post('/kavi/feedback', async (c) => {
  const parsed = kaviFeedbackCreateSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) throw validationError('Invalid feedback payload.')
  try {
    const actor = resolveLabActor((k) => c.req.header(k))
    const row = await activeService.submitFeedback({ actor, body: parsed.data })
    return c.json({ data: { id: row.id } }, 201)
  } catch (err) {
    mapKaviErr(err)
  }
})

// ── Single-Page Browser Workbench UI (`GET /`) ───────────────────────────────

const LAB_HTML = `<!doctype html>
<html lang="en-GB">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Kavi Local Test Workbench</title>
  <style>
    :root {
      --bg: #f8f9fb; --panel: #ffffff; --border: #e2e6ee; --text: #181c25;
      --muted: #5e6678; --accent: #3b49df; --accent-soft: #eef0ff;
      --ok: #137333; --ok-bg: #e6f4ea; --err: #b3261e; --err-bg: #fce8e6;
      --warn: #b06000; --warn-bg: #fef7e0;
    }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--text); font-size: 14px; line-height: 1.45; }
    header { background: var(--panel); border-bottom: 1px solid var(--border); padding: 12px 20px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; position: sticky; top: 0; z-index: 10; }
    .brand { font-weight: 700; font-size: 16px; display: flex; align-items: center; gap: 8px; }
    .badge { display: inline-flex; align-items: center; padding: 3px 8px; border-radius: 999px; font-size: 12px; font-weight: 600; background: var(--accent-soft); color: var(--accent); }
    .badge.ok { background: var(--ok-bg); color: var(--ok); }
    .badge.warn { background: var(--warn-bg); color: var(--warn); }
    .badge.err { background: var(--err-bg); color: var(--err); }
    .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    select, input, textarea, button { font: inherit; }
    select, input[type="text"], input[type="number"], textarea { border: 1px solid var(--border); border-radius: 8px; padding: 7px 10px; background: #fff; color: var(--text); }
    textarea { width: 100%; min-height: 82px; resize: vertical; }
    button { border: 1px solid var(--border); background: #fff; color: var(--text); padding: 7px 13px; border-radius: 8px; font-weight: 600; cursor: pointer; }
    button.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
    button.danger { background: var(--err); color: #fff; border-color: var(--err); }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    .layout { display: grid; grid-template-columns: 270px 1fr 360px; min-height: calc(100vh - 58px); }
    @media (max-width: 1180px) { .layout { grid-template-columns: 240px 1fr; } .right-col { grid-column: 1 / -1; border-top: 1px solid var(--border); } }
    .sidebar { background: var(--panel); border-right: 1px solid var(--border); padding: 14px 10px; overflow-y: auto; }
    .nav-group { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); margin: 12px 8px 6px; }
    .nav-btn { width: 100%; text-align: left; border: none; background: transparent; padding: 8px 10px; border-radius: 8px; font-weight: 500; display: flex; justify-content: space-between; align-items: center; margin-bottom: 2px; }
    .nav-btn:hover { background: #f1f3f9; }
    .nav-btn.active { background: var(--accent-soft); color: var(--accent); font-weight: 700; }
    .nav-spec { font-size: 11px; color: var(--muted); }
    .main { padding: 20px; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; }
    .right-col { background: var(--panel); border-left: 1px solid var(--border); padding: 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 14px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 12px; padding: 16px; }
    .card h2, .card h3 { margin: 0 0 8px; font-size: 16px; }
    .field { margin-bottom: 12px; }
    .field label { display: block; font-size: 12px; font-weight: 600; color: var(--muted); margin-bottom: 4px; }
    .row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
    .stream-item { border: 1px solid #d5daf7; background: #fafbff; border-radius: 10px; padding: 12px; margin-bottom: 10px; }
    .stream-item h4 { margin: 0 0 6px; font-size: 14px; color: var(--accent); }
    pre { background: #141720; color: #e6edf3; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 12px; margin: 0; max-height: 340px; }
    .log-row { font-size: 12px; border-bottom: 1px solid var(--border); padding: 6px 0; }
    .muted { color: var(--muted); font-size: 12px; }
    .alert { padding: 10px 12px; border-radius: 8px; font-weight: 500; }
    .alert.err { background: var(--err-bg); color: var(--err); }
    .alert.ok { background: var(--ok-bg); color: var(--ok); }
    .alert.warn { background: var(--warn-bg); color: var(--warn); }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span>Kavi Local Test Workbench</span>
      <span id="providerBadge" class="badge">Loading…</span>
      <span id="dgBadge" class="badge">Deepgram…</span>
    </div>
    <div class="toolbar">
      <button id="btnFakeMode" onclick="switchMode('fake')">Fake Mode ($0)</button>
      <button id="btnLiveMode" onclick="switchMode('live')">Reload .env &amp; Use Live Keys</button>
      <label class="muted">Role:
        <select id="roleSelect">
          <option value="admin">Admin / Solo Tutor</option>
          <option value="tutor">Agency Tutor (Assigned)</option>
          <option value="learner">Student / Learner (Tests 403!)</option>
        </select>
      </label>
      <label class="muted">Style:
        <select id="styleSelect" onchange="saveSettings()">
          <option value="structured">Structured</option>
          <option value="detailed">Detailed</option>
          <option value="concise">Concise</option>
        </select>
      </label>
      <label class="muted">Levels:
        <select id="levelSchemeSelect" onchange="saveSettings()">
          <option value="jss_ss">JSS1–SS3 (Nigeria)</option>
          <option value="year_1_13">Year 1–13 (UK)</option>
          <option value="grade_1_12">Grade 1–12</option>
          <option value="none">None</option>
        </select>
      </label>
      <label class="muted">Fault (Fake):
        <select id="scenarioSelect">
          <option value="happy">happy</option>
          <option value="retry_once">retry_once (schema repair)</option>
          <option value="couldnt_generate">couldnt_generate</option>
          <option value="unreadable_work">unreadable_work</option>
          <option value="slow">slow (test Stop button)</option>
        </select>
      </label>
    </div>
  </header>

  <div class="layout">
    <aside class="sidebar" id="featureNav"></aside>

    <main class="main">
      <div id="modeNotice"></div>
      <div class="card">
        <div class="row" style="justify-content:space-between">
          <div>
            <h2 id="featTitle">Course Plan</h2>
            <div class="muted" id="featSubtitle"></div>
          </div>
          <div class="row">
            <button class="primary" id="runBtn" onclick="runActiveFeature()">Stream with Kavi</button>
            <button class="danger" id="stopBtn" onclick="cancelActiveStream()" disabled>Stop</button>
          </div>
        </div>
        <hr style="border:none;border-top:1px solid var(--border);margin:14px 0" />
        <div id="formContainer"></div>
      </div>

      <div class="card">
        <div class="row" style="justify-content:space-between;margin-bottom:8px">
          <h3>Live Streamed Output &amp; Draft Preview</h3>
          <span id="streamStatusBadge" class="badge">Idle</span>
        </div>
        <div id="errorBox"></div>
        <div id="itemsContainer"><div class="muted">Press "Stream with Kavi" above to watch validated items stream in real time.</div></div>
        <div id="feedbackBar" style="display:none;margin-top:12px;padding-top:12px;border-top:1px solid var(--border)" class="row">
          <span class="muted">Rate this draft (DM-28):</span>
          <button onclick="sendFeedback('up')">👍 Helpful</button>
          <button onclick="sendFeedback('down','wrong_level')">👎 Wrong level</button>
          <button onclick="sendFeedback('down','too_long')">👎 Too long</button>
          <button onclick="markDraftUsed()">Mark Draft Used</button>
        </div>
      </div>

      <div class="card">
        <h3>EdTech Quality Rubric Check &amp; Raw Validated JSON</h3>
        <div id="rubricBox" class="muted" style="margin-bottom:10px">Runs automatically when a draft finishes.</div>
        <pre id="rawJsonBox">{}</pre>
      </div>
    </main>

    <aside class="right-col">
      <div>
        <div class="row" style="justify-content:space-between">
          <h3 style="margin:0;font-size:14px">Requests &amp; Cost Ledger</h3>
          <button onclick="refreshLabState()" style="padding:3px 8px;font-size:12px">Refresh</button>
        </div>
        <div id="requestsList" style="margin-top:8px"></div>
      </div>
      <div>
        <h3 style="margin:0 0 6px;font-size:14px">Daily Usage Rollup (kavi_usage)</h3>
        <div id="usageList" class="muted"></div>
      </div>
      <div>
        <h3 style="margin:0 0 6px;font-size:14px">Tutor Notifications (NTF-305)</h3>
        <div id="notifList" class="muted"></div>
      </div>
      <div>
        <h3 style="margin:0 0 6px;font-size:14px">Saved Feedback (kavi_feedback)</h3>
        <div id="feedbackList" class="muted"></div>
      </div>
    </aside>
  </div>

<script>
const FEATURES = [
  { group: 'Courses & Diagnostic', key: 'course_plan', title: '1. Course Plan', spec: '04 CRS-06', desc: 'Streams modules, topics, and objectives from a tutor prompt. Zero student data.' },
  { group: 'Courses & Diagnostic', key: 'regenerate_untouched_modules', title: '2. Tidy Untouched Modules', spec: '04 CRS-04', desc: 'Redrafts only untouched modules (locks Module 1 which has student progress).' },
  { group: 'Courses & Diagnostic', key: 'starting_check_questions', title: '3. Starting Check MCQs', spec: '04 DIAG-P', desc: 'Streams 2 diagnostic MCQs per chosen topic (UI adds 5th Not sure option).' },
  { group: 'Courses & Diagnostic', key: 'suggested_topic_order', title: '4. Suggested Topic Order', spec: '04 DIAG-R', desc: 'Orders topics needing teaching from completed starting-check results.' },
  { group: 'Lessons & Summaries', key: 'lesson_plan', title: '5. Lesson Plan', spec: '05 LP-01', desc: 'Timed lesson segments fitted within ±5 mins of scheduled lesson duration.' },
  { group: 'Lessons & Summaries', key: 'summary_from_recording', title: '6. Recording → Summary Job', spec: '08 SM-01 / DM-24', desc: 'Upload real audio/video to test Deepgram Nova-3 diarization + summary background jobs!' },
  { group: 'Lessons & Summaries', key: 'summary_from_notes', title: '7. Summary from Lesson Notes', spec: '08 SM-01', desc: 'The ONLY feature permitted to read private lesson_notes (>= 20 chars).' },
  { group: 'Homework & Quizzes', key: 'homework_suggestion', title: '8. Homework Suggestion', spec: '10 HW-01', desc: 'Drafts follow-up homework title and instructions from the lesson summary.' },
  { group: 'Homework & Quizzes', key: 'homework_feedback', title: '9. Homework Feedback + Vision', spec: '10 HW-05', desc: 'Upload handwritten student work image and/or typed answer. Never outputs a mark!' },
  { group: 'Homework & Quizzes', key: 'quiz_questions', title: '10. Quiz Questions', spec: '11 QZ-01', desc: 'Streams shuffle-safe 4-option MCQs with diagnostic distractors and explanations.' },
  { group: 'Student & Dashboard Insights', key: 'ask_kavi', title: '11. Ask Kavi (Student Page)', spec: '06 STU-05', desc: 'Grounded Q&A citing real summary IDs (blocks students with < 2 summaries at $0).' },
  { group: 'Student & Dashboard Insights', key: 'suggestion_cards', title: '12. Suggestion Cards', spec: '03 DB-06', desc: 'Test SSE stream, On-Demand Sync/Async refresh, and Ahead-of-Time background cards.' },
];

let labState = null;
let activeFeature = 'course_plan';
let activeRequestId = null;
let activeAbort = null;
let lastDraftId = null;

function renderNav() {
  const nav = document.getElementById('featureNav');
  let html = '';
  let lastGroup = '';
  for (const f of FEATURES) {
    if (f.group !== lastGroup) {
      lastGroup = f.group;
      html += '<div class="nav-group">' + f.group + '</div>';
    }
    html += '<button class="nav-btn ' + (f.key === activeFeature ? 'active' : '') + '" onclick="selectFeature(\\'' + f.key + '\\')">' +
      '<span>' + f.title + '</span><span class="nav-spec">' + f.spec + '</span></button>';
  }
  nav.innerHTML = html;
}

function selectFeature(key) {
  activeFeature = key;
  lastDraftId = null;
  document.getElementById('feedbackBar').style.display = 'none';
  document.getElementById('errorBox').innerHTML = '';
  document.getElementById('itemsContainer').innerHTML = '<div class="muted">Ready to run.</div>';
  document.getElementById('rawJsonBox').textContent = '{}';
  document.getElementById('rubricBox').textContent = 'Runs automatically when a draft finishes.';
  renderNav();
  renderForm();
}

function renderForm() {
  const meta = FEATURES.find(f => f.key === activeFeature);
  document.getElementById('featTitle').textContent = meta.title + ' (' + meta.spec + ')';
  document.getElementById('featSubtitle').textContent = meta.desc;
  const runBtn = document.getElementById('runBtn');
  runBtn.textContent = activeFeature === 'summary_from_recording' ? 'Run Transcribe + Summary Jobs' : 'Stream with Kavi';

  const s = labState?.seed || {};
  const c = document.getElementById('formContainer');

  if (activeFeature === 'course_plan') {
    c.innerHTML = \`
      <div class="field"><label>Course Description / Prompt (try &lt; 20 chars to see $0 not_enough check!)</label>
      <textarea id="f_prompt">SS2 Further Mathematics covering simultaneous linear equations by elimination, quadratic factorising and graphs, and coordinate geometry of straight lines.</textarea></div>
      <div class="field"><label>Target Level</label><input type="text" id="f_level" value="SS2" /></div>\`;
  } else if (activeFeature === 'regenerate_untouched_modules') {
    c.innerHTML = \`
      <div class="muted" style="margin-bottom:8px">Seeded Plan: <strong>Module 1</strong> has student statuses (LOCKED) · <strong>Modules 2 &amp; 3</strong> are untouched (ELIGIBLE).</div>
      <div class="field"><label>Optional Tutor Guidance</label>
      <textarea id="f_guidance">Make the quadratic and coordinate geometry objectives sharper with concrete worked algebraic steps.</textarea></div>\`;
  } else if (activeFeature === 'starting_check_questions') {
    c.innerHTML = \`
      <div class="field"><label>Topics Selected</label>
      <label><input type="checkbox" class="f_topic" value="\${s.TOPIC_1}" checked /> Simultaneous linear equations by elimination</label>
      <label><input type="checkbox" class="f_topic" value="\${s.TOPIC_2}" checked /> Factorising quadratic expressions</label></div>\`;
  } else if (activeFeature === 'suggested_topic_order') {
    c.innerHTML = \`<div class="muted">Uses seeded finished Starting Check Attempt (Topic 1: <code>didnt_know</code>, Topic 2: <code>not_sure_yet</code>, Topic 3: <code>knew</code>).</div>\`;
  } else if (activeFeature === 'lesson_plan') {
    c.innerHTML = \`
      <div class="muted" style="margin-bottom:8px">Scheduled Lesson Length: <strong>45 minutes</strong> · Linked Topic: Simultaneous equations by elimination.</div>
      <div class="field"><label>Extra Tutor Context</label>
      <textarea id="f_extra">Focus on avoiding sign mistakes when subtracting equations with negative y-terms. Include a quick exit check.</textarea></div>\`;
  } else if (activeFeature === 'summary_from_recording') {
    c.innerHTML = \`
      <div class="field"><label>Upload Real Lesson Audio/Video (.wav, .mp3, .mp4, .webm, .m4a) — Optional in Fake mode, used in Live Deepgram mode!</label>
      <input type="file" id="f_audio" accept="audio/*,video/*" /></div>
      <div class="row">
        <label><input type="checkbox" id="f_consent" checked /> Every student consented (00 §14d)</label>
        <label>Duration (seconds, min 300s): <input type="number" id="f_duration" value="1800" style="width:100px" /></label>
        <label>Recording Version: <input type="number" id="f_recver" value="1" style="width:70px" /></label>
      </div>\`;
  } else if (activeFeature === 'summary_from_notes') {
    c.innerHTML = \`
      <div class="field"><label>Private Lesson Notes (edit below — under 20 chars triggers $0 not_enough!)</label>
      <textarea id="f_notes">\${labState?.lessonNotes || ''}</textarea></div>
      <label><input type="checkbox" id="f_usable_rec" /> Simulate usable recording route active (blocks lesson_notes with 409!)</label>\`;
  } else if (activeFeature === 'homework_suggestion') {
    c.innerHTML = \`<div class="muted">Drafts a homework title &amp; student instructions from the completed lesson context on Simultaneous Equations.</div>\`;
  } else if (activeFeature === 'homework_feedback') {
    c.innerHTML = \`
      <div class="field"><label>Student Typed Answer (Casey)</label>
      <textarea id="f_hw_text">\${labState?.homeworkSubmission?.typedAnswer || ''}</textarea></div>
      <div class="field"><label>Attach Photo of Handwritten Work (.jpg, .png, .webp) — Vision tested in both Fake &amp; Live modes!</label>
      <input type="file" id="f_hw_img" accept="image/jpeg,image/png,image/webp,image/gif" /></div>\`;
  } else if (activeFeature === 'quiz_questions') {
    c.innerHTML = \`
      <div class="row" style="margin-bottom:10px">
        <label>Question Count: <select id="f_qcount"><option value="5">5</option><option value="1">1</option><option value="10">10</option></select></label>
        <label>Difficulty: <select id="f_qdiff"><option value="mixed">mixed</option><option value="easier">easier</option><option value="harder">harder</option></select></label>
      </div>
      <div class="field"><label>Topics</label>
      <label><input type="checkbox" class="f_qtopic" value="\${s.TOPIC_1}" checked /> Simultaneous linear equations by elimination</label>
      <label><input type="checkbox" class="f_qtopic" value="\${s.TOPIC_2}" checked /> Factorising quadratic expressions</label></div>\`;
  } else if (activeFeature === 'ask_kavi') {
    c.innerHTML = \`
      <div class="field"><label>Student</label>
      <select id="f_student">
        <option value="\${s.STUDENT_CASEY}">Casey (2 completed summaries — Ready)</option>
        <option value="\${s.STUDENT_ADA_NEW}">Ada (Only 1 summary — Tests $0 not_enough gate!)</option>
      </select></div>
      <div class="field"><label>Tutor Question</label>
      <input type="text" id="f_question" style="width:100%" value="How is Casey doing with simultaneous equations, and what keeps tripping her up?" /></div>\`;
  } else if (activeFeature === 'suggestion_cards') {
    c.innerHTML = \`
      <div class="row" style="margin-bottom:10px">
        <label>Scope: <select id="f_sscope"><option value="dashboard">dashboard</option><option value="student">student (Casey)</option></select></label>
        <button type="button" onclick="testOnDemandRefresh('sync')">Test POST /suggestions/refresh (Sync)</button>
        <button type="button" onclick="testAheadOfTimeJob()">Run Ahead-of-Time Background Job + GET /suggestions</button>
      </div>\`;
  }
}

function commonHeaders() {
  return {
    'content-type': 'application/json',
    'x-lab-role': document.getElementById('roleSelect').value,
    'x-kavi-fake-scenario': document.getElementById('scenarioSelect').value,
  };
}

async function switchMode(mode) {
  const res = await fetch('/lab/mode', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode }) });
  const body = await res.json();
  const notice = document.getElementById('modeNotice');
  if (body.data?.warning) {
    notice.innerHTML = '<div class="alert warn">Could not activate Live writing mode: ' + body.data.warning +
      '<br/>Tip: Add a free Groq key (console.groq.com/keys, no card needed) or an active OpenAI / Anthropic / OpenRouter key in <code>api/.env</code>, save, and click "Reload .env &amp; Use Live Keys".</div>';
  } else {
    notice.innerHTML = '';
  }
  await refreshLabState();
}

async function saveSettings() {
  const res = await fetch('/kavi/settings', {
    method: 'PATCH',
    headers: commonHeaders(),
    body: JSON.stringify({
      writing_style: document.getElementById('styleSelect').value,
      level_scheme: document.getElementById('levelSchemeSelect').value,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    alert('Settings error (' + res.status + '): ' + (err.error || 'Forbidden'));
  }
  await refreshLabState();
}

async function runActiveFeature() {
  document.getElementById('errorBox').innerHTML = '';
  document.getElementById('itemsContainer').innerHTML = '';
  document.getElementById('rawJsonBox').textContent = '{}';
  document.getElementById('feedbackBar').style.display = 'none';

  if (activeFeature === 'summary_from_recording') {
    return runRecordingJobFlow();
  }

  const s = labState.seed;
  let payload = {};

  if (activeFeature === 'course_plan') {
    payload = { course_id: s.COURSE_ID, prompt: document.getElementById('f_prompt').value, level: document.getElementById('f_level').value || null };
  } else if (activeFeature === 'regenerate_untouched_modules') {
    payload = { course_id: s.COURSE_ID, guidance: document.getElementById('f_guidance').value || null };
  } else if (activeFeature === 'starting_check_questions') {
    const topics = [...document.querySelectorAll('.f_topic:checked')].map(el => el.value);
    payload = { course_id: s.COURSE_ID, topic_ids: topics };
  } else if (activeFeature === 'suggested_topic_order') {
    payload = { starting_check_id: s.CHECK_ID, attempt_id: s.ATTEMPT_ID };
  } else if (activeFeature === 'lesson_plan') {
    payload = { lesson_id: s.LESSON_ID, extra_context: document.getElementById('f_extra').value || null };
  } else if (activeFeature === 'summary_from_notes') {
    await fetch('/lab/seed/lesson-notes', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        lessonNotes: document.getElementById('f_notes').value,
        hasUsableRecording: document.getElementById('f_usable_rec').checked,
      }),
    });
    payload = { lesson_id: s.LESSON_ID };
  } else if (activeFeature === 'homework_suggestion') {
    payload = { lesson_id: s.LESSON_ID };
  } else if (activeFeature === 'homework_feedback') {
    const fd = new FormData();
    fd.append('typedAnswer', document.getElementById('f_hw_text').value);
    const imgInput = document.getElementById('f_hw_img');
    if (imgInput.files && imgInput.files[0]) fd.append('image', imgInput.files[0]);
    else fd.append('clearImages', 'true');
    await fetch('/lab/seed/homework-submission', { method: 'POST', body: fd });
    payload = { homework_id: s.HOMEWORK_ID, submission_id: s.SUBMISSION_ID };
  } else if (activeFeature === 'quiz_questions') {
    const topics = [...document.querySelectorAll('.f_qtopic:checked')].map(el => el.value);
    payload = {
      course_id: s.COURSE_ID,
      topic_ids: topics,
      count: Number(document.getElementById('f_qcount').value),
      difficulty: document.getElementById('f_qdiff').value,
    };
  } else if (activeFeature === 'ask_kavi') {
    payload = { student_id: document.getElementById('f_student').value, question: document.getElementById('f_question').value };
  } else if (activeFeature === 'suggestion_cards') {
    const scope = document.getElementById('f_sscope').value;
    payload = scope === 'student' ? { scope: 'student', student_id: s.STUDENT_CASEY } : { scope: 'dashboard' };
  }

  activeAbort = new AbortController();
  document.getElementById('runBtn').disabled = true;
  document.getElementById('stopBtn').disabled = false;
  setStreamBadge('Streaming…', 'warn');

  try {
    const res = await fetch('/kavi/' + activeFeature + '/stream', {
      method: 'POST',
      headers: commonHeaders(),
      body: JSON.stringify(payload),
      signal: activeAbort.signal,
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      showError('HTTP ' + res.status + ' (' + (errBody.code || 'ERROR') + '): ' + (errBody.error || 'Request rejected'));
      setStreamBadge('HTTP ' + res.status, 'err');
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const parts = buffer.split(/\\r?\\n\\r?\\n/);
      buffer = parts.pop() || '';
      for (const block of parts) {
        if (!block.trim()) continue;
        let evName = 'message';
        const dataLines = [];
        for (const line of block.split(/\\r?\\n/)) {
          if (line.startsWith('event:')) evName = line.slice(6).trim();
          if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;
        handleSseEvent(evName, JSON.parse(dataLines.join('\\n')));
      }
    }
  } catch (err) {
    if (err.name !== 'AbortError') showError(err.message);
  } finally {
    document.getElementById('runBtn').disabled = false;
    document.getElementById('stopBtn').disabled = true;
    activeRequestId = null;
    await refreshLabState();
  }
}

function handleSseEvent(event, data) {
  if (event === 'status') {
    activeRequestId = data.request_id;
    if (data.clear_items) {
      document.getElementById('itemsContainer').innerHTML = '<div class="alert warn">Schema repair retry triggered — clearing partial items and retrying…</div>';
    }
    setStreamBadge(data.state, 'warn');
  } else if (event === 'item') {
    appendStreamItem(data.item_kind, data.item);
  } else if (event === 'done') {
    lastDraftId = data.draft_id;
    setStreamBadge('Done · ' + data.model, 'ok');
    document.getElementById('rawJsonBox').textContent = JSON.stringify(data.draft, null, 2);
    document.getElementById('feedbackBar').style.display = 'flex';
    evaluateRubric(activeFeature, data.draft);
  } else if (event === 'error') {
    setStreamBadge(data.kind, 'err');
    showError(data.code + ' (' + data.kind + (data.reason_code ? ' / ' + data.reason_code : '') + '): ' + data.error);
  }
}

function appendStreamItem(kind, item) {
  const box = document.getElementById('itemsContainer');
  const div = document.createElement('div');
  div.className = 'stream-item';
  if (kind === 'module') {
    div.innerHTML = '<h4>Module: ' + esc(item.title) + '</h4><div>' + esc(item.description) + '</div><div class="muted">Why this order: ' + esc(item.why_this_order) + '</div><ul>' +
      item.topics.map(t => '<li><strong>' + esc(t.title) + '</strong>: ' + t.objectives.map(esc).join('; ') + '</li>').join('') + '</ul>';
  } else if (kind === 'module_proposal') {
    div.innerHTML = '<h4>Replace ' + esc(item.original_title) + ' → ' + esc(item.replacement.title) + '</h4><div>' + esc(item.replacement.description) + '</div>';
  } else if (kind === 'question') {
    div.innerHTML = '<h4>Question: ' + esc(item.stem) + '</h4><ol type="A">' +
      item.options.map((o, i) => '<li style="' + (i === item.correct_index ? 'font-weight:700;color:var(--ok)' : '') + '">' + esc(o) + (i === item.correct_index ? ' ✓' : '') + '</li>').join('') +
      '</ol>' + (item.explanation ? '<div class="muted">Explanation: ' + esc(item.explanation) + '</div>' : '<div class="muted">+ 5th greyed option added by UI: Not sure</div>');
  } else if (kind === 'answer') {
    div.innerHTML = '<h4>Kavi Answer</h4><div>' + esc(item.answer) + '</div><div class="muted" style="margin-top:6px">Based on: ' +
      item.based_on.map(c => '[' + esc(c.label) + ' · ' + c.source_id.slice(0, 8) + ']').join(', ') + '</div>';
  } else if (kind === 'suggestion_card') {
    div.innerHTML = '<h4>Kavi’s pick: ' + esc(item.headline) + '</h4><div class="muted">' + esc(item.evidence_label) + ' · Action: <code>' + esc(item.action.kind) + '</code></div>';
  } else {
    div.innerHTML = '<h4>' + esc(kind) + '</h4><pre>' + esc(JSON.stringify(item, null, 2)) + '</pre>';
  }
  box.appendChild(div);
}

async function cancelActiveStream() {
  if (activeRequestId) {
    await fetch('/kavi/requests/' + activeRequestId + '/cancel', { method: 'POST', headers: commonHeaders() });
  }
  if (activeAbort) activeAbort.abort();
  setStreamBadge('Cancelled (Stopped)', 'err');
}

async function runRecordingJobFlow() {
  document.getElementById('runBtn').disabled = true;
  setStreamBadge('Running Durable Jobs…', 'warn');
  try {
    const fd = new FormData();
    fd.append('allStudentsConsented', String(document.getElementById('f_consent').checked));
    fd.append('durationSeconds', document.getElementById('f_duration').value);
    fd.append('recordingVersion', document.getElementById('f_recver').value);
    const audioInput = document.getElementById('f_audio');
    if (audioInput.files && audioInput.files[0]) {
      fd.append('audioFile', audioInput.files[0]);
    }
    const res = await fetch('/lab/run-recording-pipeline', { method: 'POST', body: fd });
    const body = await res.json();
    if (!res.ok) {
      showError(body.error || 'Recording job failed');
      setStreamBadge('Failed', 'err');
      return;
    }
    const d = body.data;
    setStreamBadge('recording_state: ' + d.recording_state, d.recording_state === 'ready' ? 'ok' : 'warn');
    document.getElementById('rawJsonBox').textContent = JSON.stringify(d, null, 2);
    const box = document.getElementById('itemsContainer');
    if (d.transcriptContent) {
      box.innerHTML += '<div class="stream-item"><h4>Step 1 · Deepgram Nova-3 Diarized Transcript (' + d.transcriptContent.speaker_count + ' speakers)</h4><div>' +
        esc(d.transcriptContent.transcript) + '</div></div>';
    }
    if (d.draft?.output) {
      lastDraftId = d.draft.id;
      box.innerHTML += '<div class="stream-item"><h4>Step 2 · Drafted Lesson Summary (tutor-only until Show it / Complete)</h4>' +
        '<p><strong>What went well:</strong> ' + esc(d.draft.output.what_went_well) + '</p>' +
        '<p><strong>What to work on:</strong> ' + esc(d.draft.output.what_to_work_on) + '</p></div>';
      document.getElementById('feedbackBar').style.display = 'flex';
      evaluateRubric('summary_from_recording', d.draft.output);
    } else {
      box.innerHTML += '<div class="alert warn">Pipeline ended in state <strong>' + esc(d.recording_state) + '</strong> (zero summary generated — matches 08 SM-02 gate!).</div>';
    }
  } finally {
    document.getElementById('runBtn').disabled = false;
    await refreshLabState();
  }
}

async function testOnDemandRefresh(mode) {
  const scope = document.getElementById('f_sscope').value;
  const payload = scope === 'student'
    ? { scope: 'student', student_id: labState.seed.STUDENT_CASEY, mode }
    : { scope: 'dashboard', mode };
  const res = await fetch('/kavi/suggestions/refresh', { method: 'POST', headers: commonHeaders(), body: JSON.stringify(payload) });
  const body = await res.json();
  document.getElementById('rawJsonBox').textContent = JSON.stringify(body, null, 2);
  document.getElementById('itemsContainer').innerHTML = '';
  (body.data?.cards || []).forEach(card => appendStreamItem('suggestion_card', card));
  setStreamBadge('Refresh: ' + (body.data?.status || res.status), 'ok');
  await refreshLabState();
}

async function testAheadOfTimeJob() {
  const res = await fetch('/lab/enqueue-ahead-suggestions', { method: 'POST', headers: commonHeaders() });
  const body = await res.json();
  document.getElementById('rawJsonBox').textContent = JSON.stringify(body, null, 2);
  document.getElementById('itemsContainer').innerHTML = '';
  (body.data?.ready?.cards || []).forEach(card => appendStreamItem('suggestion_card', card));
  setStreamBadge('Ahead-of-time ready (' + (body.data?.ready?.cards?.length || 0) + ' cards)', 'ok');
  await refreshLabState();
}

async function evaluateRubric(feature, draft) {
  const res = await fetch('/lab/evaluate-rubric', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ feature, draft }),
  });
  const body = await res.json();
  const r = body.data;
  if (!r) return;
  document.getElementById('rubricBox').innerHTML =
    '<span class="badge ' + (r.passedAllBlockers ? 'ok' : 'err') + '">Pedagogy Rubric: ' + r.scoreOutOf100 + '/100 (' + (r.passedAllBlockers ? 'PASS' : 'FAIL') + ')</span> ' +
    r.findings.map(c => '<span class="muted" style="margin-left:8px">' + (c.passed ? '✓' : '✗') + ' ' + esc(c.checkId) + '</span>').join('');
}

async function sendFeedback(rating, chip) {
  if (!lastDraftId) return;
  await fetch('/kavi/feedback', {
    method: 'POST',
    headers: commonHeaders(),
    body: JSON.stringify({ draft_id: lastDraftId, feature: activeFeature, rating, reason_chip: chip || null }),
  });
  await refreshLabState();
}

async function markDraftUsed() {
  if (!lastDraftId) return;
  await fetch('/kavi/drafts/' + lastDraftId + '/status', {
    method: 'PATCH',
    headers: commonHeaders(),
    body: JSON.stringify({ status: 'used' }),
  });
  await refreshLabState();
}

function showError(msg) {
  document.getElementById('errorBox').innerHTML = '<div class="alert err" style="margin-bottom:10px">' + esc(msg) + '</div>';
}
function setStreamBadge(text, cls) {
  const b = document.getElementById('streamStatusBadge');
  b.textContent = text;
  b.className = 'badge ' + (cls || '');
}
function esc(s) {
  return String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

async function refreshLabState() {
  const res = await fetch('/lab/state');
  labState = await res.json();
  const rt = labState.runtime;

  const pBadge = document.getElementById('providerBadge');
  pBadge.textContent = 'Writing: ' + rt.vendor + ' (' + rt.writingModel + ')';
  pBadge.className = 'badge ' + (rt.mode === 'live' ? 'ok' : '');

  const dBadge = document.getElementById('dgBadge');
  dBadge.textContent = 'Audio: ' + rt.transcribeProvider + ' (' + rt.transcribeModel + ')';
  dBadge.className = 'badge ' + (rt.transcribeProvider === 'deepgram' ? 'ok' : '');

  document.getElementById('styleSelect').value = labState.settings.writing_style;
  document.getElementById('levelSchemeSelect').value = labState.settings.level_scheme;

  document.getElementById('requestsList').innerHTML = (labState.requests || []).map(r =>
    '<div class="log-row"><strong>' + esc(r.feature) + '</strong> · <span class="badge ' + (r.status === 'succeeded' ? 'ok' : r.status === 'failed' ? 'err' : '') + '">' + esc(r.status) + '</span>' +
    '<div class="muted">' + esc(r.provider) + '/' + esc(r.model) + ' · $' + esc(r.estimated_cost_usd) + ' · notes:' + r.read_lesson_notes + '</div></div>'
  ).join('') || '<div class="muted">No requests yet.</div>';

  document.getElementById('usageList').innerHTML = (labState.usage || []).map(u =>
    '<div class="log-row"><strong>' + esc(u.feature) + '</strong>: ' + u.requests_count + ' req (' + u.succeeded_count + ' ok) · $' + esc(u.estimated_cost_usd) + '</div>'
  ).join('') || 'No usage rolled up yet.';

  document.getElementById('notifList').innerHTML = (labState.notifications || []).map(n =>
    '<div class="log-row"><strong>' + esc(n.title) + '</strong><div class="muted">' + esc(n.url) + '</div></div>'
  ).join('') || 'None sent yet.';

  document.getElementById('feedbackList').innerHTML = (labState.feedback || []).map(f =>
    '<div class="log-row"><strong>' + esc(f.feature) + '</strong>: ' + esc(f.rating) + (f.reason_chip ? ' (' + esc(f.reason_chip) + ')' : '') + ' · v' + f.template_version + '</div>'
  ).join('') || 'No feedback yet.';
}

(async () => {
  await refreshLabState();
  renderNav();
  renderForm();
})();
</script>
</body>
</html>`

app.get('/', (c) => c.html(LAB_HTML))

if (require.main === module) {
  serve({ fetch: app.fetch, port: LAB_PORT }, (info) => {
    console.log(`\n=============================================================`)
    console.log(`  Kavi Local Test Workbench running at:`)
    console.log(`  http://localhost:${info.port}`)
    console.log(`  Mode: ${activeConfig.mode} | Vendor: ${activeConfig.writingVendor} (${activeConfig.writingModel})`)
    console.log(`=============================================================\n`)
  })
}

export { app as kaviLabApp }
