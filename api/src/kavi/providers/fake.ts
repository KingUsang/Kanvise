import { sleepWithAbort } from './retry'
import {
  KaviProviderError,
  assertValidVisionImages,
  type FakeScenario,
  type KaviVisionImage,
  type TranscriptionProvider,
  type TranscriptionProviderRequest,
  type TranscriptionProviderResult,
  type WritingProvider,
  type WritingProviderRequest,
  type WritingProviderResult,
} from './types'

const FALLBACK_UUID_1 = '10000000-0000-4000-8000-000000000001'
const FALLBACK_UUID_2 = '10000000-0000-4000-8000-000000000002'

export interface RecordedWritingCall {
  readonly feature: WritingProviderRequest['feature']
  readonly model: string
  readonly systemPrompt: string
  readonly userPrompt: string
  readonly images: readonly KaviVisionImage[]
  readonly attemptIndex: number
}

export interface FakeWritingProviderOptions {
  readonly tickMs?: number
  readonly defaultScenario?: FakeScenario
}

function buildFakeDraftPayload(request: WritingProviderRequest): unknown {
  const hints = request.fixtureHints ?? {}
  const topicIds = Array.isArray(hints.topicIds) && hints.topicIds.length > 0
    ? (hints.topicIds as string[])
    : [FALLBACK_UUID_1, FALLBACK_UUID_2]
  const moduleIds = Array.isArray(hints.untouchedModuleIds) && hints.untouchedModuleIds.length > 0
    ? (hints.untouchedModuleIds as string[])
    : [FALLBACK_UUID_1]
  const citationId =
    typeof hints.primaryCitationId === 'string' ? hints.primaryCitationId : FALLBACK_UUID_1
  const courseId = typeof hints.courseId === 'string' ? hints.courseId : FALLBACK_UUID_1
  const lessonId = typeof hints.lessonId === 'string' ? hints.lessonId : FALLBACK_UUID_2
  const requestedCount = typeof hints.questionCount === 'number' ? hints.questionCount : 5

  switch (request.feature) {
    case 'course_plan':
      return {
        modules: [
          {
            title: 'Linear Equations and Simultaneous Systems',
            description: 'Setting up, solving, and checking linear equations in one and two unknowns.',
            why_this_order: 'Establishes secure algebraic manipulation before quadratic factorising.',
            topics: [
              {
                title: 'Solving simultaneous linear equations by elimination',
                objectives: [
                  'Align coefficients and eliminate one variable cleanly without sign errors',
                  'Substitute back into both original equations to verify the solution',
                ],
              },
              {
                title: 'Modelling word problems with two unknowns',
                objectives: [
                  'Translate practical rate and cost statements into simultaneous equations',
                ],
              },
            ],
          },
          {
            title: 'Quadratic Expressions and Factorising',
            description: 'Expanding brackets, factorising quadratics, and finding roots.',
            why_this_order: 'Builds directly on fluency with linear terms and directed numbers.',
            topics: [
              {
                title: 'Factorising monic quadratic expressions',
                objectives: [
                  'Identify factor pairs that sum to the linear coefficient and multiply to the constant',
                ],
              },
            ],
          },
        ],
      }

    case 'regenerate_untouched_modules':
      return {
        kept_module_count: typeof hints.keptModuleCount === 'number' ? hints.keptModuleCount : 1,
        modules: moduleIds.map((modId, idx) => ({
          source_module_id: modId,
          original_title: `Module ${idx + 1}`,
          replacement: {
            title:
              idx === 0
                ? 'Quadratic Expressions and Factorising'
                : 'Quadratic Graphs and Turning Points',
            description:
              idx === 0
                ? 'Expanding brackets and factorising quadratic expressions cleanly.'
                : 'Connecting algebraic factorising to roots, intercepts, and symmetry on a graph.',
            why_this_order:
              idx === 0
                ? 'Establishes symbolic factorising fluency before sketching curves.'
                : 'Applies roots from factorising directly to visual graph interpretation.',
            topics: [
              {
                title: 'Sketching quadratic graphs from factorised form',
                objectives: [
                  'Locate x-intercepts and y-intercept accurately from a factorised quadratic',
                  'Use symmetry between roots to find the line of symmetry',
                ],
              },
            ],
          },
        })),
      }

    case 'starting_check_questions':
      if (hints.singleQuestion === true) {
        return {
          questions: [
            {
              topic_id: topicIds[0],
              question_index: typeof hints.questionIndex === 'number' ? hints.questionIndex : 1,
              stem: 'Solve the simultaneous equations 2x + y = 9 and x - y = 3.',
              options: ['x = 4, y = 1', 'x = 3, y = 3', 'x = 2, y = 5', 'x = 6, y = -3'],
              correct_index: 0,
            },
          ],
          skipped_topics: Array.isArray(hints.skippedTopics) ? hints.skippedTopics : [],
        }
      }
      return {
        questions: topicIds.flatMap((topicId) => [
          {
            topic_id: topicId,
            question_index: 1,
            stem: 'Solve 3x - 5 = 16.',
            options: ['x = 7', 'x = 11/3', 'x = -7', 'x = 21'],
            correct_index: 0,
          },
          {
            topic_id: topicId,
            question_index: 2,
            stem: 'Factorise x^2 + 7x + 12 completely.',
            options: ['(x + 3)(x + 4)', '(x + 2)(x + 6)', '(x - 3)(x - 4)', '(x + 1)(x + 12)'],
            correct_index: 0,
          },
        ]),
        skipped_topics: Array.isArray(hints.skippedTopics) ? hints.skippedTopics : [],
      }

    case 'suggested_topic_order':
      return {
        ordered_topic_ids: topicIds,
        summary_line: 'Start with Factorising and Simultaneous Equations before Quadratic Graphs.',
        rationale:
          'These foundational topics had misses on the check and directly support the remaining modules.',
      }

    case 'lesson_plan': {
      const targetMins =
        typeof hints.durationMinutes === 'number' && hints.durationMinutes >= 30
          ? hints.durationMinutes
          : 45
      const warmupMins = Math.max(5, Math.round(targetMins * 0.2))
      const guidedMins = Math.max(10, Math.round(targetMins * 0.45))
      const practiceMins = Math.max(5, targetMins - warmupMins - guidedMins)
      return {
        objectives: [
          'Eliminate one unknown by adding or subtracting simultaneous equations accurately',
          'Check candidate answers by substituting into both original equations',
        ],
        timed_structure: [
          {
            title: 'Warm-up check',
            minutes: warmupMins,
            details: 'Review directed-number subtraction on two quick starter equations.',
          },
          {
            title: 'Guided modelling',
            minutes: guidedMins,
            details: 'Work through two elimination examples together, highlighting sign changes.',
          },
          {
            title: 'Independent practice',
            minutes: practiceMins,
            details: 'Student solves three graded problems aloud and checks each by substitution.',
          },
        ],
        activities: [
          'Spot-the-sign-error comparison on a worked elimination solution',
          'Three progressive simultaneous equation pairs with verbal reasoning',
        ],
        check_for_understanding: [
          'Ask why subtracting (2x - 3y = 7) from (2x + y = 11) gives 4y = 4 rather than -2y = 4.',
        ],
      }
    }

    case 'summary_from_recording':
    case 'summary_from_notes':
      return {
        covered_topic_picks: [
          {
            topic_id: topicIds[0] ?? null,
            label: 'Simultaneous linear equations by elimination',
            evidence: 'Practised aligning coefficients and eliminating y across four examples.',
          },
        ],
        what_went_well:
          'Set up simultaneous equations accurately and verified answers by substituting back into the first equation.',
        what_to_work_on:
          'Slow down when subtracting a negative term between two equations so the sign does not flip.',
        student_work_on_overrides: [],
        homework_suggestion: {
          title: 'Five elimination practice equations',
          instructions:
            'Solve all five pairs using elimination and show your substitution check for questions 3 and 5.',
          topic_ids: [topicIds[0]],
        },
      }

    case 'homework_suggestion':
      return {
        title: 'Simultaneous equations practice set',
        instructions:
          'Complete the four elimination questions, showing every sign step clearly and checking each pair by substitution.',
        topic_ids: [topicIds[0]],
      }

    case 'homework_feedback':
      if (request.fakeScenario === 'unreadable_work') {
        return {
          readable: false,
          feedback: '',
        }
      }
      return {
        readable: true,
        feedback:
          'Well done setting up questions 1 and 2 cleanly and showing your substitution check. On question 3, revisit the second line where -2y was subtracted: write out the bracketed subtraction step before simplifying.',
      }

    case 'quiz_questions':
      return {
        suggested_title: 'Simultaneous Equations Check',
        questions: Array.from({ length: requestedCount }, (_, idx) => {
          const topicId = topicIds[idx % topicIds.length]
          return {
            topic_id: topicId,
            stem: `Question ${idx + 1}: Find the value of x when 2x + ${idx + 2} = ${2 * (idx + 5) + idx + 2}.`,
            options: [
              `x = ${idx + 5}`,
              `x = ${idx + 3}`,
              `x = ${2 * (idx + 5)}`,
              `x = -${idx + 5}`,
            ],
            correct_index: 0,
            explanation: `Subtract ${idx + 2} from both sides, then divide by 2 to obtain x = ${idx + 5}.`,
          }
        }),
        skipped_topics: Array.isArray(hints.skippedTopics) ? hints.skippedTopics : [],
      }

    case 'ask_kavi':
      return {
        answer:
          'Progress on linear equations has been steady over the last two lessons, with confident substitution checks, though subtracting negative terms still needs practice.',
        based_on: [
          {
            source_type: 'lesson_summary',
            source_id: citationId,
            label: 'Summary of 24 Nov',
            occurred_at: '2026-11-24T16:00:00Z',
          },
        ],
        suggestions: [
          {
            card_key: `kavi:revisit:${topicIds[0]}`,
            headline: 'Revisit subtracting negative terms in simultaneous equations next lesson?',
            evidence_label: 'From the summaries of 20 and 24 Nov',
            based_on: [
              {
                source_type: 'lesson_summary',
                source_id: citationId,
                label: 'Summary of 24 Nov',
                occurred_at: '2026-11-24T16:00:00Z',
              },
            ],
            action: {
              kind: 'set_lesson_topic',
              lesson_id: lessonId,
              topic_id: topicIds[0],
              topic_title: 'Simultaneous linear equations by elimination',
            },
          },
        ],
      }

    case 'suggestion_cards':
      return {
        cards: [
          {
            card_key: `kavi:next_topic:${courseId}:${topicIds[0]}`,
            headline:
              'Sign errors in elimination came up twice recently. Make it the focus of the next lesson?',
            evidence_label: 'From the summaries of 20 and 24 Nov',
            based_on: [
              {
                source_type: 'lesson_summary',
                source_id: citationId,
                label: 'Summary of 24 Nov',
                occurred_at: '2026-11-24T16:00:00Z',
              },
            ],
            action: {
              kind: 'set_lesson_topic',
              lesson_id: lessonId,
              topic_id: topicIds[0],
              topic_title: 'Simultaneous linear equations by elimination',
            },
          },
        ],
      }
  }
}

export class FakeWritingProvider implements WritingProvider {
  readonly providerName = 'fake'
  readonly recordedCalls: RecordedWritingCall[] = []
  private readonly tickMs: number
  private readonly defaultScenario: FakeScenario
  private retryOnceTracker = new Set<string>()

  constructor(options: FakeWritingProviderOptions = {}) {
    this.tickMs = options.tickMs ?? 5
    this.defaultScenario = options.defaultScenario ?? 'happy'
  }

  reset(): void {
    this.recordedCalls.length = 0
    this.retryOnceTracker.clear()
  }

  async generateStructured(request: WritingProviderRequest): Promise<WritingProviderResult> {
    return this.streamStructured(request)
  }

  async streamStructured(
    request: WritingProviderRequest,
    onTextDelta?: (delta: string) => void,
  ): Promise<WritingProviderResult> {
    assertValidVisionImages(request.images)

    const scenario = request.fakeScenario ?? this.defaultScenario
    const callIndex = this.recordedCalls.length
    this.recordedCalls.push({
      feature: request.feature,
      model: request.model || 'fake',
      systemPrompt: request.systemPrompt,
      userPrompt: request.userPrompt,
      images: [...(request.images ?? [])],
      attemptIndex: callIndex,
    })

    if (scenario === 'rate_limited') {
      throw new KaviProviderError({
        kind: 'rate_limited',
        safeCode: 'fake_rate_limited',
        message: 'Simulated rate limit.',
        retryable: false,
        httpStatus: 429,
      })
    }

    if (scenario === 'couldnt_generate') {
      throw new KaviProviderError({
        kind: 'permanent_upstream',
        safeCode: 'fake_couldnt_generate',
        message: 'Simulated upstream generation failure.',
        retryable: false,
        httpStatus: 502,
      })
    }

    if (scenario === 'slow') {
      // Holds stream open so tests can exercise explicit Stop or 60s timeout deterministically.
      await sleepWithAbort(65_000, request.signal)
    }

    if (scenario === 'retry_once') {
      const trackerKey = `${request.feature}`
      if (!this.retryOnceTracker.has(trackerKey)) {
        this.retryOnceTracker.add(trackerKey)
        const invalidJson = JSON.stringify({ malformed_field_for_retry_test: true })
        onTextDelta?.(invalidJson)
        return {
          provider: this.providerName,
          model: 'fake',
          rawText: invalidJson,
          inputTokens: 120,
          outputTokens: 20,
          retriedUpstream: false,
          providerRequestId: 'fake-req-invalid-1',
        }
      }
    }

    const payload = buildFakeDraftPayload(request)
    const serialized = JSON.stringify(payload)
    const mid = Math.max(1, Math.floor(serialized.length / 2))
    const chunks = [serialized.slice(0, mid), serialized.slice(mid)]

    for (const chunk of chunks) {
      await sleepWithAbort(this.tickMs, request.signal)
      onTextDelta?.(chunk)
    }

    return {
      provider: this.providerName,
      model: 'fake',
      rawText: serialized,
      inputTokens: 450,
      outputTokens: 220,
      retriedUpstream: false,
      providerRequestId: `fake-req-${callIndex + 1}`,
    }
  }
}

export class FakeTranscriptionProvider implements TranscriptionProvider {
  readonly providerName = 'fake'
  readonly recordedCalls: Array<{
    contentType: string
    model: string
    language?: string
  }> = []

  async transcribe(request: TranscriptionProviderRequest): Promise<TranscriptionProviderResult> {
    this.recordedCalls.push({
      contentType: request.contentType,
      model: request.model || 'fake',
      language: request.language,
    })

    if (request.fakeScenario === 'couldnt_generate') {
      throw new KaviProviderError({
        kind: 'permanent_upstream',
        safeCode: 'fake_transcribe_failed',
        message: 'Simulated transcription failure.',
        retryable: false,
      })
    }

    await sleepWithAbort(5, request.signal)

    const utterances = [
      {
        speaker: 0,
        startSeconds: 12.4,
        endSeconds: 28.0,
        confidence: 0.97,
        transcript:
          'Today we are solving simultaneous equations by elimination, paying close attention to negative signs.',
      },
      {
        speaker: 1,
        startSeconds: 29.1,
        endSeconds: 41.5,
        confidence: 0.94,
        transcript:
          'When I subtract the second equation, minus two y minus positive y gives minus three y, right?',
      },
      {
        speaker: 0,
        startSeconds: 42.0,
        endSeconds: 58.2,
        confidence: 0.98,
        transcript:
          'Spot on. Now substitute y equals two back into both original equations to check.',
      },
    ]

    return {
      provider: this.providerName,
      model: 'fake',
      language: request.language ?? 'en',
      transcript: utterances.map((u) => u.transcript).join(' '),
      utterances,
      speakerCount: 2,
      durationSeconds: 1_800,
      retriedUpstream: false,
      providerRequestId: 'fake-dg-req-1',
    }
  }
}
