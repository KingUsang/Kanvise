import type { z } from 'zod'
import {
  type AskKaviDraft,
  type CoursePlanDraft,
  type HomeworkFeedbackDraft,
  type HomeworkFeedbackProviderOutput,
  type HomeworkSuggestionDraft,
  type KaviAccountSettings,
  type KaviDraftMap,
  type KaviFeature,
  type KaviSseItemEvent,
  type LessonPlanDraft,
  type LessonSummaryDraft,
  type QuizQuestionsDraft,
  type RegenerateUntouchedModulesDraft,
  type SkippedTopic,
  type StartingCheckQuestionsDraft,
  type SuggestedTopicOrderDraft,
  type SuggestionCardsDraft,
  homeworkFeedbackProviderOutputSchema,
  kaviDraftSchemas,
  toProviderJsonSchema,
} from './contracts'

export interface AssembledPrompt {
  readonly systemPrompt: string
  readonly userPrompt: string
}

export interface StreamItemDescriptor {
  readonly item_kind: KaviSseItemEvent['item_kind']
  readonly item: unknown
}

export interface KaviTemplateDefinition<K extends KaviFeature = KaviFeature> {
  readonly id: string
  readonly version: number
  readonly feature: K
  readonly providerOutputSchema: z.ZodType
  readonly draftSchema: (typeof kaviDraftSchemas)[K]
  readonly maxOutputTokens: number
  readonly temperature: number
  buildPrompt(params: {
    context: Readonly<Record<string, unknown>>
    settings: KaviAccountSettings
    repairError?: string
  }): AssembledPrompt
  /**
   * Optional transformation from validated provider output to final draft,
   * or a `not_enough` rejection (e.g. unreadable homework photo in HW-05).
   */
  finalizeDraft?(
    providerParsed: unknown,
    context: Readonly<Record<string, unknown>>,
  ):
    | { ok: true; draft: KaviDraftMap[K] }
    | { ok: false; kind: 'not_enough'; reason_code: string }
    | { ok: false; kind: 'schema_error'; message: string }
  extractStreamItems(
    draft: KaviDraftMap[K],
    context: Readonly<Record<string, unknown>>,
  ): StreamItemDescriptor[]
}

const STYLE_INSTRUCTIONS: Readonly<Record<KaviAccountSettings['writing_style'], string>> = {
  detailed:
    'Writing style: Detailed — write full, clear sentences in every section and include concrete examples from the lesson or topic.',
  structured:
    'Writing style: Structured — use crisp, scannable bullet points or short structured lines suitable for reading quickly on a phone.',
  concise:
    'Writing style: Concise — keep each section to one or two direct sentences with zero filler.',
}

const LEVEL_INSTRUCTIONS: Readonly<Record<KaviAccountSettings['level_scheme'], string>> = {
  none: 'Level naming: Do not invent exam-board or year-group labels unless an explicit course level is supplied in context.',
  jss_ss: 'Level naming: Use Nigerian JSS1–JSS3 / SS1–SS3 level names where level references are relevant.',
  year_1_13: 'Level naming: Use Year 1 to Year 13 level names where level references are relevant.',
  grade_1_12: 'Level naming: Use Grade 1 to Grade 12 level names where level references are relevant.',
}

const AUDIENCE_INSTRUCTIONS: Readonly<Record<KaviAccountSettings['audience'], string>> = {
  children_teens:
    'Audience reading level: Children and teens — use clear, encouraging, age-appropriate language without jargon.',
  adults:
    'Audience reading level: Adult learners — use direct, respectful adult language.',
  both:
    'Audience reading level: Mixed ages — use clear, plain, accessible English suitable for teens and adults alike.',
}

export function buildSharedSystemPreamble(
  settings: KaviAccountSettings,
  featureRoleInstruction: string,
): string {
  return [
    'You are Kavi, the drafting assistant for tutors inside Kanvise (an online tutoring platform).',
    'Language rule: Always write in British English spelling (e.g. factorising, practise/practice, colour, organise, centre).',
    'Tone rule: Plain, accurate, tutor-helpful educational writing. No jokes, hype, emojis, or AI self-reference.',
    'Safety rule: You draft for a human tutor to review. Never invent facts not grounded in the provided context, never award numerical marks/scores, and never pre-decide student mastery outcomes.',
    STYLE_INSTRUCTIONS[settings.writing_style],
    LEVEL_INSTRUCTIONS[settings.level_scheme],
    AUDIENCE_INSTRUCTIONS[settings.audience],
    featureRoleInstruction,
    'Return strictly valid JSON matching the required schema and nothing else.',
  ].join('\n')
}

function buildUserPromptWithRepair(
  taskInstruction: string,
  context: Readonly<Record<string, unknown>>,
  repairError?: string,
): string {
  const sections = [
    taskInstruction,
    'Context JSON:',
    JSON.stringify(context, null, 2),
  ]
  if (repairError) {
    sections.push(
      `Previous output failed validation: ${repairError}. Fix every issue and return a complete valid JSON object matching the schema.`,
    )
  }
  return sections.join('\n\n')
}

function verifyAllowedIds(
  actualIds: readonly (string | null | undefined)[],
  allowedIds: unknown,
  label: string,
): string | null {
  if (!Array.isArray(allowedIds) || allowedIds.length === 0) return null
  const allowedSet = new Set(allowedIds.filter((v): v is string => typeof v === 'string'))
  for (const id of actualIds) {
    if (id && !allowedSet.has(id)) {
      return `${label} "${id}" is not part of the permitted account/course context.`
    }
  }
  return null
}

const coursePlanTemplate: KaviTemplateDefinition<'course_plan'> = {
  id: 'course_plan',
  version: 1,
  feature: 'course_plan',
  providerOutputSchema: kaviDraftSchemas.course_plan,
  draftSchema: kaviDraftSchemas.course_plan,
  maxOutputTokens: 4_096,
  temperature: 0.3,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Draft a coherent, pedagogically sequenced course plan of modules, topics, and measurable learning objectives, including a one-line why_this_order rationale per module.',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Draft a course plan grounded in the course subject, description, level, and tutor prompt below.',
      context,
      repairError,
    ),
  }),
  extractStreamItems: (draft: CoursePlanDraft) =>
    draft.modules.map((mod) => ({ item_kind: 'module', item: mod })),
}

const regenerateUntouchedModulesTemplate: KaviTemplateDefinition<'regenerate_untouched_modules'> = {
  id: 'regenerate_untouched_modules',
  version: 1,
  feature: 'regenerate_untouched_modules',
  providerOutputSchema: kaviDraftSchemas.regenerate_untouched_modules,
  draftSchema: kaviDraftSchemas.regenerate_untouched_modules,
  maxOutputTokens: 4_096,
  temperature: 0.3,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Redraft ONLY the untouched modules listed in untouched_modules while keeping coherent progression alongside the kept in-use modules.',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Produce replacement proposals for each untouched module without touching in-use modules.',
      context,
      repairError,
    ),
  }),
  finalizeDraft: (parsed, context) => {
    const draft = parsed as RegenerateUntouchedModulesDraft
    const err = verifyAllowedIds(
      draft.modules.map((m) => m.source_module_id),
      context.untouched_module_ids,
      'source_module_id',
    )
    if (err) return { ok: false, kind: 'schema_error', message: err }
    return { ok: true, draft }
  },
  extractStreamItems: (draft: RegenerateUntouchedModulesDraft) =>
    draft.modules.map((proposal) => ({ item_kind: 'module_proposal', item: proposal })),
}

const startingCheckQuestionsTemplate: KaviTemplateDefinition<'starting_check_questions'> = {
  id: 'starting_check_questions',
  version: 1,
  feature: 'starting_check_questions',
  providerOutputSchema: kaviDraftSchemas.starting_check_questions,
  draftSchema: kaviDraftSchemas.starting_check_questions,
  maxOutputTokens: 4_096,
  temperature: 0.25,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Write diagnostic multiple-choice questions (4 distinct options of comparable length, 1 unambiguously correct answer at correct_index 0..3, realistic misconception distractors, never "Not sure", "All of the above", "None of the above", or positional references like "Both A and B" because options may be shuffled and the UI appends "Not sure" automatically).',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Write starting-check diagnostic questions for the eligible topics in context.',
      context,
      repairError,
    ),
  }),
  finalizeDraft: (parsed, context) => {
    const draft = parsed as StartingCheckQuestionsDraft
    const err = verifyAllowedIds(
      draft.questions.map((q) => q.topic_id),
      context.allowed_topic_ids,
      'topic_id',
    )
    if (err) return { ok: false, kind: 'schema_error', message: err }
    const preSkipped = Array.isArray(context.pre_skipped_topics)
      ? (context.pre_skipped_topics as SkippedTopic[])
      : draft.skipped_topics
    return {
      ok: true,
      draft: {
        questions: draft.questions,
        skipped_topics: preSkipped,
      },
    }
  },
  extractStreamItems: (draft: StartingCheckQuestionsDraft) => [
    ...draft.skipped_topics.map((skipped) => ({
      item_kind: 'skipped_topic' as const,
      item: skipped,
    })),
    ...draft.questions.map((q) => ({
      item_kind: 'question' as const,
      item: q,
    })),
  ],
}

const suggestedTopicOrderTemplate: KaviTemplateDefinition<'suggested_topic_order'> = {
  id: 'suggested_topic_order',
  version: 1,
  feature: 'suggested_topic_order',
  providerOutputSchema: kaviDraftSchemas.suggested_topic_order,
  draftSchema: kaviDraftSchemas.suggested_topic_order,
  maxOutputTokens: 1_500,
  temperature: 0.2,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Recommend the pedagogical order for the student’s next topics based on starting-check results and prerequisite flow. Never output topic statuses.',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Suggest the next topic teaching order from the starting check results below.',
      context,
      repairError,
    ),
  }),
  finalizeDraft: (parsed, context) => {
    const draft = parsed as SuggestedTopicOrderDraft
    const err = verifyAllowedIds(draft.ordered_topic_ids, context.allowed_topic_ids, 'topic_id')
    if (err) return { ok: false, kind: 'schema_error', message: err }
    return { ok: true, draft }
  },
  extractStreamItems: (draft: SuggestedTopicOrderDraft) => [
    { item_kind: 'topic_order', item: draft },
  ],
}

const lessonPlanTemplate: KaviTemplateDefinition<'lesson_plan'> = {
  id: 'lesson_plan',
  version: 1,
  feature: 'lesson_plan',
  providerOutputSchema: kaviDraftSchemas.lesson_plan,
  draftSchema: kaviDraftSchemas.lesson_plan,
  maxOutputTokens: 2_500,
  temperature: 0.3,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Draft a practical tutor-only lesson plan with concrete action-verb objectives, timed_structure whose step minutes sum within ±5 minutes of duration_minutes in context, active practice tasks, and checks for understanding.',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Draft a lesson plan for the upcoming lesson below.',
      context,
      repairError,
    ),
  }),
  extractStreamItems: (draft: LessonPlanDraft) => [
    { item_kind: 'lesson_plan_section', item: { section: 'objectives', items: draft.objectives } },
    {
      item_kind: 'lesson_plan_section',
      item: { section: 'timed_structure', items: draft.timed_structure },
    },
    { item_kind: 'lesson_plan_section', item: { section: 'activities', items: draft.activities } },
    {
      item_kind: 'lesson_plan_section',
      item: { section: 'check_for_understanding', items: draft.check_for_understanding },
    },
  ],
}

function buildLessonSummaryTemplate<K extends 'summary_from_recording' | 'summary_from_notes'>(
  feature: K,
  sourceDescription: string,
): KaviTemplateDefinition<K> {
  return {
    id: feature,
    version: 1,
    feature,
    providerOutputSchema: kaviDraftSchemas[feature],
    draftSchema: kaviDraftSchemas[feature],
    maxOutputTokens: 1_200,
    temperature: 0.25,
    buildPrompt: ({ context, settings, repairError }) => ({
      systemPrompt: buildSharedSystemPreamble(
        settings,
        `Task: Draft a compact, mobile-scannable student lesson summary from ${sourceDescription}. Even for 60–90 minute lessons and even in Detailed style, keep it concise — never write an essay: limit what_went_well to 2–3 short sentences or bullet lines (max ~85 words) citing concrete examples from the lesson, and limit what_to_work_on to 1–3 short sentences or bullet lines (max ~75 words) naming the top 1–2 specific points to practise next. Suggest unticked covered_topic_picks with brief 1-line evidence, and at most one practical homework_suggestion. Never set Got it or Needs more work.`,
      ),
      userPrompt: buildUserPromptWithRepair(
        `Draft the lesson summary strictly from the ${sourceDescription} and lesson facts below.`,
        context,
        repairError,
      ),
    }),
    finalizeDraft: (parsed, context) => {
      const draft = parsed as LessonSummaryDraft
      const err = verifyAllowedIds(
        draft.covered_topic_picks.map((p) => p.topic_id),
        context.allowed_topic_ids,
        'covered_topic_picks.topic_id',
      )
      if (err) return { ok: false, kind: 'schema_error', message: err }
      return { ok: true, draft: draft as KaviDraftMap[K] }
    },
    extractStreamItems: (draft) => {
      const summary = draft as LessonSummaryDraft
      const items: StreamItemDescriptor[] = [
        {
          item_kind: 'summary_section',
          item: { section: 'covered_topic_picks', picks: summary.covered_topic_picks },
        },
        {
          item_kind: 'summary_section',
          item: { section: 'what_went_well', text: summary.what_went_well },
        },
        {
          item_kind: 'summary_section',
          item: { section: 'what_to_work_on', text: summary.what_to_work_on },
        },
      ]
      if (summary.homework_suggestion) {
        items.push({
          item_kind: 'homework_suggestion',
          item: summary.homework_suggestion,
        })
      }
      return items
    },
  }
}

const summaryFromRecordingTemplate = buildLessonSummaryTemplate(
  'summary_from_recording',
  'the diarized lesson transcript',
)
const summaryFromNotesTemplate = buildLessonSummaryTemplate(
  'summary_from_notes',
  "the tutor's lesson notes",
)

const homeworkSuggestionTemplate: KaviTemplateDefinition<'homework_suggestion'> = {
  id: 'homework_suggestion',
  version: 1,
  feature: 'homework_suggestion',
  providerOutputSchema: kaviDraftSchemas.homework_suggestion,
  draftSchema: kaviDraftSchemas.homework_suggestion,
  maxOutputTokens: 1_200,
  temperature: 0.3,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Suggest one focused homework title and clear student-facing instructions reinforcing what needs practice. Use, in this order: tutor_brief if given (what the tutor asked for), the latest lesson summary (what_to_work_on first), and focus_topics (Needs work before Next). Only link topic_ids from allowed_topic_ids.',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Draft a homework suggestion from the lesson or course context below.',
      context,
      repairError,
    ),
  }),
  extractStreamItems: (draft: HomeworkSuggestionDraft) => [
    { item_kind: 'homework_suggestion', item: draft },
  ],
}

const homeworkFeedbackTemplate: KaviTemplateDefinition<'homework_feedback'> = {
  id: 'homework_feedback',
  version: 1,
  feature: 'homework_feedback',
  providerOutputSchema: homeworkFeedbackProviderOutputSchema,
  draftSchema: kaviDraftSchemas.homework_feedback,
  maxOutputTokens: 1_500,
  temperature: 0.25,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Read the student’s handed-in work (typed text and/or attached images) against the homework instructions. If the work is illegible/blank, set readable=false and feedback="". Otherwise set readable=true and write constructive feedback highlighting what went well and the exact step to fix without awarding any numerical score or mark.',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Review this student submission and draft constructive tutor feedback.',
      context,
      repairError,
    ),
  }),
  finalizeDraft: (parsed) => {
    const out = parsed as HomeworkFeedbackProviderOutput
    if (!out.readable) {
      return { ok: false, kind: 'not_enough', reason_code: 'unreadable_work' }
    }
    const checked = kaviDraftSchemas.homework_feedback.safeParse({ feedback: out.feedback })
    if (!checked.success) {
      return {
        ok: false,
        kind: 'schema_error',
        message: checked.error.issues[0]?.message ?? 'Feedback text is too short.',
      }
    }
    return { ok: true, draft: checked.data }
  },
  extractStreamItems: (draft: HomeworkFeedbackDraft) => [
    { item_kind: 'homework_feedback', item: draft },
  ],
}

const quizQuestionsTemplate: KaviTemplateDefinition<'quiz_questions'> = {
  id: 'quiz_questions',
  version: 1,
  feature: 'quiz_questions',
  providerOutputSchema: kaviDraftSchemas.quiz_questions,
  draftSchema: kaviDraftSchemas.quiz_questions,
  maxOutputTokens: 4_096,
  temperature: 0.3,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Write multiple-choice quiz questions (4 distinct options of comparable length, 1 unambiguously correct answer at correct_index 0..3, diagnostic distractors targeting real misconceptions, never "All of the above", "None of the above", "Not sure", or letter references like "Both A and B" because options are shuffled per student, plus a concise teaching explanation showing why the correct answer works). Match the requested difficulty (easier, mixed, or harder).',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Generate the requested multiple-choice quiz questions for the topics below.',
      context,
      repairError,
    ),
  }),
  finalizeDraft: (parsed, context) => {
    const draft = parsed as QuizQuestionsDraft
    const err = verifyAllowedIds(
      draft.questions.map((q) => q.topic_id),
      context.allowed_topic_ids,
      'topic_id',
    )
    if (err) return { ok: false, kind: 'schema_error', message: err }
    const preSkipped = Array.isArray(context.pre_skipped_topics)
      ? (context.pre_skipped_topics as SkippedTopic[])
      : draft.skipped_topics
    return {
      ok: true,
      draft: {
        suggested_title: draft.suggested_title,
        questions: draft.questions,
        skipped_topics: preSkipped,
      },
    }
  },
  extractStreamItems: (draft: QuizQuestionsDraft) => [
    ...draft.skipped_topics.map((skipped) => ({
      item_kind: 'skipped_topic' as const,
      item: skipped,
    })),
    ...draft.questions.map((q) => ({
      item_kind: 'question' as const,
      item: q,
    })),
  ],
}

const askKaviTemplate: KaviTemplateDefinition<'ask_kavi'> = {
  id: 'ask_kavi',
  version: 1,
  feature: 'ask_kavi',
  providerOutputSchema: kaviDraftSchemas.ask_kavi,
  draftSchema: kaviDraftSchemas.ask_kavi,
  maxOutputTokens: 2_000,
  temperature: 0.2,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Answer the tutor’s question about this student concisely and accurately using ONLY the completed summaries, assessments, topic statuses, and attendance in context. Every claim must cite real source_id records from allowed_citation_source_ids in based_on. Include up to 3 actionable suggestion cards only when warranted by evidence, using ONLY exact course_id, lesson_id, student_id, and topic_id UUIDs present in context (otherwise return suggestions: []).',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Answer the tutor’s question about this student with grounded citations.',
      context,
      repairError,
    ),
  }),
  finalizeDraft: (parsed, context) => {
    const draft = parsed as AskKaviDraft
    const err = verifyAllowedIds(
      [
        ...draft.based_on.map((c) => c.source_id),
        ...draft.suggestions.flatMap((s) => s.based_on.map((c) => c.source_id)),
      ],
      context.allowed_citation_source_ids,
      'based_on.source_id',
    )
    if (err) return { ok: false, kind: 'schema_error', message: err }
    return { ok: true, draft }
  },
  extractStreamItems: (draft: AskKaviDraft) => [
    { item_kind: 'answer', item: { answer: draft.answer, based_on: draft.based_on } },
    ...draft.suggestions.map((card) => ({
      item_kind: 'suggestion_card' as const,
      item: card,
    })),
  ],
}

const suggestionCardsTemplate: KaviTemplateDefinition<'suggestion_cards'> = {
  id: 'suggestion_cards',
  version: 1,
  feature: 'suggestion_cards',
  providerOutputSchema: kaviDraftSchemas.suggestion_cards,
  draftSchema: kaviDraftSchemas.suggestion_cards,
  maxOutputTokens: 2_000,
  temperature: 0.2,
  buildPrompt: ({ context, settings, repairError }) => ({
    systemPrompt: buildSharedSystemPreamble(
      settings,
      'Task: Propose at most 3 high-signal tutor suggestion cards grounded in patterns across lesson summaries, check results, and marked homework that fixed dashboard rules do not already repeat. Every card must cite real source_id records from allowed_citation_source_ids in based_on, and action fields must use ONLY exact course_id, lesson_id, student_id, and topic_id UUIDs present in context. Return an empty cards array if nothing genuinely warrants a suggestion.',
    ),
    userPrompt: buildUserPromptWithRepair(
      'Generate grounded suggestion cards from the teaching records below.',
      context,
      repairError,
    ),
  }),
  finalizeDraft: (parsed, context) => {
    const draft = parsed as SuggestionCardsDraft
    const err = verifyAllowedIds(
      draft.cards.flatMap((s) => s.based_on.map((c) => c.source_id)),
      context.allowed_citation_source_ids,
      'based_on.source_id',
    )
    if (err) return { ok: false, kind: 'schema_error', message: err }
    return { ok: true, draft }
  },
  extractStreamItems: (draft: SuggestionCardsDraft) =>
    draft.cards.map((card) => ({ item_kind: 'suggestion_card', item: card })),
}

export const KAVI_TEMPLATES: {
  readonly [K in KaviFeature]: KaviTemplateDefinition<K>
} = {
  course_plan: coursePlanTemplate,
  regenerate_untouched_modules: regenerateUntouchedModulesTemplate,
  starting_check_questions: startingCheckQuestionsTemplate,
  suggested_topic_order: suggestedTopicOrderTemplate,
  lesson_plan: lessonPlanTemplate,
  summary_from_recording: summaryFromRecordingTemplate,
  summary_from_notes: summaryFromNotesTemplate,
  homework_suggestion: homeworkSuggestionTemplate,
  homework_feedback: homeworkFeedbackTemplate,
  quiz_questions: quizQuestionsTemplate,
  ask_kavi: askKaviTemplate,
  suggestion_cards: suggestionCardsTemplate,
}

export function getTemplateForFeature<K extends KaviFeature>(
  feature: K,
): KaviTemplateDefinition<K> {
  return KAVI_TEMPLATES[feature]
}

export function getProviderJsonSchemaForTemplate(template: KaviTemplateDefinition<any>): Record<string, unknown> {
  return toProviderJsonSchema(template.providerOutputSchema)
}
