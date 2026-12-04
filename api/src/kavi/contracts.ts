import { z } from 'zod'

/**
 * Kavi API, SSE, Draft, Feedback, and Job Contracts.
 *
 * Authority:
 * - docs/engineering/standards/03, 04, 05, 08, 09
 * - docs/design/redesign/00-decisions.md (§9, §14d, §16, §17, §19)
 * - docs/design/redesign/20-data-model.md (DM-21 to DM-30)
 * - docs/design/kavi/README.md & engineer-brief.md
 */

export const KAVI_RECORDING_MIN_SECONDS = 300
export const KAVI_MIN_TEXT_CONTEXT_CHARS = 20
export const KAVI_STREAM_TIMEOUT_MS = 60_000
export const KAVI_FEEDBACK_TEXT_MAX_CHARS = 500

export const KAVI_FEATURES = [
  'course_plan',
  'regenerate_untouched_modules',
  'starting_check_questions',
  'suggested_topic_order',
  'lesson_plan',
  'summary_from_recording',
  'summary_from_notes',
  'homework_suggestion',
  'homework_feedback',
  'quiz_questions',
  'ask_kavi',
  'suggestion_cards',
] as const

export type KaviFeature = (typeof KAVI_FEATURES)[number]
export const kaviFeatureSchema = z.enum(KAVI_FEATURES)

/**
 * Interactive features served over `POST /kavi/:feature/stream`.
 * `summary_from_recording` runs exclusively on `durable_jobs` (DM-24).
 */
export const KAVI_STREAM_FEATURES = [
  'course_plan',
  'regenerate_untouched_modules',
  'starting_check_questions',
  'suggested_topic_order',
  'lesson_plan',
  'summary_from_notes',
  'homework_suggestion',
  'homework_feedback',
  'quiz_questions',
  'ask_kavi',
  'suggestion_cards',
] as const

export type KaviStreamFeature = (typeof KAVI_STREAM_FEATURES)[number]
export const kaviStreamFeatureSchema = z.enum(KAVI_STREAM_FEATURES)

/**
 * Hard privacy invariant (00 §16, DM-25):
 * - `student_notes` may NEVER be read by any Kavi feature.
 * - `lesson_notes` may ONLY be read by `summary_from_notes`, for that one lesson,
 *   when the tutor explicitly presses Draft with Kavi.
 */
export const KAVI_STUDENT_NOTES_ALLOWED_FEATURES: readonly KaviFeature[] = [] as const
export const KAVI_LESSON_NOTES_ALLOWED_FEATURES = ['summary_from_notes'] as const

export function canFeatureReadLessonNotes(feature: KaviFeature): feature is 'summary_from_notes' {
  return feature === 'summary_from_notes'
}

export function canFeatureReadStudentNotes(_feature: KaviFeature): false {
  return false
}

// ── Settings & Enums (12 CFG-K, CFG-T; 20 DM-28) ────────────────────────────

export const KAVI_WRITING_STYLES = ['detailed', 'structured', 'concise'] as const
export type KaviWritingStyle = (typeof KAVI_WRITING_STYLES)[number]
export const kaviWritingStyleSchema = z.enum(KAVI_WRITING_STYLES)

export const KAVI_LEVEL_SCHEMES = ['none', 'jss_ss', 'year_1_13', 'grade_1_12'] as const
export type KaviLevelScheme = (typeof KAVI_LEVEL_SCHEMES)[number]
export const kaviLevelSchemeSchema = z.enum(KAVI_LEVEL_SCHEMES)

export const KAVI_AUDIENCES = ['children_teens', 'adults', 'both'] as const
export type KaviAudience = (typeof KAVI_AUDIENCES)[number]
export const kaviAudienceSchema = z.enum(KAVI_AUDIENCES)

export const KAVI_RELATED_ENTITY_TYPES = [
  'course',
  'lesson',
  'homework',
  'submission',
  'quiz',
  'starting_check',
  'student',
  'account',
] as const
export type KaviRelatedEntityType = (typeof KAVI_RELATED_ENTITY_TYPES)[number]
export const kaviRelatedEntityTypeSchema = z.enum(KAVI_RELATED_ENTITY_TYPES)

export const KAVI_REQUEST_STATUSES = [
  'running',
  'succeeded',
  'failed',
  'not_enough',
  'cancelled',
  'not_available',
] as const
export type KaviRequestStatus = (typeof KAVI_REQUEST_STATUSES)[number]
export const kaviRequestStatusSchema = z.enum(KAVI_REQUEST_STATUSES)

export const KAVI_DRAFT_STATUSES = [
  'ready',
  'used',
  'partly_used',
  'discarded',
  'failed',
  'expired',
] as const
export type KaviDraftStatus = (typeof KAVI_DRAFT_STATUSES)[number]
export const kaviDraftStatusSchema = z.enum(KAVI_DRAFT_STATUSES)

export const KAVI_TRANSCRIPT_STATUSES = ['pending', 'ready', 'skipped', 'failed'] as const
export type KaviTranscriptStatus = (typeof KAVI_TRANSCRIPT_STATUSES)[number]
export const kaviTranscriptStatusSchema = z.enum(KAVI_TRANSCRIPT_STATUSES)

export const KAVI_TRANSCRIPT_SKIP_REASONS = [
  'consent_missing',
  'too_short',
  'kavi_off',
] as const
export type KaviTranscriptSkipReason = (typeof KAVI_TRANSCRIPT_SKIP_REASONS)[number]
export const kaviTranscriptSkipReasonSchema = z.enum(KAVI_TRANSCRIPT_SKIP_REASONS)

export const KAVI_ERROR_KINDS = [
  'not_enough',
  'couldnt_generate',
  'not_available',
  'conflict',
  'rate_limited',
] as const
export type KaviErrorKind = (typeof KAVI_ERROR_KINDS)[number]
export const kaviErrorKindSchema = z.enum(KAVI_ERROR_KINDS)

export const KAVI_ERROR_CODES = [
  'KAVI_NOT_ENOUGH',
  'KAVI_COULDNT_GENERATE',
  'KAVI_NOT_AVAILABLE',
  'KAVI_STREAM_IN_PROGRESS',
  'RATE_LIMITED',
] as const
export type KaviErrorCode = (typeof KAVI_ERROR_CODES)[number]
export const kaviErrorCodeSchema = z.enum(KAVI_ERROR_CODES)

export const kaviAccountSettingsSchema = z.strictObject({
  writing_style: kaviWritingStyleSchema.default('structured'),
  language: z.literal('en-GB').default('en-GB'),
  level_scheme: kaviLevelSchemeSchema.default('none'),
  audience: kaviAudienceSchema.default('both'),
  draft_lesson_summaries: z.boolean().default(true),
  dashboard_suggestions: z.boolean().default(true),
  read_handed_in_work: z.boolean().default(true),
})
export type KaviAccountSettings = z.infer<typeof kaviAccountSettingsSchema>

export const kaviSettingsPatchSchema = z.strictObject({
  writing_style: kaviWritingStyleSchema.optional(),
  level_scheme: kaviLevelSchemeSchema.optional(),
  draft_lesson_summaries: z.boolean().optional(),
  dashboard_suggestions: z.boolean().optional(),
  read_handed_in_work: z.boolean().optional(),
}).refine((patch) => Object.keys(patch).length > 0, {
  message: 'At least one setting must be provided.',
})
export type KaviSettingsPatch = z.infer<typeof kaviSettingsPatchSchema>

export const kaviFeatureFlagsSchema = z.strictObject({
  course_plan: z.boolean(),
  regenerate_untouched_modules: z.boolean(),
  starting_check_questions: z.boolean(),
  suggested_topic_order: z.boolean(),
  lesson_plan: z.boolean(),
  summary_from_recording: z.boolean(),
  summary_from_notes: z.boolean(),
  homework_suggestion: z.boolean(),
  homework_feedback: z.boolean(),
  quiz_questions: z.boolean(),
  ask_kavi: z.boolean(),
  suggestion_cards: z.boolean(),
})
export type KaviFeatureFlags = z.infer<typeof kaviFeatureFlagsSchema>

export const kaviAvailabilityResponseSchema = z.strictObject({
  configured: z.boolean(),
  transcription_configured: z.boolean(),
  can_manage_settings: z.boolean(),
  features: kaviFeatureFlagsSchema,
  settings: kaviAccountSettingsSchema,
})
export type KaviAvailabilityResponse = z.infer<typeof kaviAvailabilityResponseSchema>

export interface KaviPublicDraft<K extends KaviFeature = KaviFeature> {
  id: string
  request_id: string
  feature: K
  related_type: KaviRelatedEntityType
  related_id: string
  recording_version: number | null
  transcript_id: string | null
  output: KaviDraftMap[K]
  /** Alias of `output` matching SSE `event: done` (`done.draft`) so frontend code can read `.draft` uniformly. */
  draft: KaviDraftMap[K]
  status: KaviDraftStatus
  expires_at: string
  created_at: string
}

// ── Shared Primitives ────────────────────────────────────────────────────────

const idSchema = z.uuid()
const shortLabelSchema = z.string().trim().min(2).max(160)
const moduleTitleSchema = z.string().trim().min(2).max(120)
const nonEmptyOptionSchema = z.string().trim().min(1).max(300)

function hasUniqueNormalizedStrings(values: readonly string[]): boolean {
  const seen = new Set<string>()
  for (const raw of values) {
    const normalized = raw.trim().toLowerCase().replace(/\s+/g, ' ')
    if (seen.has(normalized)) return false
    seen.add(normalized)
  }
  return true
}

export function countWords(input: string): number {
  const trimmed = input.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

// ── Client Request Input Schemas (Strict: no school_id / role / notes) ───────

/** 1. Course plan draft (04 CRS-06) */
export const coursePlanInputSchema = z.strictObject({
  course_id: idSchema,
  prompt: z.string().trim().min(1).max(4_000),
  level: z.string().trim().min(1).max(40).nullable().optional(),
  continue_in_background: z.boolean().optional(),
})
export type CoursePlanInput = z.infer<typeof coursePlanInputSchema>

/** 2. Regenerate untouched modules / "tidying a plan" (04 CRS-04) */
export const regenerateUntouchedModulesInputSchema = z.strictObject({
  course_id: idSchema,
  guidance: z.string().trim().min(1).max(1_000).nullable().optional(),
})
export type RegenerateUntouchedModulesInput = z.infer<typeof regenerateUntouchedModulesInputSchema>

/** 3. Starting check questions (04 DIAG-D, DIAG-P) */
export const startingCheckQuestionsInputSchema = z.strictObject({
  course_id: idSchema,
  topic_ids: z.array(idSchema).min(1).max(24).refine(hasUniqueNormalizedStrings, {
    message: 'topic_ids must not contain duplicates.',
  }),
  regenerate_single: z.strictObject({
    topic_id: idSchema,
    question_index: z.union([z.literal(1), z.literal(2)]),
    avoid_stems: z.array(z.string().trim().min(1).max(600)).max(6).optional(),
  }).optional(),
})
export type StartingCheckQuestionsInput = z.infer<typeof startingCheckQuestionsInputSchema>

/** 4. Suggested topic order after a starting check (04 DIAG-R) */
export const suggestedTopicOrderInputSchema = z.strictObject({
  starting_check_id: idSchema,
  attempt_id: idSchema,
})
export type SuggestedTopicOrderInput = z.infer<typeof suggestedTopicOrderInputSchema>

/** 5. Lesson plan (05 LP-01) */
export const lessonPlanInputSchema = z.strictObject({
  lesson_id: idSchema,
  extra_context: z.string().trim().min(1).max(1_000).nullable().optional(),
})
export type LessonPlanInput = z.infer<typeof lessonPlanInputSchema>

/** 7. Summary draft from lesson notes (08 SM-01, SM-02) */
export const summaryFromNotesInputSchema = z.strictObject({
  lesson_id: idSchema,
})
export type SummaryFromNotesInput = z.infer<typeof summaryFromNotesInputSchema>

/** 8. Homework suggestion (10 HW-01) */
/**
 * From a lesson (08 SM-02, Set homework opened from a lesson), or from a course
 * when Set homework is opened anywhere else (10 HW-01, owner decision 2026-12-04):
 * Kavi then uses the course's latest completed summary, its Next and Needs work
 * topics (one student's, for one-to-one), and an optional line from the tutor.
 */
export const homeworkSuggestionInputSchema = z.strictObject({
  lesson_id: idSchema.optional(),
  summary_draft_id: idSchema.optional(),
  course_id: idSchema.optional(),
  student_id: idSchema.optional(),
  brief: z.string().trim().max(300).optional(),
}).superRefine((value, ctx) => {
  if (Boolean(value.lesson_id) === Boolean(value.course_id)) {
    ctx.addIssue({ code: 'custom', message: 'Send a lesson_id or a course_id, not both.' })
  }
  if (value.course_id && value.summary_draft_id) {
    ctx.addIssue({ code: 'custom', message: 'summary_draft_id goes with a lesson_id.' })
  }
  if (value.lesson_id && (value.student_id || value.brief)) {
    ctx.addIssue({ code: 'custom', message: 'student_id and brief go with a course_id.' })
  }
})
export type HomeworkSuggestionInput = z.infer<typeof homeworkSuggestionInputSchema>

/** 9. Homework feedback draft (10 HW-05) */
export const homeworkFeedbackInputSchema = z.strictObject({
  homework_id: idSchema,
  submission_id: idSchema,
})
export type HomeworkFeedbackInput = z.infer<typeof homeworkFeedbackInputSchema>

/** 10. Quiz questions (11 QZ-01, QZ-02) */
export const quizDifficultySchema = z.enum(['easier', 'mixed', 'harder'])
export type QuizDifficulty = z.infer<typeof quizDifficultySchema>

export const quizQuestionsInputSchema = z.strictObject({
  course_id: idSchema,
  topic_ids: z.array(idSchema).min(1).max(24).refine(hasUniqueNormalizedStrings, {
    message: 'topic_ids must not contain duplicates.',
  }),
  count: z.union([z.literal(1), z.literal(5), z.literal(10), z.literal(15)]).default(5),
  difficulty: quizDifficultySchema.default('mixed'),
  regenerate_single: z.strictObject({
    topic_id: idSchema,
    avoid_stems: z.array(z.string().trim().min(1).max(600)).max(10).optional(),
  }).optional(),
})
export type QuizQuestionsInput = z.infer<typeof quizQuestionsInputSchema>

/** 11. Ask Kavi on a student's page (06 STU-05) */
export const askKaviInputSchema = z.strictObject({
  student_id: idSchema,
  question: z.string().trim().min(2).max(500),
  course_id: idSchema.optional(),
})
export type AskKaviInput = z.infer<typeof askKaviInputSchema>

/** 12. Suggestion cards on dashboard or student page (03 DB-06, 06 STU-05) */
export const suggestionCardsScopeSchema = z.enum(['dashboard', 'student'])
export type SuggestionCardsScope = z.infer<typeof suggestionCardsScopeSchema>

export const suggestionCardsInputSchema = z.strictObject({
  scope: suggestionCardsScopeSchema,
  student_id: idSchema.optional(),
  course_id: idSchema.optional(),
  max_cards: z.number().int().min(1).max(3).default(3),
}).refine((val) => val.scope !== 'student' || Boolean(val.student_id), {
  message: 'student_id is required when scope is student.',
})
export type SuggestionCardsInput = z.infer<typeof suggestionCardsInputSchema>

export const kaviStreamInputSchemas = {
  course_plan: coursePlanInputSchema,
  regenerate_untouched_modules: regenerateUntouchedModulesInputSchema,
  starting_check_questions: startingCheckQuestionsInputSchema,
  suggested_topic_order: suggestedTopicOrderInputSchema,
  lesson_plan: lessonPlanInputSchema,
  summary_from_notes: summaryFromNotesInputSchema,
  homework_suggestion: homeworkSuggestionInputSchema,
  homework_feedback: homeworkFeedbackInputSchema,
  quiz_questions: quizQuestionsInputSchema,
  ask_kavi: askKaviInputSchema,
  suggestion_cards: suggestionCardsInputSchema,
} as const satisfies Record<KaviStreamFeature, z.ZodType>

export type KaviStreamInputMap = {
  [K in KaviStreamFeature]: z.infer<(typeof kaviStreamInputSchemas)[K]>
}

// ── Validated Provider & Draft Output Schemas (DM-22, DM-25, DM-30) ──────────

export const skippedTopicSchema = z.strictObject({
  topic_id: idSchema,
  topic_title: z.string().trim().min(1).max(160),
  reason_code: z.literal('topic_lacks_detail'),
})
export type SkippedTopic = z.infer<typeof skippedTopicSchema>

/** Course plan module & topic shape (04 CRS-04, CRS-06) */
export const coursePlanTopicDraftSchema = z.strictObject({
  title: shortLabelSchema,
  objectives: z.array(z.string().trim().min(3).max(240)).min(1).max(8),
})
export type CoursePlanTopicDraft = z.infer<typeof coursePlanTopicDraftSchema>

export const coursePlanModuleDraftSchema = z.strictObject({
  title: moduleTitleSchema,
  description: z.string().trim().min(5).max(300),
  why_this_order: z.string().trim().min(5).max(240),
  topics: z.array(coursePlanTopicDraftSchema).min(1).max(12),
})
export type CoursePlanModuleDraft = z.infer<typeof coursePlanModuleDraftSchema>

export const coursePlanDraftSchema = z.strictObject({
  modules: z.array(coursePlanModuleDraftSchema).min(1).max(16),
})
export type CoursePlanDraft = z.infer<typeof coursePlanDraftSchema>

/**
 * Regenerate untouched modules (04 CRS-04).
 * Safety rule (DM-25): No `decision` or `selected` field exists on proposals;
 * the tutor explicitly selects Replace or Keep per module on confirmation.
 */
export const regeneratedModuleProposalSchema = z.strictObject({
  source_module_id: idSchema,
  original_title: shortLabelSchema,
  replacement: coursePlanModuleDraftSchema,
})
export type RegeneratedModuleProposal = z.infer<typeof regeneratedModuleProposalSchema>

export const regenerateUntouchedModulesDraftSchema = z.strictObject({
  kept_module_count: z.number().int().min(0).max(64),
  modules: z.array(regeneratedModuleProposalSchema).min(1).max(16),
})
export type RegenerateUntouchedModulesDraft = z.infer<typeof regenerateUntouchedModulesDraftSchema>

/**
 * Starting check MCQ (04 DIAG-P, 11 Starting check mode).
 * Exactly 4 distinct options, 1 correct (0..3). UI appends greyed 5th "Not sure".
 * No explanation field (students see no answers on starting checks).
 */
const fourOptionsBaseSchema = z.array(nonEmptyOptionSchema).min(4).max(4)

export const startingCheckQuestionDraftSchema = z.strictObject({
  topic_id: idSchema,
  question_index: z.number().int().min(1).max(2),
  stem: z.string().trim().min(5).max(600),
  options: fourOptionsBaseSchema.refine(hasUniqueNormalizedStrings, {
    message: 'MCQ options must be distinct.',
  }),
  correct_index: z.number().int().min(0).max(3),
})
export type StartingCheckQuestionDraft = z.infer<typeof startingCheckQuestionDraftSchema>

export const startingCheckQuestionsDraftSchema = z.strictObject({
  questions: z.array(startingCheckQuestionDraftSchema).min(1).max(48),
  skipped_topics: z.array(skippedTopicSchema).max(24),
})
export type StartingCheckQuestionsDraft = z.infer<typeof startingCheckQuestionsDraftSchema>

/**
 * Suggested topic order (04 DIAG-R).
 * Safety rule: never outputs topic statuses; statuses come from fixed rules.
 */
export const suggestedTopicOrderDraftSchema = z.strictObject({
  ordered_topic_ids: z.array(idSchema).min(1).max(24).refine(hasUniqueNormalizedStrings, {
    message: 'ordered_topic_ids must not contain duplicates.',
  }),
  summary_line: z.string().trim().min(5).max(240),
  rationale: z.string().trim().min(5).max(400),
})
export type SuggestedTopicOrderDraft = z.infer<typeof suggestedTopicOrderDraftSchema>

/** Lesson plan (05 LP-01) */
export const lessonPlanTimedStepSchema = z.strictObject({
  title: shortLabelSchema,
  minutes: z.number().int().min(1).max(90),
  details: z.string().trim().min(5).max(600),
})
export type LessonPlanTimedStep = z.infer<typeof lessonPlanTimedStepSchema>

export const lessonPlanDraftSchema = z.strictObject({
  objectives: z.array(z.string().trim().min(3).max(240)).min(1).max(8),
  timed_structure: z.array(lessonPlanTimedStepSchema).min(2).max(8),
  activities: z.array(z.string().trim().min(5).max(400)).min(1).max(8),
  check_for_understanding: z.array(z.string().trim().min(5).max(300)).min(1).max(5),
})
export type LessonPlanDraft = z.infer<typeof lessonPlanDraftSchema>

/** Homework suggestion (10 HW-01 & 08 SM-02) */
export const homeworkSuggestionDraftSchema = z.strictObject({
  title: z.string().trim().min(2).max(120),
  instructions: z.string().trim().min(5).max(2_000),
  topic_ids: z.array(idSchema).max(8),
})
export type HomeworkSuggestionDraft = z.infer<typeof homeworkSuggestionDraftSchema>

/**
 * Lesson summary draft (08 SM-01, SM-02) — shared by recording & lesson-notes routes.
 * Safety rules (DM-25):
 * - `covered_topic_picks` has NO `selected` / `ticked` boolean and NO `got_it` / `needs_more_work`.
 * - Never includes `lesson_notes`.
 */
export const summaryTopicPickSchema = z.strictObject({
  topic_id: idSchema.nullable(),
  label: shortLabelSchema,
  evidence: z.string().trim().min(3).max(240),
})
export type SummaryTopicPick = z.infer<typeof summaryTopicPickSchema>

export const summaryStudentWorkOnOverrideSchema = z.strictObject({
  student_id: idSchema,
  what_to_work_on: z.string().trim().min(10).max(1_000),
})
export type SummaryStudentWorkOnOverride = z.infer<typeof summaryStudentWorkOnOverrideSchema>

export const lessonSummaryDraftSchema = z.strictObject({
  covered_topic_picks: z.array(summaryTopicPickSchema).max(12),
  what_went_well: z.string().trim().min(10).max(1_500),
  what_to_work_on: z.string().trim().min(10).max(1_500),
  student_work_on_overrides: z.array(summaryStudentWorkOnOverrideSchema).max(30),
  homework_suggestion: homeworkSuggestionDraftSchema.nullable(),
})
export type LessonSummaryDraft = z.infer<typeof lessonSummaryDraftSchema>

/**
 * Homework feedback draft (10 HW-05).
 * Safety rule (DM-25): Strictly no `score`, `mark`, or topic status outcome.
 * When `readable` is false (blurry/illegible image), the service maps the call
 * to `not_enough` (`unreadable_work`) and withholds the draft.
 */
export const homeworkFeedbackProviderOutputSchema = z.strictObject({
  readable: z.boolean(),
  feedback: z.string().trim().max(2_000),
})
export type HomeworkFeedbackProviderOutput = z.infer<typeof homeworkFeedbackProviderOutputSchema>

export const homeworkFeedbackDraftSchema = z.strictObject({
  feedback: z.string().trim().min(10).max(2_000),
})
export type HomeworkFeedbackDraft = z.infer<typeof homeworkFeedbackDraftSchema>

/** Quiz MCQ (11 QZ-01, QZ-02) */
export const quizQuestionDraftSchema = z.strictObject({
  topic_id: idSchema,
  stem: z.string().trim().min(5).max(600),
  options: fourOptionsBaseSchema.refine(hasUniqueNormalizedStrings, {
    message: 'MCQ options must be distinct.',
  }),
  correct_index: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(5).max(500),
})
export type QuizQuestionDraft = z.infer<typeof quizQuestionDraftSchema>

export const quizQuestionsDraftSchema = z.strictObject({
  suggested_title: z.string().trim().min(2).max(120),
  questions: z.array(quizQuestionDraftSchema).min(1).max(15),
  skipped_topics: z.array(skippedTopicSchema).max(24),
})
export type QuizQuestionsDraft = z.infer<typeof quizQuestionsDraftSchema>

/** Citations & Suggestion Cards (03 DB-06, 06 STU-05) */
export const kaviCitationSourceTypeSchema = z.enum([
  'lesson_summary',
  'homework',
  'quiz',
  'starting_check',
  'attendance',
  'topic_status',
])
export type KaviCitationSourceType = z.infer<typeof kaviCitationSourceTypeSchema>

const isoDateOrDatetimeSchema = z
  .string()
  .trim()
  .regex(
    /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?)?$/,
    'Must be an ISO 8601 date or datetime.',
  )

export const kaviCitationSchema = z.strictObject({
  source_type: kaviCitationSourceTypeSchema,
  source_id: idSchema,
  label: z.string().trim().min(2).max(120),
  occurred_at: isoDateOrDatetimeSchema.nullable().optional(),
})
export type KaviCitation = z.infer<typeof kaviCitationSchema>

export const kaviSuggestionActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('set_lesson_topic'),
    lesson_id: idSchema,
    topic_id: idSchema,
    topic_title: shortLabelSchema,
  }),
  z.strictObject({
    kind: z.literal('schedule_lesson'),
    course_id: idSchema,
    topic_id: idSchema.nullable(),
  }),
  z.strictObject({
    kind: z.literal('set_homework'),
    course_id: idSchema,
    student_id: idSchema.nullable(),
    title: z.string().trim().min(2).max(120),
    instructions: z.string().trim().min(5).max(2_000),
    topic_ids: z.array(idSchema).max(8),
  }),
  z.strictObject({
    kind: z.literal('make_topic_next'),
    course_id: idSchema,
    student_id: idSchema.nullable(),
    topic_id: idSchema,
  }),
])
export type KaviSuggestionAction = z.infer<typeof kaviSuggestionActionSchema>

export const kaviSuggestionCardDraftSchema = z.strictObject({
  card_key: z.string().trim().min(3).max(120),
  headline: z.string().trim().min(10).max(240),
  evidence_label: z.string().trim().min(3).max(160),
  based_on: z.array(kaviCitationSchema).min(1).max(5),
  action: kaviSuggestionActionSchema,
})
export type KaviSuggestionCardDraft = z.infer<typeof kaviSuggestionCardDraftSchema>

export const askKaviDraftSchema = z.strictObject({
  answer: z.string().trim().min(10).max(1_200),
  based_on: z.array(kaviCitationSchema).min(1).max(8),
  suggestions: z.array(kaviSuggestionCardDraftSchema).max(3),
})
export type AskKaviDraft = z.infer<typeof askKaviDraftSchema>

export const suggestionCardsDraftSchema = z.strictObject({
  cards: z.array(kaviSuggestionCardDraftSchema).max(3),
})
export type SuggestionCardsDraft = z.infer<typeof suggestionCardsDraftSchema>

export const kaviDraftSchemas = {
  course_plan: coursePlanDraftSchema,
  regenerate_untouched_modules: regenerateUntouchedModulesDraftSchema,
  starting_check_questions: startingCheckQuestionsDraftSchema,
  suggested_topic_order: suggestedTopicOrderDraftSchema,
  lesson_plan: lessonPlanDraftSchema,
  summary_from_recording: lessonSummaryDraftSchema,
  summary_from_notes: lessonSummaryDraftSchema,
  homework_suggestion: homeworkSuggestionDraftSchema,
  homework_feedback: homeworkFeedbackDraftSchema,
  quiz_questions: quizQuestionsDraftSchema,
  ask_kavi: askKaviDraftSchema,
  suggestion_cards: suggestionCardsDraftSchema,
} as const satisfies Record<KaviFeature, z.ZodType>

export type KaviDraftMap = {
  [K in KaviFeature]: z.infer<(typeof kaviDraftSchemas)[K]>
}

/**
 * Convert any Kavi Zod v4 schema into a standard JSON Schema payload suitable
 * for provider structured-output enforcement (Gemini, Anthropic, OpenAI).
 */
export function toProviderJsonSchema(schema: z.ZodType): Record<string, unknown> {
  return z.toJSONSchema(schema, { unrepresentable: 'any' }) as Record<string, unknown>
}

// ── SSE Wire Events (`POST /kavi/:feature/stream`, DM-23) ────────────────────

export const kaviSseStatusEventSchema = z.strictObject({
  request_id: idSchema,
  feature: kaviStreamFeatureSchema,
  state: z.enum(['preparing', 'retrying']),
  clear_items: z.boolean().default(false),
  expected_items: z.number().int().min(1).max(64).optional(),
  completed_items: z.number().int().min(0).max(64).optional(),
})
export type KaviSseStatusEvent = z.infer<typeof kaviSseStatusEventSchema>

export const kaviSseItemEventSchema = z.strictObject({
  request_id: idSchema,
  feature: kaviStreamFeatureSchema,
  index: z.number().int().min(0),
  item_kind: z.enum([
    'module',
    'module_proposal',
    'question',
    'skipped_topic',
    'topic_order',
    'lesson_plan_section',
    'summary_section',
    'homework_suggestion',
    'homework_feedback',
    'answer',
    'suggestion_card',
  ]),
  item: z.unknown(),
})
export type KaviSseItemEvent = z.infer<typeof kaviSseItemEventSchema>

export const kaviSseDoneEventSchema = z.strictObject({
  request_id: idSchema,
  draft_id: idSchema,
  feature: kaviStreamFeatureSchema,
  template_id: z.string().min(2).max(80),
  template_version: z.number().int().min(1),
  model: z.string().min(2).max(120),
  draft: z.unknown(),
})
export type KaviSseDoneEvent = z.infer<typeof kaviSseDoneEventSchema>

export const kaviSseErrorEventSchema = z.strictObject({
  request_id: idSchema,
  code: kaviErrorCodeSchema,
  kind: kaviErrorKindSchema,
  error: z.string().min(2).max(240),
  reason_code: z.string().min(2).max(64).optional(),
  retryable: z.boolean(),
})
export type KaviSseErrorEvent = z.infer<typeof kaviSseErrorEventSchema>

// ── Draft Lifecycle, Recording Status, & Feedback Endpoints (DM-24, DM-27, DM-28) ─

export const kaviLatestDraftQuerySchema = z.strictObject({
  feature: kaviFeatureSchema,
  related_type: kaviRelatedEntityTypeSchema,
  related_id: idSchema,
})
export type KaviLatestDraftQuery = z.infer<typeof kaviLatestDraftQuerySchema>

export const kaviRecordingSummaryStateSchema = z.enum([
  'preparing',
  'ready',
  'no_consent',
  'too_short',
  'kavi_off',
  'failed',
  'none',
])
export type KaviRecordingSummaryState = z.infer<typeof kaviRecordingSummaryStateSchema>

export const kaviDraftStatusUpdateSchema = z.strictObject({
  status: z.enum(['used', 'partly_used', 'discarded']),
})
export type KaviDraftStatusUpdate = z.infer<typeof kaviDraftStatusUpdateSchema>

export const KAVI_FEEDBACK_RATINGS = ['up', 'down', 'not_now'] as const
export type KaviFeedbackRating = (typeof KAVI_FEEDBACK_RATINGS)[number]
export const kaviFeedbackRatingSchema = z.enum(KAVI_FEEDBACK_RATINGS)

export const KAVI_FEEDBACK_REASON_CHIPS = [
  'wrong_facts',
  'not_what_we_did',
  'wrong_level',
  'too_long',
  'already_planned',
  'not_accurate',
  'not_relevant',
  'other',
] as const
export type KaviFeedbackReasonChip = (typeof KAVI_FEEDBACK_REASON_CHIPS)[number]
export const kaviFeedbackReasonChipSchema = z.enum(KAVI_FEEDBACK_REASON_CHIPS)

export const kaviFeedbackCreateSchema = z.strictObject({
  draft_id: idSchema.optional(),
  rule_card_key: z.string().trim().min(3).max(160).optional(),
  feature: kaviFeatureSchema,
  rating: kaviFeedbackRatingSchema,
  reason_chip: kaviFeedbackReasonChipSchema.nullable().optional(),
  text: z.string().trim().max(KAVI_FEEDBACK_TEXT_MAX_CHARS).nullable().optional(),
}).refine((val) => Boolean(val.draft_id) !== Boolean(val.rule_card_key), {
  message: 'Provide exactly one of draft_id or rule_card_key.',
})
export type KaviFeedbackCreate = z.infer<typeof kaviFeedbackCreateSchema>

// ── Background Durable Job Payloads (`durable_jobs`, DM-24) ──────────────────

export const kaviTranscribeJobPayloadSchema = z.strictObject({
  schema_version: z.literal(1),
  school_id: idSchema,
  lesson_id: idSchema,
  recording_id: idSchema,
  recording_version: z.number().int().min(1),
})
export type KaviTranscribeJobPayload = z.infer<typeof kaviTranscribeJobPayloadSchema>

export const kaviSummaryDraftJobPayloadSchema = z.strictObject({
  schema_version: z.literal(1),
  school_id: idSchema,
  lesson_id: idSchema,
  recording_id: idSchema,
  recording_version: z.number().int().min(1),
  transcript_id: idSchema,
  template_version: z.number().int().min(1),
})
export type KaviSummaryDraftJobPayload = z.infer<typeof kaviSummaryDraftJobPayloadSchema>

export const kaviSuggestionRefreshJobPayloadSchema = z.strictObject({
  schema_version: z.literal(1),
  school_id: idSchema,
  tutor_id: idSchema,
  course_id: idSchema,
  trigger: z.enum(['summary_completed', 'homework_marked', 'starting_check_finished']),
  source_entity_id: idSchema,
})
export type KaviSuggestionRefreshJobPayload = z.infer<typeof kaviSuggestionRefreshJobPayloadSchema>

export function buildKaviTranscribeDedupeKey(lessonId: string, recordingVersion: number): string {
  return `kavi_transcribe:${lessonId}:${recordingVersion}`
}

export function buildKaviSummaryDraftDedupeKey(
  lessonId: string,
  recordingVersion: number,
  templateVersion: number,
): string {
  return `kavi_summary_draft:${lessonId}:${recordingVersion}:${templateVersion}`
}

export function buildKaviSuggestionRefreshDedupeKey(
  schoolId: string,
  tutorId: string,
  sourceEntityId: string,
): string {
  return `kavi_suggestion_refresh:${schoolId}:${tutorId}:${sourceEntityId}`
}

export const kaviSuggestionRefreshRequestSchema = z
  .strictObject({
    scope: suggestionCardsScopeSchema.default('dashboard'),
    student_id: idSchema.optional(),
    course_id: idSchema.optional(),
    max_cards: z.number().int().min(1).max(3).default(3),
    mode: z.enum(['sync', 'async']).default('sync'),
  })
  .refine((val) => val.scope !== 'student' || Boolean(val.student_id), {
    message: 'student_id is required when scope is student.',
  })
export type KaviSuggestionRefreshRequest = z.infer<typeof kaviSuggestionRefreshRequestSchema>

// ── Pre-flight "Not Enough to Go On" Evaluators (DM-22, $0 cost) ─────────────

export type PreflightCheckResult =
  | { ok: true }
  | { ok: false; reason_code: string }

/** 04 CRS-06: requires at least 20 characters and 3 words of description. */
export function checkCoursePlanPromptEnough(prompt: string): PreflightCheckResult {
  const trimmed = prompt.trim()
  if (trimmed.length < KAVI_MIN_TEXT_CONTEXT_CHARS || countWords(trimmed) < 3) {
    return { ok: false, reason_code: 'prompt_too_short' }
  }
  return { ok: true }
}

/** 04 CRS-04: requires at least 1 untouched module on the plan. */
export function checkUntouchedModulesEnough(untouchedCount: number): PreflightCheckResult {
  if (untouchedCount < 1) {
    return { ok: false, reason_code: 'no_untouched_modules' }
  }
  return { ok: true }
}

/**
 * 04 DIAG-P & 11 QZ-01: a one-word topic with zero objectives cannot generate
 * grounded MCQs and is skipped with a per-topic notice.
 */
export function isTopicDetailedEnoughForQuestions(topic: {
  title: string
  objectives: readonly string[]
}): boolean {
  const nonEmptyObjectives = topic.objectives.filter((obj) => obj.trim().length > 0)
  if (countWords(topic.title) <= 1 && nonEmptyObjectives.length === 0) {
    return false
  }
  return true
}

/**
 * 05 LP-01: fails when the lesson topic is 1-2 words, no course plan topic is
 * linked, and there is no earlier completed lesson summary.
 */
export function checkLessonPlanContextEnough(input: {
  lessonTopic: string
  extraContext?: string | null
  hasLinkedPlanTopic: boolean
  hasPriorCompletedSummary: boolean
}): PreflightCheckResult {
  if (input.hasLinkedPlanTopic || input.hasPriorCompletedSummary) {
    return { ok: true }
  }
  const combinedWords = countWords([input.lessonTopic, input.extraContext ?? ''].join(' '))
  if (combinedWords <= 2) {
    return { ok: false, reason_code: 'lesson_topic_too_thin' }
  }
  return { ok: true }
}

/** 08 SM-01, SM-02: lesson notes must exist and be at least 20 characters. */
export function checkLessonNotesEnough(lessonNotes: string | null | undefined): PreflightCheckResult {
  const trimmed = (lessonNotes ?? '').trim()
  if (trimmed.length === 0) {
    return { ok: false, reason_code: 'empty_lesson_notes' }
  }
  if (trimmed.length < KAVI_MIN_TEXT_CONTEXT_CHARS) {
    return { ok: false, reason_code: 'lesson_notes_too_short' }
  }
  return { ok: true }
}

/** 06 STU-05: requires at least 2 completed lesson summaries for Ask Kavi. */
export function checkStudentHistoryEnough(completedSummaryCount: number): PreflightCheckResult {
  if (completedSummaryCount < 2) {
    return { ok: false, reason_code: 'fewer_than_two_summaries' }
  }
  return { ok: true }
}

/** 10 HW-05: requires either non-empty typed work or at least 1 submitted image. */
export function checkHomeworkSubmissionEnough(input: {
  typedAnswer?: string | null
  imageCount: number
}): PreflightCheckResult {
  const hasText = (input.typedAnswer ?? '').trim().length > 0
  if (!hasText && input.imageCount < 1) {
    return { ok: false, reason_code: 'empty_submission' }
  }
  return { ok: true }
}

/**
 * DM-25 confirm guard for CRS-04 ("Regenerate untouched modules"):
 * Every proposed module must carry an explicit `'replace' | 'keep'` choice from
 * the tutor, and no unknown module IDs may be submitted.
 */
export const moduleReplacementConfirmSchema = z.strictObject({
  draft_id: idSchema,
  decisions: z.array(
    z.strictObject({
      source_module_id: idSchema,
      decision: z.enum(['replace', 'keep']),
    }),
  ).min(1).max(16),
})
export type ModuleReplacementConfirm = z.infer<typeof moduleReplacementConfirmSchema>

export function validateExplicitModuleDecisions(
  draftModuleIds: readonly string[],
  confirm: ModuleReplacementConfirm,
): boolean {
  if (confirm.decisions.length !== draftModuleIds.length) return false
  const allowed = new Set(draftModuleIds)
  const seen = new Set<string>()
  for (const row of confirm.decisions) {
    if (!allowed.has(row.source_module_id) || seen.has(row.source_module_id)) {
      return false
    }
    seen.add(row.source_module_id)
  }
  return true
}
