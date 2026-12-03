import type { KaviAccountSettings, KaviFeature } from '../contracts'
import type { KaviVisionImage } from '../providers/types'

export interface KaviEvalCase<K extends KaviFeature = KaviFeature> {
  readonly id: string
  readonly title: string
  readonly feature: K
  readonly settings: KaviAccountSettings
  readonly promptContext: Readonly<Record<string, unknown>>
  readonly images?: readonly KaviVisionImage[]
  readonly fixtureHints?: Readonly<Record<string, unknown>>
  readonly expectedLessonMinutes?: number
  readonly explicitCourseLevel?: string | null
  readonly allowedCitationSourceIds?: readonly string[]
}

const ID_COURSE_MATHS = '10000000-0000-4000-8000-000000000101'
const ID_COURSE_ENGLISH = '10000000-0000-4000-8000-000000000102'
const ID_MOD_UNTOUCHED_1 = '20000000-0000-4000-8000-000000000201'
const ID_MOD_UNTOUCHED_2 = '20000000-0000-4000-8000-000000000202'
const ID_TOPIC_ELIM = '30000000-0000-4000-8000-000000000301'
const ID_TOPIC_QUAD = '30000000-0000-4000-8000-000000000302'
const ID_TOPIC_INDICES = '30000000-0000-4000-8000-000000000303'
const ID_LESSON_1 = '40000000-0000-4000-8000-000000000401'
const ID_SUMMARY_NOV_20 = '50000000-0000-4000-8000-000000000501'
const ID_SUMMARY_NOV_24 = '50000000-0000-4000-8000-000000000502'
const ID_HW_MARKED_1 = '60000000-0000-4000-8000-000000000601'

// Minimal valid 1x1 PNG for multimodal homework_feedback smoke verification
const SYNTHETIC_WORKSHEET_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const SETTINGS_NIGERIA_SS: KaviAccountSettings = {
  writing_style: 'structured',
  language: 'en-GB',
  level_scheme: 'jss_ss',
  audience: 'children_teens',
  draft_lesson_summaries: true,
  dashboard_suggestions: true,
  read_handed_in_work: true,
}

const SETTINGS_UK_DETAILED: KaviAccountSettings = {
  writing_style: 'detailed',
  language: 'en-GB',
  level_scheme: 'year_1_13',
  audience: 'children_teens',
  draft_lesson_summaries: true,
  dashboard_suggestions: true,
  read_handed_in_work: true,
}

const SETTINGS_ADULT_CONCISE: KaviAccountSettings = {
  writing_style: 'concise',
  language: 'en-GB',
  level_scheme: 'none',
  audience: 'adults',
  draft_lesson_summaries: true,
  dashboard_suggestions: true,
  read_handed_in_work: true,
}

/**
 * Synthetic golden EdTech benchmark covering all 12 Kavi features across
 * Nigerian JSS/SS, Year 1-13, and Adult learner contexts and all 3 writing styles.
 * Contains ZERO real student data (Standard 09).
 */
export const GOLDEN_KAVI_EVAL_DATASET: readonly KaviEvalCase[] = [
  {
    id: 'course-plan-ss2-maths',
    title: 'Course plan: SS2 Mathematics algebra & quadratics (Structured, JSS/SS)',
    feature: 'course_plan',
    settings: SETTINGS_NIGERIA_SS,
    explicitCourseLevel: 'SS2',
    promptContext: {
      course_subject: 'Mathematics',
      course_description: 'Small-group SS2 algebra foundation and quadratic equations.',
      level: 'SS2',
      tutor_prompt:
        'A 10-week course for three SS2 students confident with linear equations in one variable, moving through simultaneous equations, indices, factorising quadratics, and sketching quadratic graphs.',
      teaching_context: {
        audience: 'children_teens',
        class_format: 'small_groups',
      },
    },
    fixtureHints: { courseId: ID_COURSE_MATHS },
  },
  {
    id: 'course-plan-adult-data',
    title: 'Course plan: Adult Python data analysis with level_scheme=none (Concise)',
    feature: 'course_plan',
    settings: SETTINGS_ADULT_CONCISE,
    explicitCourseLevel: null,
    promptContext: {
      course_subject: 'Data Analysis with Python',
      course_description: 'One-to-one practical data cleaning and visualisation for an analyst.',
      level: null,
      tutor_prompt:
        'Eight-week practical course for a financial analyst learning pandas data frames, cleaning messy spreadsheets, grouping and aggregation, and clear chart design.',
      teaching_context: {
        audience: 'adults',
        class_format: 'one_to_one',
      },
    },
    fixtureHints: { courseId: ID_COURSE_ENGLISH },
  },
  {
    id: 'regen-untouched-modules-ss2',
    title: 'Regenerate untouched modules: keep taught Module 1, redraft untouched Modules 2–3',
    feature: 'regenerate_untouched_modules',
    settings: SETTINGS_NIGERIA_SS,
    explicitCourseLevel: 'SS2',
    promptContext: {
      course_subject: 'Mathematics',
      level: 'SS2',
      kept_in_use_modules: [
        {
          title: 'Linear Equations in One and Two Variables',
          topics: ['Solving linear equations', 'Simultaneous linear equations by elimination'],
        },
      ],
      untouched_module_ids: [ID_MOD_UNTOUCHED_1, ID_MOD_UNTOUCHED_2],
      untouched_modules: [
        { id: ID_MOD_UNTOUCHED_1, title: 'Quadratics', topics: ['Factorising'] },
        { id: ID_MOD_UNTOUCHED_2, title: 'Graphs', topics: ['Plotting curves'] },
      ],
      guidance: 'Make objectives sharper and connect factorising directly to finding graph roots.',
    },
    fixtureHints: {
      keptModuleCount: 1,
      untouchedModuleIds: [ID_MOD_UNTOUCHED_1, ID_MOD_UNTOUCHED_2],
    },
  },
  {
    id: 'starting-check-ss2-maths',
    title: 'Starting check MCQs: 2 diagnostic questions per topic, shuffle-safe',
    feature: 'starting_check_questions',
    settings: SETTINGS_NIGERIA_SS,
    explicitCourseLevel: 'SS2',
    promptContext: {
      course_subject: 'Mathematics',
      level: 'SS2',
      allowed_topic_ids: [ID_TOPIC_ELIM, ID_TOPIC_QUAD],
      pre_skipped_topics: [],
      topics: [
        {
          topic_id: ID_TOPIC_ELIM,
          title: 'Simultaneous linear equations by elimination',
          objectives: [
            'Eliminate one variable by adding or subtracting aligned linear equations',
            'Substitute back to verify both unknowns',
          ],
        },
        {
          topic_id: ID_TOPIC_QUAD,
          title: 'Factorising monic quadratic expressions',
          objectives: ['Factorise x^2 + bx + c into two linear brackets'],
        },
      ],
    },
    fixtureHints: { topicIds: [ID_TOPIC_ELIM, ID_TOPIC_QUAD] },
  },
  {
    id: 'suggested-topic-order-diag',
    title: 'Suggested topic order: sequence missed foundation topics first',
    feature: 'suggested_topic_order',
    settings: SETTINGS_NIGERIA_SS,
    explicitCourseLevel: 'SS2',
    promptContext: {
      course_subject: 'Mathematics',
      allowed_topic_ids: [ID_TOPIC_INDICES, ID_TOPIC_ELIM, ID_TOPIC_QUAD],
      check_results_by_topic: [
        { topic_id: ID_TOPIC_INDICES, title: 'Laws of indices', result: 'didnt_know' },
        {
          topic_id: ID_TOPIC_ELIM,
          title: 'Simultaneous linear equations by elimination',
          result: 'didnt_know',
        },
        {
          topic_id: ID_TOPIC_QUAD,
          title: 'Factorising monic quadratic expressions',
          result: 'not_sure_yet',
        },
      ],
    },
    fixtureHints: { topicIds: [ID_TOPIC_INDICES, ID_TOPIC_ELIM, ID_TOPIC_QUAD] },
  },
  {
    id: 'lesson-plan-45min-teens',
    title: 'Lesson plan: 45-minute teen algebra lesson with exact time budget',
    feature: 'lesson_plan',
    settings: SETTINGS_NIGERIA_SS,
    expectedLessonMinutes: 45,
    explicitCourseLevel: 'SS2',
    promptContext: {
      lesson_topic: 'Simultaneous linear equations by elimination',
      duration_minutes: 45,
      linked_plan_topic: {
        topic_id: ID_TOPIC_ELIM,
        title: 'Simultaneous linear equations by elimination',
        objectives: [
          'Eliminate a variable cleanly when coefficients carry negative signs',
          'Check solutions in both original equations',
        ],
      },
      previous_summary: {
        what_we_covered: ['Substitution method for simultaneous equations'],
        what_to_work_on: 'Careful handling of negative signs when expanding brackets.',
      },
    },
    fixtureHints: { durationMinutes: 45 },
  },
  {
    id: 'lesson-plan-60min-adult',
    title: 'Lesson plan: 60-minute adult data-cleaning lesson with exact time budget',
    feature: 'lesson_plan',
    settings: SETTINGS_ADULT_CONCISE,
    expectedLessonMinutes: 60,
    explicitCourseLevel: null,
    promptContext: {
      lesson_topic: 'Handling missing values and duplicate rows in pandas',
      duration_minutes: 60,
      linked_plan_topic: {
        topic_id: ID_TOPIC_ELIM,
        title: 'Cleaning tabular datasets in pandas',
        objectives: [
          'Inspect missingness patterns and choose between dropping and imputing values',
          'Deduplicate records deterministically on composite business keys',
        ],
      },
      previous_summary: null,
    },
    fixtureHints: { durationMinutes: 60 },
  },
  {
    id: 'summary-from-recording-ss2',
    title: 'Summary from recording: Nigerian SS2 simultaneous equations transcript (Detailed)',
    feature: 'summary_from_recording',
    settings: SETTINGS_UK_DETAILED,
    explicitCourseLevel: 'Year 10',
    promptContext: {
      lesson_topic: 'Simultaneous linear equations by elimination',
      student_first_names: ['Chinedu'],
      allowed_topic_ids: [ID_TOPIC_ELIM, ID_TOPIC_QUAD],
      course_topics: [
        { id: ID_TOPIC_ELIM, title: 'Simultaneous linear equations by elimination' },
        { id: ID_TOPIC_QUAD, title: 'Factorising monic quadratic expressions' },
      ],
      ticked_objectives_in_lesson: ['Substitute back to verify both unknowns'],
      quick_check_totals: '3 of 4 correct on elimination starter',
      previous_what_to_work_on: 'Checking negative signs when expanding brackets.',
      transcript_utterances: [
        '[00:12] Speaker 0 (Tutor): Let us line up 3x + 2y = 16 and 3x - 2y = 8 and eliminate x.',
        '[00:45] Speaker 1 (Chinedu): Subtracting 3x minus 3x cancels x, then 2y minus negative 2y gives 4y equals 8, so y is 2.',
        '[01:20] Speaker 0 (Tutor): Good catch on minus negative 2y. Earlier on question 3 you wrote zero instead of 4y, so write the bracketed subtraction line each time.',
      ],
    },
    fixtureHints: { topicIds: [ID_TOPIC_ELIM] },
  },
  {
    id: 'summary-from-notes-concise',
    title: 'Summary from lesson notes: Concise style (1–3 sentences per section)',
    feature: 'summary_from_notes',
    settings: SETTINGS_ADULT_CONCISE,
    explicitCourseLevel: null,
    promptContext: {
      lesson_topic: 'Simultaneous linear equations by elimination',
      student_first_names: ['Tobi'],
      allowed_topic_ids: [ID_TOPIC_ELIM],
      lesson_notes:
        'Covered elimination on 4 pairs. Tobi set up Q1 and Q2 accurately and checked answers by substitution. On Q3 and Q4, Tobi mixed up the sign when subtracting -3y; writing the subtraction in brackets fixed it.',
      ticked_objectives_in_lesson: [],
      previous_what_to_work_on: null,
    },
    fixtureHints: { topicIds: [ID_TOPIC_ELIM] },
  },
  {
    id: 'homework-suggestion-elim',
    title: 'Homework suggestion: targeted follow-up worksheet from lesson summary',
    feature: 'homework_suggestion',
    settings: SETTINGS_NIGERIA_SS,
    explicitCourseLevel: 'SS2',
    promptContext: {
      lesson_topic: 'Simultaneous linear equations by elimination',
      allowed_topic_ids: [ID_TOPIC_ELIM],
      what_went_well: 'Accurate setup and substitution checks on positive coefficients.',
      what_to_work_on: 'Subtracting equations that contain negative y-terms.',
    },
    fixtureHints: { topicIds: [ID_TOPIC_ELIM] },
  },
  {
    id: 'homework-feedback-handwritten',
    title: 'Homework feedback: constructive guidance with zero numerical score leak',
    feature: 'homework_feedback',
    settings: SETTINGS_NIGERIA_SS,
    explicitCourseLevel: 'SS2',
    promptContext: {
      homework_title: 'Five elimination practice equations',
      homework_instructions:
        'Solve all five simultaneous equation pairs using elimination and show your substitution check.',
      linked_topics: ['Simultaneous linear equations by elimination'],
      student_first_name: 'Amaka',
      typed_answer:
        '1) x=3, y=2 (checked: 2(3)+2=8). 2) x=5, y=-1 (checked). 3) 4x - 2y = 10 and 4x - 5y = 4 -> subtracted to get -7y = 6 so y = -6/7.',
    },
    images: [{ mediaType: 'image/png', base64Data: SYNTHETIC_WORKSHEET_PNG }],
  },
  {
    id: 'quiz-questions-year9-mixed',
    title: 'Quiz MCQs: 5 mixed-difficulty questions with teaching explanations',
    feature: 'quiz_questions',
    settings: SETTINGS_UK_DETAILED,
    explicitCourseLevel: 'Year 9',
    promptContext: {
      course_subject: 'Mathematics',
      level: 'Year 9',
      count: 5,
      difficulty: 'mixed',
      allowed_topic_ids: [ID_TOPIC_ELIM, ID_TOPIC_QUAD],
      pre_skipped_topics: [],
      topics: [
        {
          topic_id: ID_TOPIC_ELIM,
          title: 'Simultaneous linear equations by elimination',
          objectives: ['Eliminate one unknown by adding or subtracting linear equations'],
        },
        {
          topic_id: ID_TOPIC_QUAD,
          title: 'Factorising monic quadratic expressions',
          objectives: ['Factorise x^2 + bx + c into two brackets'],
        },
      ],
    },
    fixtureHints: { topicIds: [ID_TOPIC_ELIM, ID_TOPIC_QUAD], questionCount: 5 },
  },
  {
    id: 'ask-kavi-student-progress',
    title: 'Ask Kavi: grounded student progress answer citing verified summaries',
    feature: 'ask_kavi',
    settings: SETTINGS_NIGERIA_SS,
    explicitCourseLevel: 'SS2',
    allowedCitationSourceIds: [ID_SUMMARY_NOV_20, ID_SUMMARY_NOV_24, ID_HW_MARKED_1],
    promptContext: {
      student_first_name: 'Chinedu',
      student_goal: 'Score an A in SS2 Mathematics term exam.',
      question: 'How is Chinedu doing with simultaneous equations?',
      allowed_citation_source_ids: [ID_SUMMARY_NOV_20, ID_SUMMARY_NOV_24, ID_HW_MARKED_1],
      completed_summaries: [
        {
          source_id: ID_SUMMARY_NOV_20,
          occurred_at: '2026-11-20T15:00:00Z',
          label: 'Summary of 20 Nov',
          what_went_well: 'Solved substitution pairs confidently.',
          what_to_work_on: 'Aligning x and y terms before eliminating.',
        },
        {
          source_id: ID_SUMMARY_NOV_24,
          occurred_at: '2026-11-24T16:00:00Z',
          label: 'Summary of 24 Nov',
          what_went_well: 'Verified every answer by substitution.',
          what_to_work_on: 'Watch sign flips when subtracting negative coefficients.',
        },
      ],
      marked_homework: [
        {
          source_id: ID_HW_MARKED_1,
          label: 'Elimination worksheet (marked)',
          summary: 'Strong setup; one sign slip on question 3.',
        },
      ],
      upcoming_lessons: [{ lesson_id: ID_LESSON_1, topic_id: null }],
      course_topics: [{ topic_id: ID_TOPIC_ELIM, title: 'Simultaneous linear equations by elimination' }],
    },
    fixtureHints: {
      primaryCitationId: ID_SUMMARY_NOV_24,
      topicIds: [ID_TOPIC_ELIM],
      lessonId: ID_LESSON_1,
      courseId: ID_COURSE_MATHS,
    },
  },
  {
    id: 'suggestion-cards-dashboard',
    title: 'Dashboard suggestion cards: grounded next-step card without repeating fixed rules',
    feature: 'suggestion_cards',
    settings: SETTINGS_NIGERIA_SS,
    explicitCourseLevel: 'SS2',
    allowedCitationSourceIds: [ID_SUMMARY_NOV_20, ID_SUMMARY_NOV_24],
    promptContext: {
      scope: 'dashboard',
      allowed_citation_source_ids: [ID_SUMMARY_NOV_20, ID_SUMMARY_NOV_24],
      recent_summaries: [
        {
          source_id: ID_SUMMARY_NOV_20,
          occurred_at: '2026-11-20T15:00:00Z',
          label: 'Summary of 20 Nov',
          what_to_work_on: 'Negative sign subtraction in simultaneous equations.',
        },
        {
          source_id: ID_SUMMARY_NOV_24,
          occurred_at: '2026-11-24T16:00:00Z',
          label: 'Summary of 24 Nov',
          what_to_work_on: 'Still slipping on minus-negative terms in elimination.',
        },
      ],
      upcoming_lessons: [{ lesson_id: ID_LESSON_1, course_id: ID_COURSE_MATHS }],
      course_topics: [{ topic_id: ID_TOPIC_ELIM, title: 'Simultaneous linear equations by elimination' }],
    },
    fixtureHints: {
      primaryCitationId: ID_SUMMARY_NOV_24,
      topicIds: [ID_TOPIC_ELIM],
      lessonId: ID_LESSON_1,
      courseId: ID_COURSE_MATHS,
    },
  },
]
