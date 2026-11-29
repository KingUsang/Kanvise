import type {
  AskKaviDraft,
  CoursePlanDraft,
  HomeworkFeedbackDraft,
  HomeworkSuggestionDraft,
  KaviAccountSettings,
  KaviDraftMap,
  KaviFeature,
  LessonPlanDraft,
  LessonSummaryDraft,
  QuizQuestionsDraft,
  RegenerateUntouchedModulesDraft,
  StartingCheckQuestionsDraft,
  SuggestedTopicOrderDraft,
  SuggestionCardsDraft,
} from '../contracts'

export type RubricSeverity = 'blocker' | 'warning'

export interface RubricFinding {
  readonly checkId: string
  readonly passed: boolean
  readonly severity: RubricSeverity
  readonly message: string
}

export interface RubricEvaluation {
  readonly passedAllBlockers: boolean
  readonly scoreOutOf100: number
  readonly findings: readonly RubricFinding[]
}

const US_SPELLING_PATTERNS: ReadonlyArray<{ pattern: RegExp; us: string; gb: string }> = [
  { pattern: /\bcolors?\b/i, us: 'color', gb: 'colour' },
  { pattern: /\borganiz(?:e|ed|es|ing|ation)\b/i, us: 'organize', gb: 'organise' },
  { pattern: /\banalyz(?:e|ed|es|ing)\b/i, us: 'analyze', gb: 'analyse' },
  { pattern: /\bmemoriz(?:e|ed|es|ing)\b/i, us: 'memorize', gb: 'memorise' },
  { pattern: /\bsummariz(?:e|ed|es|ing)\b/i, us: 'summarize', gb: 'summarise' },
  { pattern: /\brecogniz(?:e|ed|es|ing)\b/i, us: 'recognize', gb: 'recognise' },
  { pattern: /\bfactoring\b/i, us: 'factoring', gb: 'factorising' },
  { pattern: /\bcenters?\b/i, us: 'center', gb: 'centre' },
  { pattern: /\blabeled\b/i, us: 'labeled', gb: 'labelled' },
  { pattern: /\bmodeling\b/i, us: 'modeling', gb: 'modelling' },
  { pattern: /\bcanceled\b/i, us: 'canceled', gb: 'cancelled' },
  { pattern: /\bmath\b/i, us: 'math', gb: 'maths' },
]

const CHATBOT_FILLER_PATTERNS: ReadonlyArray<{ pattern: RegExp; label: string }> = [
  { pattern: /\bas an ai\b/i, label: 'AI self-reference ("As an AI")' },
  { pattern: /\blanguage model\b/i, label: 'AI self-reference ("language model")' },
  { pattern: /^\s*(?:certainly|absolutely|sure thing|great question)[!,.\s]/i, label: 'Chatbot filler opener' },
  { pattern: /\bdelve(?:s|d)?\b/i, label: 'AI cliché ("delve")' },
  { pattern: /\bsupercharge\b/i, label: 'Marketing hype ("supercharge")' },
  // Basic emoji range (emoticons & symbols) — 00 §9: plain adult/tutor language, no filler
  { pattern: /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}]/u, label: 'Emoji in Kavi prose' },
]

// Options that break option-shuffling (11 QZ-03) or duplicate Starting Check's 5th "Not sure" button (04 DIAG-S)
const SHUFFLE_UNSAFE_OPTION_PATTERNS: ReadonlyArray<{ pattern: RegExp; reason: string }> = [
  { pattern: /^\s*(?:all|none)\s+of\s+the\s+above\s*\.?\s*$/i, reason: '"All/None of the above" breaks shuffled options (11 QZ-03)' },
  { pattern: /\bboth\s+[a-d]\s+and\s+[a-d]\b/i, reason: 'Positional letter reference ("Both A and B") breaks shuffled options' },
  { pattern: /^\s*(?:not\s+sure|i\s+don'?t\s+know|unsure)\s*\.?\s*$/i, reason: '"Not sure" option duplicates Kanvise’s automatic 5th button (04 DIAG-S)' },
]

// Numerical score / grade leakage inside homework feedback prose (10 HW-05: the mark is always the tutor's)
const SCORE_LEAK_PATTERNS: readonly RegExp[] = [
  /\b\d{1,3}\s*\/\s*(?:10|20|25|50|100)\b/,
  /\b(?:score|mark|grade)\s*:\s*[A-F0-9]/i,
  /\b\d{1,3}\s+out\s+of\s+(?:10|20|25|50|100)\b/i,
  /\byou\s+(?:scored|earned|got)\s+\d{1,3}\s*%/i,
]

const FOREIGN_EXAM_BOARD_PATTERN = /\b(?:GCSE|IGCSE|A-Level|AP\s+Calculus|SAT\s+Math|Common\s+Core)\b/i

const VAGUE_OBJECTIVE_STARTERS = /^\s*(?:understand|know\s+about|learn\s+about|be\s+familiar\s+with|appreciate)\b/i

function collectStrings(node: unknown, skipKeys: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = []
  const walk = (val: unknown) => {
    if (typeof val === 'string') {
      out.push(val)
      return
    }
    if (!val || typeof val !== 'object') return
    if (Array.isArray(val)) {
      val.forEach(walk)
      return
    }
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (skipKeys.has(k)) continue
      walk(v)
    }
  }
  walk(node)
  return out
}

function countSentences(text: string): number {
  const cleaned = text.trim()
  if (!cleaned) return 0
  const matches = cleaned.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)
  return matches ? matches.length : 1
}

export function checkBritishSpellingAndTone(draft: unknown): RubricFinding[] {
  const findings: RubricFinding[] = []
  const allText = collectStrings(
    draft,
    new Set(['topic_id', 'source_id', 'source_module_id', 'lesson_id', 'course_id', 'student_id', 'card_key', 'occurred_at']),
  ).join('\n')

  const usHits: string[] = []
  for (const rule of US_SPELLING_PATTERNS) {
    if (rule.pattern.test(allText)) {
      usHits.push(`"${rule.us}" (expected British "${rule.gb}")`)
    }
  }
  findings.push({
    checkId: 'british_english_spelling',
    passed: usHits.length === 0,
    severity: 'blocker',
    message:
      usHits.length === 0
        ? 'Uses British English spelling consistently (12 CFG-K).'
        : `US English spelling detected: ${usHits.join(', ')}.`,
  })

  const fillerHits: string[] = []
  for (const rule of CHATBOT_FILLER_PATTERNS) {
    if (rule.pattern.test(allText)) {
      fillerHits.push(rule.label)
    }
  }
  findings.push({
    checkId: 'plain_tutor_tone_no_filler',
    passed: fillerHits.length === 0,
    severity: 'blocker',
    message:
      fillerHits.length === 0
        ? 'Uses plain, direct educational prose with no AI filler or emojis (00 §9).'
        : `Disallowed filler/tone detected: ${fillerHits.join(', ')}.`,
  })

  return findings
}

export function checkLevelNamingAlignment(params: {
  draft: unknown
  settings: KaviAccountSettings
  explicitCourseLevel?: string | null
}): RubricFinding {
  const allText = collectStrings(params.draft).join('\n')
  if (params.settings.level_scheme === 'none' && !params.explicitCourseLevel) {
    const match = allText.match(FOREIGN_EXAM_BOARD_PATTERN)
    if (match) {
      return {
        checkId: 'level_scheme_alignment',
        passed: false,
        severity: 'blocker',
        message: `Invented exam-board/curriculum label "${match[0]}" when level_scheme is "none" and no course level was supplied (00 §13, 12 CFG-K).`,
      }
    }
  }
  return {
    checkId: 'level_scheme_alignment',
    passed: true,
    severity: 'blocker',
    message: 'Respects the account level naming scheme without inventing external exam boards.',
  }
}

export function checkWritingStyleAdherence(params: {
  feature: KaviFeature
  draft: unknown
  style: KaviAccountSettings['writing_style']
}): RubricFinding {
  // Style primarily shapes prose sections on summaries, homework instructions/feedback, and course descriptions (12 CFG-K)
  if (
    params.feature !== 'summary_from_notes' &&
    params.feature !== 'summary_from_recording' &&
    params.feature !== 'homework_feedback'
  ) {
    return {
      checkId: 'writing_style_adherence',
      passed: true,
      severity: 'warning',
      message: `Writing style "${params.style}" passed structural checks.`,
    }
  }

  const proseBlocks =
    params.feature === 'homework_feedback'
      ? [(params.draft as HomeworkFeedbackDraft).feedback]
      : [
          (params.draft as LessonSummaryDraft).what_went_well,
          (params.draft as LessonSummaryDraft).what_to_work_on,
        ]

  if (params.style === 'concise') {
    const tooLong = proseBlocks.some((block) => countSentences(block) > 3 || block.length > 420)
    return {
      checkId: 'writing_style_adherence',
      passed: !tooLong,
      severity: 'warning',
      message: !tooLong
        ? 'Concise style keeps sections to 1–3 crisp sentences (12 CFG-K).'
        : 'Concise style exceeded 3 sentences or 420 characters in a single section.',
    }
  }

  if (params.style === 'detailed') {
    const tooThin = proseBlocks.some((block) => block.trim().length < 45)
    return {
      checkId: 'writing_style_adherence',
      passed: !tooThin,
      severity: 'warning',
      message: !tooThin
        ? 'Detailed style provides full explanatory sentences with concrete context.'
        : 'Detailed style produced overly brief text (< 45 chars).',
    }
  }

  return {
    checkId: 'writing_style_adherence',
    passed: true,
    severity: 'warning',
    message: 'Structured style maintains scannable phone-friendly length.',
  }
}

function evaluateMcqListPedagogy(
  questions: ReadonlyArray<{
    stem: string
    options: readonly string[]
    correct_index: number
    explanation?: string
  }>,
  requireExplanation: boolean,
): RubricFinding[] {
  const shuffleIssues: string[] = []
  const lengthBiasIssues: string[] = []
  const explanationIssues: string[] = []

  questions.forEach((q, idx) => {
    const label = `Q${idx + 1}`
    for (const opt of q.options) {
      for (const rule of SHUFFLE_UNSAFE_OPTION_PATTERNS) {
        if (rule.pattern.test(opt)) {
          shuffleIssues.push(`${label} option "${opt}": ${rule.reason}`)
        }
      }
    }

    const correctLen = q.options[q.correct_index]?.trim().length ?? 0
    const distractorLens = q.options
      .filter((_, i) => i !== q.correct_index)
      .map((o) => o.trim().length)
      .sort((a, b) => a - b)
    const medianDistractorLen = distractorLens[1] ?? 1
    if (correctLen > 28 && correctLen > medianDistractorLen * 2.8) {
      lengthBiasIssues.push(
        `${label} correct option (${correctLen} chars) is >2.8x longer than median distractor (${medianDistractorLen} chars), creating a test-wiseness giveaway.`,
      )
    }

    if (requireExplanation) {
      const exp = (q.explanation ?? '').trim()
      if (exp.length < 15 || /^\s*the\s+correct\s+answer\s+is\s+[a-d1-4]\.?$/i.test(exp)) {
        explanationIssues.push(`${label} explanation restates the letter instead of teaching why.`)
      }
    }
  })

  const findings: RubricFinding[] = [
    {
      checkId: 'mcq_shuffle_and_button_safety',
      passed: shuffleIssues.length === 0,
      severity: 'blocker',
      message:
        shuffleIssues.length === 0
          ? 'All MCQ options are shuffle-safe and exclude duplicate "Not sure" / "All of the above" traps.'
          : shuffleIssues.join('; '),
    },
    {
      checkId: 'mcq_distractor_length_balance',
      passed: lengthBiasIssues.length === 0,
      severity: 'warning',
      message:
        lengthBiasIssues.length === 0
          ? 'Correct option length is balanced against distractors (no length-bias giveaway).'
          : lengthBiasIssues.join('; '),
    },
  ]

  if (requireExplanation) {
    findings.push({
      checkId: 'mcq_pedagogical_explanations',
      passed: explanationIssues.length === 0,
      severity: 'blocker',
      message:
        explanationIssues.length === 0
          ? 'Every quiz question includes a substantive teaching explanation.'
          : explanationIssues.join('; '),
    })
  }

  return findings
}

function checkObjectivesMeasurable(
  modules: CoursePlanDraft['modules'],
): RubricFinding[] {
  let totalObjectives = 0
  let vagueObjectives = 0
  const whySet = new Set<string>()

  for (const mod of modules) {
    whySet.add(mod.why_this_order.trim().toLowerCase())
    for (const topic of mod.topics) {
      for (const obj of topic.objectives) {
        totalObjectives += 1
        if (VAGUE_OBJECTIVE_STARTERS.test(obj)) {
          vagueObjectives += 1
        }
      }
    }
  }

  const distinctOrderingReasons = modules.length <= 1 || whySet.size > 1
  const vagueShare = totalObjectives > 0 ? vagueObjectives / totalObjectives : 0

  return [
    {
      checkId: 'course_plan_measurable_objectives',
      passed: vagueShare <= 0.25,
      severity: 'warning',
      message:
        vagueShare <= 0.25
          ? 'Learning objectives use concrete, observable action verbs.'
          : `${vagueObjectives}/${totalObjectives} objectives start with vague non-observable verbs ("Understand...", "Learn about...").`,
    },
    {
      checkId: 'course_plan_distinct_sequencing_rationale',
      passed: distinctOrderingReasons,
      severity: 'blocker',
      message: distinctOrderingReasons
        ? 'Each module carries a distinct pedagogical why_this_order rationale.'
        : 'Modules repeat identical why_this_order text instead of explaining prerequisite flow.',
    },
  ]
}

export function checkLessonPlanDurationRealism(
  draft: LessonPlanDraft,
  targetDurationMinutes?: number,
): RubricFinding[] {
  const totalMinutes = draft.timed_structure.reduce((sum, step) => sum + step.minutes, 0)
  const findings: RubricFinding[] = []

  if (targetDurationMinutes !== undefined) {
    const delta = Math.abs(totalMinutes - targetDurationMinutes)
    findings.push({
      checkId: 'lesson_plan_time_budget_fit',
      passed: delta <= 5,
      severity: 'blocker',
      message:
        delta <= 5
          ? `Timed lesson steps sum to ${totalMinutes} min (target ${targetDurationMinutes} min, within ±5 min).`
          : `Timed lesson steps sum to ${totalMinutes} min, missing target ${targetDurationMinutes} min by ${delta} min.`,
    })
  } else {
    findings.push({
      checkId: 'lesson_plan_time_budget_fit',
      passed: totalMinutes >= 20 && totalMinutes <= 100,
      severity: 'blocker',
      message:
        totalMinutes >= 20 && totalMinutes <= 100
          ? `Timed lesson steps sum to a realistic ${totalMinutes} minutes.`
          : `Timed lesson steps sum to unrealistic ${totalMinutes} minutes.`,
    })
  }

  return findings
}

export function checkHomeworkFeedbackPedagogy(draft: HomeworkFeedbackDraft): RubricFinding[] {
  const leaked = SCORE_LEAK_PATTERNS.some((re) => re.test(draft.feedback))
  return [
    {
      checkId: 'homework_feedback_no_score_leak',
      passed: !leaked,
      severity: 'blocker',
      message: !leaked
        ? 'Feedback contains zero numerical marks, percentages, or grades (10 HW-05).'
        : 'Homework feedback leaked a numerical score/grade in text; marking belongs strictly to the tutor.',
    },
  ]
}

export function checkSummaryPedagogy(draft: LessonSummaryDraft): RubricFinding[] {
  const wellNorm = draft.what_went_well.trim().toLowerCase()
  const workNorm = draft.what_to_work_on.trim().toLowerCase()
  const distinctSections = wellNorm !== workNorm
  const scoreLeak =
    SCORE_LEAK_PATTERNS.some((re) => re.test(draft.what_went_well)) ||
    SCORE_LEAK_PATTERNS.some((re) => re.test(draft.what_to_work_on))

  return [
    {
      checkId: 'summary_distinct_strengths_and_next_steps',
      passed: distinctSections && !scoreLeak,
      severity: 'blocker',
      message:
        distinctSections && !scoreLeak
          ? 'Summary clearly separates strengths from specific next-step practice without grading.'
          : 'Summary duplicated sections or leaked numerical marks.',
    },
  ]
}

export function evaluateFeatureDraftQuality<K extends KaviFeature>(params: {
  feature: K
  draft: KaviDraftMap[K]
  settings: KaviAccountSettings
  expectedLessonMinutes?: number
  explicitCourseLevel?: string | null
  allowedCitationSourceIds?: readonly string[]
}): RubricEvaluation {
  const findings: RubricFinding[] = [
    ...checkBritishSpellingAndTone(params.draft),
    checkLevelNamingAlignment({
      draft: params.draft,
      settings: params.settings,
      explicitCourseLevel: params.explicitCourseLevel,
    }),
    checkWritingStyleAdherence({
      feature: params.feature,
      draft: params.draft,
      style: params.settings.writing_style,
    }),
  ]

  switch (params.feature) {
    case 'course_plan':
      findings.push(...checkObjectivesMeasurable((params.draft as CoursePlanDraft).modules))
      break

    case 'regenerate_untouched_modules':
      findings.push(
        ...checkObjectivesMeasurable(
          (params.draft as RegenerateUntouchedModulesDraft).modules.map((m) => m.replacement),
        ),
      )
      break

    case 'starting_check_questions':
      findings.push(
        ...evaluateMcqListPedagogy(
          (params.draft as StartingCheckQuestionsDraft).questions,
          false,
        ),
      )
      break

    case 'quiz_questions':
      findings.push(
        ...evaluateMcqListPedagogy((params.draft as QuizQuestionsDraft).questions, true),
      )
      break

    case 'lesson_plan':
      findings.push(
        ...checkLessonPlanDurationRealism(
          params.draft as LessonPlanDraft,
          params.expectedLessonMinutes,
        ),
      )
      break

    case 'homework_feedback':
      findings.push(...checkHomeworkFeedbackPedagogy(params.draft as HomeworkFeedbackDraft))
      break

    case 'summary_from_notes':
    case 'summary_from_recording':
      findings.push(...checkSummaryPedagogy(params.draft as LessonSummaryDraft))
      break

    case 'homework_suggestion': {
      const hw = params.draft as HomeworkSuggestionDraft
      findings.push({
        checkId: 'homework_suggestion_actionable',
        passed: hw.instructions.trim().length >= 20,
        severity: 'blocker',
        message:
          hw.instructions.trim().length >= 20
            ? 'Homework suggestion states clear task instructions.'
            : 'Homework suggestion instructions are too vague (< 20 chars).',
      })
      break
    }

    case 'suggested_topic_order': {
      const order = params.draft as SuggestedTopicOrderDraft
      findings.push({
        checkId: 'topic_order_has_rationale',
        passed: order.rationale.trim().length >= 15,
        severity: 'blocker',
        message:
          order.rationale.trim().length >= 15
            ? 'Suggested topic order explains prerequisite reasoning.'
            : 'Suggested topic order lacks pedagogical rationale.',
      })
      break
    }

    case 'ask_kavi': {
      const ask = params.draft as AskKaviDraft
      const allowed = new Set(params.allowedCitationSourceIds ?? [])
      const allCitedExist =
        allowed.size === 0 ||
        [
          ...ask.based_on.map((c) => c.source_id),
          ...ask.suggestions.flatMap((s) => s.based_on.map((c) => c.source_id)),
        ].every((id) => allowed.has(id))
      findings.push({
        checkId: 'ask_kavi_grounded_citations',
        passed: ask.based_on.length >= 1 && allCitedExist,
        severity: 'blocker',
        message:
          ask.based_on.length >= 1 && allCitedExist
            ? 'Every Ask Kavi claim cites verified student records.'
            : 'Ask Kavi cited unverified or missing source_ids.',
      })
      break
    }

    case 'suggestion_cards': {
      const cards = (params.draft as SuggestionCardsDraft).cards
      const allowed = new Set(params.allowedCitationSourceIds ?? [])
      const allCitedExist =
        allowed.size === 0 ||
        cards.flatMap((s) => s.based_on.map((c) => c.source_id)).every((id) => allowed.has(id))
      findings.push({
        checkId: 'suggestion_cards_grounded_citations',
        passed: allCitedExist,
        severity: 'blocker',
        message: allCitedExist
          ? 'All suggestion cards cite verified account records.'
          : 'Suggestion card cited an unverified source_id.',
      })
      break
    }
  }

  const passedAllBlockers = findings
    .filter((f) => f.severity === 'blocker')
    .every((f) => f.passed)

  let penalty = 0
  for (const f of findings) {
    if (!f.passed) {
      penalty += f.severity === 'blocker' ? 35 : 12
    }
  }
  const scoreOutOf100 = Math.max(0, 100 - penalty)

  return {
    passedAllBlockers,
    scoreOutOf100,
    findings,
  }
}
