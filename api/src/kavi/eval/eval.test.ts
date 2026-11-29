import { describe, expect, it } from 'vitest'
import { KAVI_FEATURES, kaviAccountSettingsSchema } from '../contracts'
import { FakeWritingProvider } from '../providers/fake'
import type { WritingProvider } from '../providers/types'
import { GOLDEN_KAVI_EVAL_DATASET } from './golden-dataset'
import {
  checkBritishSpellingAndTone,
  evaluateFeatureDraftQuality,
} from './rubrics'
import { formatEvalReportMarkdown, runKaviQualityEval } from './runner'

const SAMPLE_TOPIC_ID = '30000000-0000-4000-8000-000000000301'
const SAMPLE_SOURCE_ID = '50000000-0000-4000-8000-000000000501'

const DEFAULT_SETTINGS = kaviAccountSettingsSchema.parse({})

describe('Kavi EdTech Output Quality Eval Suite', () => {
  it('covers all 12 Kavi features in the golden dataset and passes 100% of schema + pedagogy blockers', async () => {
    const coveredFeatures = new Set(GOLDEN_KAVI_EVAL_DATASET.map((c) => c.feature))
    for (const feature of KAVI_FEATURES) {
      expect(coveredFeatures.has(feature), `Missing golden eval case for ${feature}`).toBe(true)
    }

    const fakeWriter = new FakeWritingProvider({ tickMs: 0 })
    const summary = await runKaviQualityEval({
      writingProvider: fakeWriter,
      model: 'fake',
    })

    expect(summary.totalCases).toBe(GOLDEN_KAVI_EVAL_DATASET.length)
    expect(summary.schemaPassRatePct).toBe(100)
    expect(summary.overallPassRatePct).toBe(100)
    expect(summary.averageRubricScore).toBe(100)

    const reportMd = formatEvalReportMarkdown(summary)
    expect(reportMd).toContain('# Kavi EdTech Quality Scorecard')
    expect(reportMd).toContain('14/14 (100%)')
  })

  it('catches shuffle-breaking MCQ options ("All of the above") and duplicate "Not sure" options', () => {
    const badStartingCheck = evaluateFeatureDraftQuality({
      feature: 'starting_check_questions',
      settings: DEFAULT_SETTINGS,
      draft: {
        questions: [
          {
            topic_id: SAMPLE_TOPIC_ID,
            question_index: 1,
            stem: 'Solve 2x + 4 = 10.',
            options: ['x = 3', 'x = 7', 'Not sure', 'All of the above'],
            correct_index: 0,
          },
        ],
        skipped_topics: [],
      },
    })

    expect(badStartingCheck.passedAllBlockers).toBe(false)
    const mcqCheck = badStartingCheck.findings.find(
      (f) => f.checkId === 'mcq_shuffle_and_button_safety',
    )
    expect(mcqCheck?.passed).toBe(false)
  })

  it('flags length-biased MCQ correct answers and lazy non-teaching quiz explanations', () => {
    const biasedQuiz = evaluateFeatureDraftQuality({
      feature: 'quiz_questions',
      settings: DEFAULT_SETTINGS,
      draft: {
        suggested_title: 'Quadratics Check',
        questions: [
          {
            topic_id: SAMPLE_TOPIC_ID,
            stem: 'When does a quadratic equation ax^2 + bx + c = 0 have two distinct real roots?',
            options: [
              'When the discriminant b^2 - 4ac is strictly greater than zero so the square root yields two distinct real values',
              'b = 0',
              'c = 0',
              'a = 1',
            ],
            correct_index: 0,
            explanation: 'The correct answer is A.',
          },
        ],
        skipped_topics: [],
      },
    })

    expect(biasedQuiz.passedAllBlockers).toBe(false)
    expect(
      biasedQuiz.findings.find((f) => f.checkId === 'mcq_distractor_length_balance')?.passed,
    ).toBe(false)
    expect(
      biasedQuiz.findings.find((f) => f.checkId === 'mcq_pedagogical_explanations')?.passed,
    ).toBe(false)
  })

  it('catches US English spelling, AI chatbot filler, and invented exam-board labels', () => {
    const toneFindings = checkBritishSpellingAndTone({
      feedback: 'Certainly! As an AI, I noticed great factoring and color coding in your math center work.',
    })
    expect(toneFindings.find((f) => f.checkId === 'british_english_spelling')?.passed).toBe(false)
    expect(toneFindings.find((f) => f.checkId === 'plain_tutor_tone_no_filler')?.passed).toBe(false)

    // Inventing "GCSE" when level_scheme is 'none' and no course level was supplied
    const examBoardLeak = evaluateFeatureDraftQuality({
      feature: 'homework_suggestion',
      settings: { ...DEFAULT_SETTINGS, level_scheme: 'none' },
      explicitCourseLevel: null,
      draft: {
        title: 'GCSE Higher Quadratic Worksheet',
        instructions: 'Complete all four factorising exercises and show every step clearly.',
        topic_ids: [SAMPLE_TOPIC_ID],
      },
    })
    expect(examBoardLeak.passedAllBlockers).toBe(false)
    expect(
      examBoardLeak.findings.find((f) => f.checkId === 'level_scheme_alignment')?.passed,
    ).toBe(false)
  })

  it('catches unrealistic lesson plan time budgets and leaked numerical marks in homework feedback', () => {
    const offBudgetPlan = evaluateFeatureDraftQuality({
      feature: 'lesson_plan',
      settings: DEFAULT_SETTINGS,
      expectedLessonMinutes: 45,
      draft: {
        objectives: ['Solve simultaneous equations by elimination'],
        timed_structure: [
          { title: 'Warm-up', minutes: 25, details: 'Review equations.' },
          { title: 'Main practice', minutes: 45, details: 'Solve ten problems.' },
        ],
        activities: ['Guided practice'],
        check_for_understanding: ['Explain why negative terms flip sign on subtraction.'],
      },
    })
    expect(offBudgetPlan.passedAllBlockers).toBe(false)
    expect(
      offBudgetPlan.findings.find((f) => f.checkId === 'lesson_plan_time_budget_fit')?.passed,
    ).toBe(false)

    const scoreLeakFeedback = evaluateFeatureDraftQuality({
      feature: 'homework_feedback',
      settings: DEFAULT_SETTINGS,
      draft: {
        feedback: 'Nice setup on the first two pairs. Overall score: 8/10 — check signs on Q3.',
      },
    })
    expect(scoreLeakFeedback.passedAllBlockers).toBe(false)
    expect(
      scoreLeakFeedback.findings.find((f) => f.checkId === 'homework_feedback_no_score_leak')
        ?.passed,
    ).toBe(false)

    // Unverified Ask Kavi citation fails groundedness check
    const ungroundedAsk = evaluateFeatureDraftQuality({
      feature: 'ask_kavi',
      settings: DEFAULT_SETTINGS,
      allowedCitationSourceIds: [SAMPLE_SOURCE_ID],
      draft: {
        answer: 'Progress is steady across recent lessons.',
        based_on: [
          {
            source_type: 'lesson_summary',
            source_id: '99999999-9999-4999-8999-999999999999',
            label: 'Invented summary',
          },
        ],
        suggestions: [],
      },
    })
    expect(ungroundedAsk.passedAllBlockers).toBe(false)
  })

  it('blocks live external eval runs in production and enforces bounded run counts (DEV-SCR-002)', async () => {
    const mockLiveProvider: WritingProvider = {
      providerName: 'anthropic',
      generateStructured: async () => {
        throw new Error('Should never be called in production')
      },
      streamStructured: async () => {
        throw new Error('Should never be called in production')
      },
    }

    await expect(
      runKaviQualityEval({
        writingProvider: mockLiveProvider,
        model: 'claude-haiku-5-5',
        env: { NODE_ENV: 'production' },
      }),
    ).rejects.toThrow(/NODE_ENV=production/)

    await expect(
      runKaviQualityEval({
        writingProvider: new FakeWritingProvider({ tickMs: 0 }),
        model: 'fake',
        repeats: 5,
      }),
    ).rejects.toThrow(/repeats/)
  })
})
