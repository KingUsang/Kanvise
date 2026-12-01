export type KaviFeature =
  | 'course_plan'
  | 'regenerate_untouched_modules'
  | 'starting_check_questions'
  | 'suggested_topic_order'
  | 'lesson_plan'
  | 'summary_from_recording'
  | 'summary_from_notes'
  | 'homework_suggestion'
  | 'homework_feedback'
  | 'quiz_questions'
  | 'ask_kavi'
  | 'suggestion_cards'

export type KaviStreamFeature = Exclude<KaviFeature, 'summary_from_recording'>

export type KaviRelatedEntityType =
  | 'course'
  | 'lesson'
  | 'homework'
  | 'submission'
  | 'quiz'
  | 'starting_check'
  | 'student'
  | 'account'

export type KaviWritingStyle = 'detailed' | 'structured' | 'concise'
export type KaviLevelScheme = 'none' | 'jss_ss' | 'year_1_13' | 'grade_1_12'
export type KaviAudience = 'children_teens' | 'adults' | 'both'

export type KaviDraftStatus =
  | 'ready'
  | 'used'
  | 'partly_used'
  | 'discarded'
  | 'failed'
  | 'expired'

export type KaviDraftActionStatus = 'used' | 'partly_used' | 'discarded'

export type KaviFeedbackRating = 'up' | 'down' | 'not_now'

export type KaviFeedbackReasonChip =
  | 'wrong_facts'
  | 'not_what_we_did'
  | 'wrong_level'
  | 'too_long'
  | 'already_planned'
  | 'not_accurate'
  | 'not_relevant'
  | 'other'

export type KaviRecordingSummaryState =
  | 'preparing'
  | 'ready'
  | 'no_consent'
  | 'too_short'
  | 'kavi_off'
  | 'failed'
  | 'none'

export type KaviErrorKind =
  | 'not_enough'
  | 'couldnt_generate'
  | 'not_available'
  | 'conflict'
  | 'rate_limited'

export type KaviFakeScenario =
  | 'happy'
  | 'retry_once'
  | 'couldnt_generate'
  | 'unreadable_work'
  | 'slow'
  | 'rate_limited'

export interface KaviAccountSettings {
  writing_style: KaviWritingStyle
  language: 'en-GB'
  level_scheme: KaviLevelScheme
  audience: KaviAudience
  draft_lesson_summaries: boolean
  dashboard_suggestions: boolean
  read_handed_in_work: boolean
}

export type KaviSettingsPatch = Partial<
  Pick<
    KaviAccountSettings,
    | 'writing_style'
    | 'level_scheme'
    | 'draft_lesson_summaries'
    | 'dashboard_suggestions'
    | 'read_handed_in_work'
  >
>

export interface KaviAvailabilityResponse {
  configured: boolean
  transcription_configured: boolean
  can_manage_settings: boolean
  features: Record<KaviFeature, boolean>
  settings: KaviAccountSettings
}

export interface KaviPublicDraft<TDraft = unknown> {
  id: string
  request_id: string
  feature: KaviFeature
  related_type: KaviRelatedEntityType
  related_id: string
  recording_version: number | null
  transcript_id: string | null
  output: TDraft
  draft: TDraft
  status: KaviDraftStatus
  expires_at: string
  created_at: string
}

export interface KaviLatestDraftResponse<TDraft = unknown> {
  recording_state?: KaviRecordingSummaryState
  in_progress: boolean
  active_request_id: string | null
  draft: KaviPublicDraft<TDraft> | null
}

// ── Feature Draft Shapes ─────────────────────────────────────────────────────

export interface CoursePlanModuleDraft {
  title: string
  description: string
  why_this_order: string
  topics: Array<{ title: string; objectives: string[] }>
}

export interface CoursePlanDraft {
  modules: CoursePlanModuleDraft[]
}

export interface RegeneratedModuleProposal {
  source_module_id: string
  original_title: string
  replacement: CoursePlanModuleDraft
}

export interface RegenerateUntouchedModulesDraft {
  kept_module_count: number
  modules: RegeneratedModuleProposal[]
}

export interface SkippedTopic {
  topic_id: string
  topic_title: string
  reason_code: 'topic_lacks_detail'
}

export interface StartingCheckQuestionDraft {
  topic_id: string
  question_index: 1 | 2
  stem: string
  options: [string, string, string, string]
  correct_index: 0 | 1 | 2 | 3
}

export interface StartingCheckQuestionsDraft {
  questions: StartingCheckQuestionDraft[]
  skipped_topics: SkippedTopic[]
}

export interface SuggestedTopicOrderDraft {
  ordered_topic_ids: string[]
  summary_line: string
  rationale: string
}

export interface LessonPlanDraft {
  objectives: string[]
  timed_structure: Array<{ title: string; minutes: number; details: string }>
  activities: string[]
  check_for_understanding: string[]
}

export interface HomeworkSuggestionDraft {
  title: string
  instructions: string
  topic_ids: string[]
}

export interface LessonSummaryDraft {
  covered_topic_picks: Array<{
    topic_id: string | null
    label: string
    evidence: string
  }>
  what_went_well: string
  what_to_work_on: string
  student_work_on_overrides: Array<{
    student_id: string
    what_to_work_on: string
  }>
  homework_suggestion: HomeworkSuggestionDraft | null
}

export interface HomeworkFeedbackDraft {
  feedback: string
}

export interface QuizQuestionDraft {
  topic_id: string
  stem: string
  options: [string, string, string, string]
  correct_index: 0 | 1 | 2 | 3
  explanation: string
}

export interface QuizQuestionsDraft {
  suggested_title: string
  questions: QuizQuestionDraft[]
  skipped_topics: SkippedTopic[]
}

export interface KaviCitation {
  source_type:
    | 'lesson_summary'
    | 'homework'
    | 'quiz'
    | 'starting_check'
    | 'attendance'
    | 'topic_status'
  source_id: string
  label: string
  occurred_at?: string | null
}

export type KaviSuggestionAction =
  | { kind: 'set_lesson_topic'; lesson_id: string; topic_id: string; topic_title: string }
  | { kind: 'schedule_lesson'; course_id: string; topic_id: string | null }
  | {
      kind: 'set_homework'
      course_id: string
      student_id: string | null
      title: string
      instructions: string
      topic_ids: string[]
    }
  | { kind: 'make_topic_next'; course_id: string; student_id: string | null; topic_id: string }

export interface KaviSuggestionCardDraft {
  card_key: string
  headline: string
  evidence_label: string
  based_on: KaviCitation[]
  action: KaviSuggestionAction
}

export interface AskKaviDraft {
  answer: string
  based_on: KaviCitation[]
  suggestions: KaviSuggestionCardDraft[]
}

export interface SuggestionCardsDraft {
  cards: KaviSuggestionCardDraft[]
}

// ── SSE Wire Events ──────────────────────────────────────────────────────────

export interface KaviSseStatusEvent {
  request_id: string
  feature: KaviStreamFeature
  state: 'preparing' | 'retrying'
  clear_items: boolean
  expected_items?: number
  completed_items?: number
}

export interface KaviSseItemEvent<TItem = unknown> {
  request_id: string
  feature: KaviStreamFeature
  index: number
  item_kind: string
  item: TItem
}

export interface KaviSseDoneEvent<TDraft = unknown> {
  request_id: string
  draft_id: string
  feature: KaviStreamFeature
  model: string
  draft: TDraft
}

export interface KaviSseErrorEvent {
  request_id: string
  code: string
  kind: KaviErrorKind
  error: string
  reason_code?: string
  retryable: boolean
}

export interface KaviFeedbackCreateInput {
  draft_id?: string
  rule_card_key?: string
  feature: KaviFeature
  rating: KaviFeedbackRating
  reason_chip?: KaviFeedbackReasonChip | null
  text?: string | null
}
