import { describe, expect, it } from 'vitest'
import {
  KAVI_FEATURES,
  KAVI_LESSON_NOTES_ALLOWED_FEATURES,
  KAVI_RECORDING_MIN_SECONDS,
  KAVI_STREAM_FEATURES,
  KAVI_STUDENT_NOTES_ALLOWED_FEATURES,
  askKaviDraftSchema,
  askKaviInputSchema,
  buildKaviSummaryDraftDedupeKey,
  buildKaviTranscribeDedupeKey,
  canFeatureReadLessonNotes,
  canFeatureReadStudentNotes,
  checkCoursePlanPromptEnough,
  checkHomeworkSubmissionEnough,
  checkLessonNotesEnough,
  checkLessonPlanContextEnough,
  checkStudentHistoryEnough,
  checkUntouchedModulesEnough,
  coursePlanDraftSchema,
  coursePlanInputSchema,
  homeworkFeedbackDraftSchema,
  homeworkFeedbackInputSchema,
  isTopicDetailedEnoughForQuestions,
  kaviDraftSchemas,
  kaviFeedbackCreateSchema,
  kaviStreamInputSchemas,
  lessonSummaryDraftSchema,
  moduleReplacementConfirmSchema,
  quizQuestionDraftSchema,
  quizQuestionsInputSchema,
  regenerateUntouchedModulesDraftSchema,
  startingCheckQuestionDraftSchema,
  startingCheckQuestionsInputSchema,
  suggestedTopicOrderDraftSchema,
  suggestionCardsInputSchema,
  toProviderJsonSchema,
  validateExplicitModuleDecisions,
} from './contracts'

const SAMPLE_ID_1 = '11111111-1111-4111-8111-111111111111'
const SAMPLE_ID_2 = '22222222-2222-4222-8222-222222222222'
const SAMPLE_ID_3 = '33333333-3333-4333-8333-333333333333'

describe('Kavi privacy & safety contract invariants', () => {
  it('registers all 12 Kavi features and excludes summary_from_recording from SSE streams', () => {
    expect(KAVI_FEATURES).toHaveLength(12)
    expect(KAVI_STREAM_FEATURES).toHaveLength(11)
    expect(KAVI_STREAM_FEATURES).not.toContain('summary_from_recording')
    expect(KAVI_RECORDING_MIN_SECONDS).toBe(300)
  })

  it('forbids student_notes for every feature and restricts lesson_notes strictly to summary_from_notes', () => {
    expect(KAVI_STUDENT_NOTES_ALLOWED_FEATURES).toEqual([])
    expect(KAVI_LESSON_NOTES_ALLOWED_FEATURES).toEqual(['summary_from_notes'])

    for (const feature of KAVI_FEATURES) {
      expect(canFeatureReadStudentNotes(feature)).toBe(false)
      expect(canFeatureReadLessonNotes(feature)).toBe(feature === 'summary_from_notes')
    }
  })

  it('rejects client-supplied school_id, role, or private notes on every stream input schema', () => {
    expect(
      coursePlanInputSchema.safeParse({
        course_id: SAMPLE_ID_1,
        prompt: 'SS2 Mathematics covering quadratic equations and graphs',
        school_id: SAMPLE_ID_2,
      }).success,
    ).toBe(false)

    expect(
      askKaviInputSchema.safeParse({
        student_id: SAMPLE_ID_1,
        question: 'How is Casey doing?',
        student_notes: 'Gets anxious before tests',
      }).success,
    ).toBe(false)

    expect(
      homeworkFeedbackInputSchema.safeParse({
        homework_id: SAMPLE_ID_1,
        submission_id: SAMPLE_ID_2,
        role: 'admin',
      }).success,
    ).toBe(false)
  })

  it('forbids pre-ticked, pre-scored, or outcome-bearing fields on Kavi draft schemas', () => {
    // Homework feedback must never carry a score, mark, or topic outcome
    expect(
      homeworkFeedbackDraftSchema.safeParse({
        feedback: 'Clear substitution on question 1; check the negative sign in step 3.',
        score: 8,
      }).success,
    ).toBe(false)

    // Summary picks must never carry selected/ticked or Got it / Needs more work
    expect(
      lessonSummaryDraftSchema.safeParse({
        covered_topic_picks: [
          {
            topic_id: SAMPLE_ID_1,
            label: 'Elimination method',
            evidence: 'Heard at 12:40',
            selected: true,
          },
        ],
        what_went_well: 'Casey set up both simultaneous equations accurately.',
        what_to_work_on: 'Watch negative signs when subtracting equations.',
        student_work_on_overrides: [],
        homework_suggestion: null,
      }).success,
    ).toBe(false)

    // Regenerated modules must never preselect Replace or Keep
    expect(
      regenerateUntouchedModulesDraftSchema.safeParse({
        kept_module_count: 2,
        modules: [
          {
            source_module_id: SAMPLE_ID_1,
            original_title: 'Quadratics',
            decision: 'replace',
            replacement: {
              title: 'Quadratic Equations',
              description: 'Factorising and solving quadratic equations.',
              why_this_order: 'Builds directly on linear expressions.',
              topics: [{ title: 'Factorising', objectives: ['Factorise monic quadratics'] }],
            },
          },
        ],
      }).success,
    ).toBe(false)

    // Suggested topic order must never emit topic statuses
    expect(
      suggestedTopicOrderDraftSchema.safeParse({
        ordered_topic_ids: [SAMPLE_ID_1, SAMPLE_ID_2],
        summary_line: 'Put Factorising and Indices first?',
        rationale: 'Both were missed on the starting check and underpin later modules.',
        statuses: { [SAMPLE_ID_1]: 'needs_work' },
      }).success,
    ).toBe(false)
  })

  it('requires explicit tutor decisions for every untouched module on confirm (DM-25)', () => {
    const parsed = moduleReplacementConfirmSchema.parse({
      draft_id: SAMPLE_ID_3,
      decisions: [
        { source_module_id: SAMPLE_ID_1, decision: 'replace' },
        { source_module_id: SAMPLE_ID_2, decision: 'keep' },
      ],
    })
    expect(validateExplicitModuleDecisions([SAMPLE_ID_1, SAMPLE_ID_2], parsed)).toBe(true)
    // Missing one module decision fails
    expect(validateExplicitModuleDecisions([SAMPLE_ID_1, SAMPLE_ID_2, SAMPLE_ID_3], parsed)).toBe(false)
    // Unknown module ID fails
    expect(validateExplicitModuleDecisions([SAMPLE_ID_1, SAMPLE_ID_3], parsed)).toBe(false)
  })
})

describe('Kavi EdTech output schema quality checks', () => {
  it('enforces 4 distinct options and a valid correct_index (0..3) on quiz and starting-check MCQs', () => {
    const validQuizQ = quizQuestionDraftSchema.safeParse({
      topic_id: SAMPLE_ID_1,
      stem: 'Factorise x^2 + 5x + 6 completely.',
      options: ['(x + 2)(x + 3)', '(x + 1)(x + 6)', '(x - 2)(x - 3)', '(x + 2)(x - 3)'],
      correct_index: 0,
      explanation: '2 and 3 multiply to 6 and add to 5.',
    })
    expect(validQuizQ.success).toBe(true)

    // Duplicate options (even with case/whitespace differences) fail
    expect(
      quizQuestionDraftSchema.safeParse({
        topic_id: SAMPLE_ID_1,
        stem: 'Factorise x^2 + 5x + 6 completely.',
        options: ['(x + 2)(x + 3)', ' (X + 2)(x + 3) ', '(x - 2)(x - 3)', '(x + 1)(x + 6)'],
        correct_index: 0,
        explanation: '2 and 3 multiply to 6 and add to 5.',
      }).success,
    ).toBe(false)

    // Out-of-range correct_index fails
    expect(
      startingCheckQuestionDraftSchema.safeParse({
        topic_id: SAMPLE_ID_1,
        question_index: 1,
        stem: 'Solve 2x + 3 = 11.',
        options: ['x = 4', 'x = 7', 'x = 5.5', 'x = 8'],
        correct_index: 4,
      }).success,
    ).toBe(false)

    // Starting check question must NOT include an explanation
    expect(
      startingCheckQuestionDraftSchema.safeParse({
        topic_id: SAMPLE_ID_1,
        question_index: 1,
        stem: 'Solve 2x + 3 = 11.',
        options: ['x = 4', 'x = 7', 'x = 5.5', 'x = 8'],
        correct_index: 0,
        explanation: 'Subtract 3 then divide by 2.',
      }).success,
    ).toBe(false)
  })

  it('validates input constraints for quizzes, starting checks, suggestions, and feedback', () => {
    expect(
      startingCheckQuestionsInputSchema.safeParse({
        course_id: SAMPLE_ID_1,
        topic_ids: [SAMPLE_ID_2, SAMPLE_ID_2],
      }).success,
    ).toBe(false)

    expect(
      quizQuestionsInputSchema.safeParse({
        course_id: SAMPLE_ID_1,
        topic_ids: [SAMPLE_ID_2],
        count: 7,
      }).success,
    ).toBe(false)

    expect(
      suggestionCardsInputSchema.safeParse({
        scope: 'student',
      }).success,
    ).toBe(false)

    expect(
      suggestionCardsInputSchema.safeParse({
        scope: 'student',
        student_id: SAMPLE_ID_1,
      }).success,
    ).toBe(true)

    // Feedback requires XOR of draft_id and rule_card_key
    expect(
      kaviFeedbackCreateSchema.safeParse({
        feature: 'suggestion_cards',
        rating: 'not_now',
      }).success,
    ).toBe(false)

    expect(
      kaviFeedbackCreateSchema.safeParse({
        draft_id: SAMPLE_ID_1,
        rule_card_key: 'rule:needs_work_twice:course1:topic1',
        feature: 'suggestion_cards',
        rating: 'not_now',
      }).success,
    ).toBe(false)

    expect(
      kaviFeedbackCreateSchema.safeParse({
        rule_card_key: 'rule:needs_work_twice:course1:topic1',
        feature: 'suggestion_cards',
        rating: 'not_now',
        reason_chip: 'already_planned',
      }).success,
    ).toBe(true)
  })

  it('requires at least one Based on citation on Ask Kavi answers and suggestion cards', () => {
    expect(
      askKaviDraftSchema.safeParse({
        answer: 'Casey has improved steadily on linear equations over the last two lessons.',
        based_on: [],
        suggestions: [],
      }).success,
    ).toBe(false)

    expect(
      askKaviDraftSchema.safeParse({
        answer: 'Casey handled substitution well on 20 Nov, though sign errors appeared on 24 Nov.',
        based_on: [
          {
            source_type: 'lesson_summary',
            source_id: SAMPLE_ID_1,
            label: 'Summary of 24 Nov',
            occurred_at: '2026-11-24T16:00:00Z',
          },
        ],
        suggestions: [],
      }).success,
    ).toBe(true)
  })

  it('exports valid JSON Schema for every Kavi feature draft and stream input', () => {
    for (const feature of KAVI_FEATURES) {
      const jsonSchema = toProviderJsonSchema(kaviDraftSchemas[feature])
      expect(jsonSchema).toHaveProperty('type', 'object')
      expect(jsonSchema).toHaveProperty('additionalProperties', false)
    }

    for (const feature of KAVI_STREAM_FEATURES) {
      const inputJsonSchema = toProviderJsonSchema(kaviStreamInputSchemas[feature])
      expect(inputJsonSchema).toHaveProperty('type', 'object')
    }

    const planDraftSample = coursePlanDraftSchema.parse({
      modules: [
        {
          title: 'Linear Equations and Inequalities',
          description: 'Solving one-variable and simultaneous linear equations.',
          why_this_order: 'Establishes algebraic manipulation needed for quadratics.',
          topics: [
            {
              title: 'Simultaneous linear equations by elimination',
              objectives: [
                'Eliminate a variable by adding or subtracting equations',
                'Check solutions by substituting into both original equations',
              ],
            },
          ],
        },
      ],
    })
    expect(planDraftSample.modules).toHaveLength(1)
  })

  it('caps course plan module titles at 120 characters to match plan_modules.title and save route', () => {
    const validModule = {
      title: 'A'.repeat(120),
      description: 'Core chemical bonding and stoichiometry.',
      why_this_order: 'Establishes atomic structure before reactions.',
      topics: [
        {
          title: 'Ionic and covalent bonding',
          objectives: ['Compare electron transfer and electron sharing'],
        },
      ],
    }

    expect(coursePlanDraftSchema.safeParse({ modules: [validModule] }).success).toBe(true)
    expect(
      coursePlanDraftSchema.safeParse({
        modules: [{ ...validModule, title: 'A'.repeat(121) }],
      }).success,
    ).toBe(false)
  })
})

describe('Kavi pre-flight not_enough evaluators (DM-22, $0 cost)', () => {
  it('enforces course plan prompt length and word floor (04 CRS-06)', () => {
    expect(checkCoursePlanPromptEnough('Algebra')).toEqual({
      ok: false,
      reason_code: 'prompt_too_short',
    })
    expect(checkCoursePlanPromptEnough('Twentycharssinglewrd')).toEqual({
      ok: false,
      reason_code: 'prompt_too_short',
    })
    expect(
      checkCoursePlanPromptEnough('SS2 Algebra course covering quadratics and graphs'),
    ).toEqual({ ok: true })
  })

  it('flags one-word topics with no objectives while allowing multi-word or objective-backed topics', () => {
    expect(isTopicDetailedEnoughForQuestions({ title: 'Revision', objectives: [] })).toBe(false)
    expect(isTopicDetailedEnoughForQuestions({ title: 'Revision', objectives: ['   '] })).toBe(false)
    expect(
      isTopicDetailedEnoughForQuestions({
        title: 'Revision',
        objectives: ['Solve simultaneous linear equations'],
      }),
    ).toBe(true)
    expect(
      isTopicDetailedEnoughForQuestions({
        title: 'Quadratic graphs',
        objectives: [],
      }),
    ).toBe(true)
  })

  it('enforces lesson plan, lesson notes, student history, untouched modules, and homework floors', () => {
    expect(
      checkLessonPlanContextEnough({
        lessonTopic: 'Quadratics',
        hasLinkedPlanTopic: false,
        hasPriorCompletedSummary: false,
      }),
    ).toEqual({ ok: false, reason_code: 'lesson_topic_too_thin' })

    expect(
      checkLessonPlanContextEnough({
        lessonTopic: 'Quadratics',
        hasLinkedPlanTopic: true,
        hasPriorCompletedSummary: false,
      }),
    ).toEqual({ ok: true })

    expect(checkLessonNotesEnough('')).toEqual({
      ok: false,
      reason_code: 'empty_lesson_notes',
    })
    expect(checkLessonNotesEnough('Good effort')).toEqual({
      ok: false,
      reason_code: 'lesson_notes_too_short',
    })
    expect(
      checkLessonNotesEnough('Covered elimination; Casey struggled with negative signs on Q3.'),
    ).toEqual({ ok: true })

    expect(checkStudentHistoryEnough(1)).toEqual({
      ok: false,
      reason_code: 'fewer_than_two_summaries',
    })
    expect(checkStudentHistoryEnough(2)).toEqual({ ok: true })

    expect(checkUntouchedModulesEnough(0)).toEqual({
      ok: false,
      reason_code: 'no_untouched_modules',
    })
    expect(checkUntouchedModulesEnough(3)).toEqual({ ok: true })

    expect(checkHomeworkSubmissionEnough({ typedAnswer: '  ', imageCount: 0 })).toEqual({
      ok: false,
      reason_code: 'empty_submission',
    })
    expect(checkHomeworkSubmissionEnough({ typedAnswer: '', imageCount: 1 })).toEqual({
      ok: true,
    })
  })

  it('formats deterministic durable-job deduplication keys (DM-24)', () => {
    expect(buildKaviTranscribeDedupeKey(SAMPLE_ID_1, 2)).toBe(`kavi_transcribe:${SAMPLE_ID_1}:2`)
    expect(buildKaviSummaryDraftDedupeKey(SAMPLE_ID_1, 2, 3)).toBe(
      `kavi_summary_draft:${SAMPLE_ID_1}:2:3`,
    )
  })
})
