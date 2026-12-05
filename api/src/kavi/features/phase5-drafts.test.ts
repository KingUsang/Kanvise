import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mapApiError, requestIdMiddleware } from '../../lib/api-contract'
import { loadKaviConfig } from '../config'
import { FakeWritingProvider } from '../providers/fake'
import { KaviService } from '../service'
import { InMemoryKaviStore } from '../store'
import {
  InMemoryAssessmentsDataSource,
  createQuizQuestionsContextBuilder,
  createStartingCheckQuestionsContextBuilder,
  createSuggestedTopicOrderContextBuilder,
} from './assessments'
import {
  InMemoryHomeworkDataSource,
  createHomeworkFeedbackContextBuilder,
  createHomeworkSuggestionContextBuilder,
} from './homework'
import {
  InMemoryLessonsDataSource,
  createLessonPlanContextBuilder,
  createSummaryFromNotesContextBuilder,
} from './lessons'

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
const TUTOR_ASSIGNED = '22222222-2222-4222-8222-222222222222'
const TUTOR_OTHER = '33333333-3333-4333-8333-333333333333'

const COURSE_1 = '44444444-4444-4444-8444-444444444444'
const COURSE_EMPTY = '44444444-4444-4444-8444-444444444445'
const TOPIC_ELIM = '50000000-0000-4000-8000-000000000001'
const TOPIC_QUAD = '50000000-0000-4000-8000-000000000002'
const TOPIC_ONE_WORD_STUB = '50000000-0000-4000-8000-000000000003'
const TOPIC_FOREIGN = '50000000-0000-4000-8000-000000000099'

const CHECK_1 = '60000000-0000-4000-8000-000000000001'
const ATTEMPT_FINISHED = '60000000-0000-4000-8000-000000000002'
const ATTEMPT_STARTED = '60000000-0000-4000-8000-000000000003'
const ATTEMPT_ALL_KNEW = '60000000-0000-4000-8000-000000000004'

const LESSON_1 = '70000000-0000-4000-8000-000000000001'
const LESSON_THIN = '70000000-0000-4000-8000-000000000002'
const LESSON_RECORDED = '70000000-0000-4000-8000-000000000003'

const HOMEWORK_1 = '80000000-0000-4000-8000-000000000001'
const SUBMISSION_IMG_AND_TEXT = '80000000-0000-4000-8000-000000000002'
const SUBMISSION_EMPTY = '80000000-0000-4000-8000-000000000003'

const VALID_PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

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

describe('Phase 5: Text & Vision Drafts (Assessments, Lessons, Summary from Notes, Homework)', () => {
  let store: InMemoryKaviStore
  let assessmentsDs: InMemoryAssessmentsDataSource
  let lessonsDs: InMemoryLessonsDataSource
  let homeworkDs: InMemoryHomeworkDataSource
  let fakeWriter: FakeWritingProvider
  let service: KaviService
  let app: Hono

  beforeEach(() => {
    authState.user = { id: ADMIN_A, role: 'admin' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-admin', role: 'admin' }

    store = new InMemoryKaviStore()
    store.seedAudience(SCHOOL_A, 'children_teens')
    assessmentsDs = new InMemoryAssessmentsDataSource()
    lessonsDs = new InMemoryLessonsDataSource()
    homeworkDs = new InMemoryHomeworkDataSource()
    fakeWriter = new FakeWritingProvider({ tickMs: 1 })

    assessmentsDs.seedCourse({
      schoolId: SCHOOL_A,
      courseId: COURSE_1,
      name: 'SS2 Mathematics',
      subject: 'Mathematics',
      level: 'SS2',
      assignedTutorIds: [TUTOR_ASSIGNED],
    })
    assessmentsDs.seedCourseTopics(SCHOOL_A, COURSE_1, [
      {
        id: TOPIC_ELIM,
        moduleTitle: 'Linear Systems',
        modulePosition: 0,
        position: 0,
        title: 'Simultaneous linear equations by elimination',
        objectives: ['Eliminate one variable cleanly without sign errors'],
      },
      {
        id: TOPIC_QUAD,
        moduleTitle: 'Quadratics',
        modulePosition: 1,
        position: 0,
        title: 'Factorising monic quadratic expressions',
        objectives: ['Factorise x^2 + bx + c into two brackets'],
      },
      {
        id: TOPIC_ONE_WORD_STUB,
        moduleTitle: 'Wrap-up',
        modulePosition: 2,
        position: 0,
        title: 'Revision',
        objectives: [], // 1-word topic with 0 objectives -> skipped per 04 DIAG-P & 11 QZ-01!
      },
    ])

    assessmentsDs.seedStartingCheckAttempt({
      startingCheckId: CHECK_1,
      attemptId: ATTEMPT_FINISHED,
      schoolId: SCHOOL_A,
      courseId: COURSE_1,
      courseSubject: 'Mathematics',
      courseLevel: 'SS2',
      status: 'finished',
      outcomes: [
        {
          topicId: TOPIC_ELIM,
          topicTitle: 'Simultaneous linear equations by elimination',
          modulePosition: 0,
          topicPosition: 0,
          result: 'didnt_know',
        },
        {
          topicId: TOPIC_QUAD,
          topicTitle: 'Factorising monic quadratic expressions',
          modulePosition: 1,
          topicPosition: 0,
          result: 'not_sure_yet',
        },
      ],
    })
    assessmentsDs.seedStartingCheckAttempt({
      startingCheckId: CHECK_1,
      attemptId: ATTEMPT_STARTED,
      schoolId: SCHOOL_A,
      courseId: COURSE_1,
      courseSubject: 'Mathematics',
      courseLevel: 'SS2',
      status: 'started',
      outcomes: [],
    })
    assessmentsDs.seedStartingCheckAttempt({
      startingCheckId: CHECK_1,
      attemptId: ATTEMPT_ALL_KNEW,
      schoolId: SCHOOL_A,
      courseId: COURSE_1,
      courseSubject: 'Mathematics',
      courseLevel: 'SS2',
      status: 'finished',
      outcomes: [
        {
          topicId: TOPIC_ELIM,
          topicTitle: 'Simultaneous linear equations by elimination',
          modulePosition: 0,
          topicPosition: 0,
          result: 'knew',
        },
      ],
    })

    lessonsDs.seedLessonForPlan(
      {
        lessonId: LESSON_1,
        schoolId: SCHOOL_A,
        courseId: COURSE_1,
        tutorId: TUTOR_ASSIGNED,
        lessonTopic: 'Simultaneous equations by elimination',
        durationMinutes: null, // Should inherit 45 min from children_teens audience!
        linkedPlanTopic: {
          id: TOPIC_ELIM,
          title: 'Simultaneous linear equations by elimination',
          objectives: ['Eliminate one variable cleanly'],
        },
        surroundingTopics: [{ id: TOPIC_QUAD, title: 'Factorising monic quadratic expressions' }],
        lastCompletedSummary: {
          whatWeCovered: ['Substitution method'],
          whatToWorkOn: 'Watch negative signs.',
        },
      },
      [TUTOR_ASSIGNED],
    )

    lessonsDs.seedLessonForPlan(
      {
        lessonId: LESSON_THIN,
        schoolId: SCHOOL_A,
        courseId: COURSE_1,
        tutorId: TUTOR_ASSIGNED,
        lessonTopic: 'Algebra',
        durationMinutes: 45,
        linkedPlanTopic: null,
        surroundingTopics: [],
        lastCompletedSummary: null,
      },
      [TUTOR_ASSIGNED],
    )

    lessonsDs.seedLessonForSummary(
      {
        lessonId: LESSON_1,
        schoolId: SCHOOL_A,
        courseId: COURSE_1,
        tutorId: TUTOR_ASSIGNED,
        lessonTopic: 'Simultaneous equations by elimination',
        hasUsableRecordingSummaryRoute: false,
        studentFirstNames: ['Casey'],
        courseTopics: [
          {
            id: TOPIC_ELIM,
            title: 'Simultaneous linear equations by elimination',
            objectives: ['Eliminate one variable cleanly'],
          },
        ],
        tickedObjectivesInLesson: ['Eliminate one variable cleanly'],
        quickCheckTotals: ['3 of 4 chose the right answer'],
        lastWhatToWorkOn: 'Negative signs when expanding.',
      },
      'PRIVATE_LESSON_NOTE_ONLY_FOR_SUMMARY: Casey set up 4 pairs well, slipped on subtracting -2y on Q3.',
      [TUTOR_ASSIGNED],
    )

    lessonsDs.seedLessonForSummary(
      {
        lessonId: LESSON_RECORDED,
        schoolId: SCHOOL_A,
        courseId: COURSE_1,
        tutorId: TUTOR_ASSIGNED,
        lessonTopic: 'Quadratic graphs',
        hasUsableRecordingSummaryRoute: true, // Consented >=300s recording active -> blocks notes route!
        studentFirstNames: ['Casey'],
        courseTopics: [],
        tickedObjectivesInLesson: [],
        quickCheckTotals: [],
        lastWhatToWorkOn: null,
      },
      'Notes exist, but usable recording route takes precedence.',
      [TUTOR_ASSIGNED],
    )

    homeworkDs.seedLesson(
      {
        lessonId: LESSON_1,
        schoolId: SCHOOL_A,
        courseId: COURSE_1,
        tutorId: TUTOR_ASSIGNED,
        lessonTopic: 'Simultaneous equations by elimination',
        courseTopics: [
          { id: TOPIC_ELIM, title: 'Simultaneous linear equations by elimination' },
        ],
        completedSummary: {
          whatWentWell: 'Clean substitution checks.',
          whatToWorkOn: 'Subtracting negative y-terms.',
        },
      },
      [TUTOR_ASSIGNED],
    )

    homeworkDs.seedCourse(
      {
        courseId: COURSE_1,
        schoolId: SCHOOL_A,
        courseName: 'Algebra 1',
        courseTopics: [{ id: TOPIC_ELIM, title: 'Simultaneous linear equations by elimination' }],
        latestLesson: { lessonId: LESSON_1, title: 'Simultaneous equations by elimination', whatWentWell: 'Clean substitution checks.', whatToWorkOn: 'Subtracting negative y-terms.' },
        focusTopics: [{ id: TOPIC_ELIM, title: 'Simultaneous linear equations by elimination', status: 'needs_work' }],
      },
      [TUTOR_ASSIGNED],
    )
    homeworkDs.seedCourse(
      { courseId: COURSE_EMPTY, schoolId: SCHOOL_A, courseName: 'New course', courseTopics: [], latestLesson: null, focusTopics: [] },
      [TUTOR_ASSIGNED],
    )

    const imgKey = `${SCHOOL_A}/submission/${SUBMISSION_IMG_AND_TEXT}/work1.png`
    const pdfKey = `${SCHOOL_A}/submission/${SUBMISSION_IMG_AND_TEXT}/notes.pdf`
    homeworkDs.seedFileBytes(SCHOOL_A, imgKey, VALID_PNG_BYTES)
    homeworkDs.seedFileBytes(SCHOOL_A, pdfKey, Buffer.from('%PDF-1.4 ignored non-image'))

    homeworkDs.seedSubmission(
      {
        homeworkId: HOMEWORK_1,
        submissionId: SUBMISSION_IMG_AND_TEXT,
        schoolId: SCHOOL_A,
        courseId: COURSE_1,
        title: 'Elimination practice worksheet',
        instructions: 'Solve all 5 pairs and show substitution checks.',
        linkedTopicTitles: ['Simultaneous linear equations by elimination'],
        studentFirstName: 'Casey',
        typedAnswer: 'Q1: x=4, y=1. Q2: x=3, y=-2.',
        files: [
          { fileKey: imgKey, contentType: 'image/png', sizeBytes: VALID_PNG_BYTES.byteLength },
          { fileKey: pdfKey, contentType: 'application/pdf', sizeBytes: 24 },
        ],
      },
      [TUTOR_ASSIGNED],
    )

    homeworkDs.seedSubmission(
      {
        homeworkId: HOMEWORK_1,
        submissionId: SUBMISSION_EMPTY,
        schoolId: SCHOOL_A,
        courseId: COURSE_1,
        title: 'Elimination practice worksheet',
        instructions: 'Solve all 5 pairs.',
        linkedTopicTitles: [],
        studentFirstName: 'Casey',
        typedAnswer: '   ',
        files: [],
      },
      [TUTOR_ASSIGNED],
    )

    service = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test', KAVI_FAKE_TICK_MS: '1' }),
      store,
      writingProvider: fakeWriter,
      contextBuilders: {
        starting_check_questions: createStartingCheckQuestionsContextBuilder(assessmentsDs),
        suggested_topic_order: createSuggestedTopicOrderContextBuilder(assessmentsDs),
        quiz_questions: createQuizQuestionsContextBuilder(assessmentsDs),
        lesson_plan: createLessonPlanContextBuilder(lessonsDs),
        summary_from_notes: createSummaryFromNotesContextBuilder(lessonsDs),
        homework_suggestion: createHomeworkSuggestionContextBuilder(homeworkDs, store),
        homework_feedback: createHomeworkFeedbackContextBuilder(homeworkDs),
      },
    })

    app = new Hono()
    app.use('/*', requestIdMiddleware)
    app.onError(mapApiError)
    app.route('/kavi', createKaviRouter(service))
  })

  it('streams starting_check_questions & quiz_questions, emits skipped_topic for 1-word objective-less topics, and rejects foreign topic_ids', async () => {
    // 1. Foreign topic ID -> HTTP 404 NOT_FOUND before SSE opens
    const foreignRes = await app.request('/kavi/starting_check_questions/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_1,
        topic_ids: [TOPIC_ELIM, TOPIC_FOREIGN],
      }),
    })
    expect(foreignRes.status).toBe(404)

    // 2. Mixed detailed + 1-word stub ("Revision"): emits skipped_topic + 2 questions per detailed topic
    const checkRes = await app.request('/kavi/starting_check_questions/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_1,
        topic_ids: [TOPIC_ELIM, TOPIC_QUAD, TOPIC_ONE_WORD_STUB],
      }),
    })
    expect(checkRes.status).toBe(200)
    const checkFrames = parseSseFrames(await checkRes.text())
    const skippedItems = checkFrames.filter(
      (f) => f.event === 'item' && f.data.item_kind === 'skipped_topic',
    )
    expect(skippedItems).toHaveLength(1)
    expect(skippedItems[0].data.item).toEqual({
      topic_id: TOPIC_ONE_WORD_STUB,
      topic_title: 'Revision',
      reason_code: 'topic_lacks_detail',
    })
    const checkDone = checkFrames.find((f) => f.event === 'done')!
    expect(checkDone.data.draft.questions).toHaveLength(4) // 2 detailed topics * 2 questions
    expect(checkDone.data.draft.skipped_topics).toHaveLength(1)

    // 3. Only the 1-word stub selected -> not_enough (all_topics_lack_detail) with 0 new LLM calls
    const callsBefore = fakeWriter.recordedCalls.length
    const allThinQuiz = await app.request('/kavi/quiz_questions/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_1,
        topic_ids: [TOPIC_ONE_WORD_STUB],
        count: 5,
        difficulty: 'mixed',
      }),
    })
    const thinFrames = parseSseFrames(await allThinQuiz.text())
    expect(thinFrames.find((f) => f.event === 'error')?.data).toMatchObject({
      kind: 'not_enough',
      reason_code: 'all_topics_lack_detail',
    })
    expect(fakeWriter.recordedCalls).toHaveLength(callsBefore)

    // 4. Single-question quiz regeneration -> returns 1 replacement MCQ
    const regenQuiz = await app.request('/kavi/quiz_questions/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_1,
        topic_ids: [TOPIC_ELIM],
        count: 1,
        difficulty: 'harder',
        regenerate_single: {
          topic_id: TOPIC_ELIM,
          avoid_stems: ['Solve 2x + y = 9'],
        },
      }),
    })
    const regenDone = parseSseFrames(await regenQuiz.text()).find((f) => f.event === 'done')!
    expect(regenDone.data.draft.questions).toHaveLength(1)
  })

  it('validates suggested_topic_order attempt completion and actionable-topic rules (04 DIAG-R)', async () => {
    // In-progress attempt -> 409 ATTEMPT_NOT_FINISHED
    const startedRes = await app.request('/kavi/suggested_topic_order/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        starting_check_id: CHECK_1,
        attempt_id: ATTEMPT_STARTED,
      }),
    })
    expect(startedRes.status).toBe(409)
    expect(await startedRes.json()).toMatchObject({ code: 'ATTEMPT_NOT_FINISHED' })

    // All topics "knew" -> not_enough (no_actionable_topics)
    const allKnewRes = await app.request('/kavi/suggested_topic_order/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        starting_check_id: CHECK_1,
        attempt_id: ATTEMPT_ALL_KNEW,
      }),
    })
    const knewFrames = parseSseFrames(await allKnewRes.text())
    expect(knewFrames.find((f) => f.event === 'error')?.data).toMatchObject({
      kind: 'not_enough',
      reason_code: 'no_actionable_topics',
    })

    // Finished attempt with missed topics -> streams ordered topic IDs
    const okRes = await app.request('/kavi/suggested_topic_order/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        starting_check_id: CHECK_1,
        attempt_id: ATTEMPT_FINISHED,
      }),
    })
    const okDone = parseSseFrames(await okRes.text()).find((f) => f.event === 'done')!
    expect(okDone.data.draft.ordered_topic_ids).toEqual([TOPIC_ELIM, TOPIC_QUAD])
  })

  it('streams lesson_plan & homework_suggestion without ever touching lesson_notes, and enforces summary_from_notes gates', async () => {
    // 1. Thin 1-word lesson with no linked topic & no prior summary -> not_enough
    const thinRes = await app.request('/kavi/lesson_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lesson_id: LESSON_THIN }),
    })
    expect(
      parseSseFrames(await thinRes.text()).find((f) => f.event === 'error')?.data,
    ).toMatchObject({
      kind: 'not_enough',
      reason_code: 'lesson_topic_too_thin',
    })

    // 2. Valid lesson_plan & homework_suggestion -> 0 lesson_notes reads!
    const planRes = await app.request('/kavi/lesson_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lesson_id: LESSON_1 }),
    })
    const planDone = parseSseFrames(await planRes.text()).find((f) => f.event === 'done')!
    const totalMins = planDone.data.draft.timed_structure.reduce(
      (s: number, step: any) => s + step.minutes,
      0,
    )
    expect(totalMins).toBe(45)

    const hwSugRes = await app.request('/kavi/homework_suggestion/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lesson_id: LESSON_1 }),
    })
    expect(
      parseSseFrames(await hwSugRes.text()).find((f) => f.event === 'done'),
    ).toBeDefined()
    expect(lessonsDs.notesReadAudit).toHaveLength(0)

    // 3. summary_from_notes on a lesson with an active consented >=300s recording -> 409 USABLE_RECORDING_PRESENT
    const blockedNotesRes = await app.request('/kavi/summary_from_notes/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lesson_id: LESSON_RECORDED }),
    })
    expect(blockedNotesRes.status).toBe(409)
    expect(await blockedNotesRes.json()).toMatchObject({ code: 'USABLE_RECORDING_PRESENT' })
    expect(lessonsDs.notesReadAudit).toHaveLength(0)

    // 4. summary_from_notes on LESSON_1 (no recording) -> reads ONLY LESSON_1's notes & marks read_lesson_notes=true
    const notesSumRes = await app.request('/kavi/summary_from_notes/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ lesson_id: LESSON_1 }),
    })
    const notesDone = parseSseFrames(await notesSumRes.text()).find((f) => f.event === 'done')!
    expect(notesDone.data.draft.what_went_well).toBeTruthy()
    expect(lessonsDs.notesReadAudit).toEqual([{ schoolId: SCHOOL_A, lessonId: LESSON_1 }])

    const lastCall = fakeWriter.recordedCalls[fakeWriter.recordedCalls.length - 1]
    expect(lastCall.feature).toBe('summary_from_notes')
    expect(lastCall.userPrompt).toContain('PRIVATE_LESSON_NOTE_ONLY_FOR_SUMMARY')
  })

  it('suggests homework from a course when Set homework is opened outside a lesson (10 HW-01)', async () => {
    const stream = (body: unknown) => app.request('/kavi/homework_suggestion/stream', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    })
    const done = parseSseFrames(await (await stream({ course_id: COURSE_1, brief: 'harder elimination questions' })).text()).find((f) => f.event === 'done')
    expect(done?.data.draft.title).toBeTruthy()
    const call = fakeWriter.recordedCalls[fakeWriter.recordedCalls.length - 1]
    expect(call.feature).toBe('homework_suggestion')
    expect(call.userPrompt).toContain('harder elimination questions')
    expect(call.userPrompt).toContain('Subtracting negative y-terms.')
    expect(call.userPrompt).toContain('needs_work')
    expect(lessonsDs.notesReadAudit).toHaveLength(0)

    // A new course with no lessons, plan or Next topics needs at least a few words from the tutor.
    expect(parseSseFrames(await (await stream({ course_id: COURSE_EMPTY, brief: 'fractions' })).text()).find((f) => f.event === 'error')?.data)
      .toMatchObject({ kind: 'not_enough', reason_code: 'no_summary_or_topic_context' })
    expect(parseSseFrames(await (await stream({ course_id: COURSE_EMPTY, brief: 'adding fractions with different denominators' })).text()).find((f) => f.event === 'done')).toBeDefined()

    // Not both a lesson and a course; and a tutor not on the course can't use it.
    expect((await stream({ course_id: COURSE_1, lesson_id: LESSON_1 })).status).toBe(400)
    authState.user = { id: TUTOR_OTHER, role: 'tutor' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-other', role: 'tutor' }
    expect((await stream({ course_id: COURSE_1 })).status).toBe(403)
  })

  it('enforces CFG-K read_handed_in_work toggle, tutor assignment, and PNG vision image extraction on homework_feedback', async () => {
    // 1. Unassigned tutor -> 403 FORBIDDEN (even before provider check)
    authState.user = { id: TUTOR_OTHER, role: 'tutor' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-other', role: 'tutor' }
    const forbiddenRes = await app.request('/kavi/homework_feedback/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        homework_id: HOMEWORK_1,
        submission_id: SUBMISSION_IMG_AND_TEXT,
      }),
    })
    expect(forbiddenRes.status).toBe(403)

    // 2. Agency admin can mark any course in agency (00 §14c); extracts valid PNG & ignores PDF
    authState.user = { id: ADMIN_A, role: 'admin' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-admin', role: 'admin' }
    const fbRes = await app.request('/kavi/homework_feedback/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        homework_id: HOMEWORK_1,
        submission_id: SUBMISSION_IMG_AND_TEXT,
      }),
    })
    const fbDone = parseSseFrames(await fbRes.text()).find((f) => f.event === 'done')!
    expect(fbDone.data.draft.feedback).toBeTruthy()
    expect(fbDone.data.draft).not.toHaveProperty('score')

    const visionCall = fakeWriter.recordedCalls[fakeWriter.recordedCalls.length - 1]
    expect(visionCall.images).toHaveLength(1)
    expect(visionCall.images[0].mediaType).toBe('image/png')

    // 3. Empty submission -> not_enough (empty_submission) at $0 cost
    const callsBeforeEmpty = fakeWriter.recordedCalls.length
    const emptySubRes = await app.request('/kavi/homework_feedback/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        homework_id: HOMEWORK_1,
        submission_id: SUBMISSION_EMPTY,
      }),
    })
    expect(
      parseSseFrames(await emptySubRes.text()).find((f) => f.event === 'error')?.data,
    ).toMatchObject({
      kind: 'not_enough',
      reason_code: 'empty_submission',
    })
    expect(fakeWriter.recordedCalls).toHaveLength(callsBeforeEmpty)

    // 4. CFG-K read_handed_in_work switched off -> KAVI_NOT_AVAILABLE
    await store.updateAccountSettings(SCHOOL_A, { read_handed_in_work: false })
    const switchedOffRes = await app.request('/kavi/homework_feedback/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        homework_id: HOMEWORK_1,
        submission_id: SUBMISSION_IMG_AND_TEXT,
      }),
    })
    expect(
      parseSseFrames(await switchedOffRes.text()).find((f) => f.event === 'error')?.data,
    ).toMatchObject({
      code: 'KAVI_NOT_AVAILABLE',
      kind: 'not_available',
    })
  })
})
