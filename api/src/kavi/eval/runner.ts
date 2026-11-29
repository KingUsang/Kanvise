import type { KaviDraftMap, KaviFeature } from '../contracts'
import { calculateWritingCostUsd } from '../pricing'
import { assertPrivacySafePromptContext } from '../privacy-guard'
import type { WritingProvider } from '../providers/types'
import { getProviderJsonSchemaForTemplate, getTemplateForFeature } from '../templates'
import { GOLDEN_KAVI_EVAL_DATASET, type KaviEvalCase } from './golden-dataset'
import { type RubricEvaluation, evaluateFeatureDraftQuality } from './rubrics'

export const MAX_EVAL_CASES_PER_RUN = 30
export const MAX_EVAL_REPEATS_PER_CASE = 3

export interface EvalCaseOutcome {
  readonly caseId: string
  readonly title: string
  readonly feature: KaviFeature
  readonly model: string
  readonly provider: string
  readonly schemaPassed: boolean
  readonly retriedSchema: boolean
  readonly schemaError?: string
  readonly rubric: RubricEvaluation | null
  readonly passedOverall: boolean
  readonly latencyMs: number
  readonly inputTokens: number
  readonly outputTokens: number
  readonly estimatedCostUsd: string
}

export interface EvalRunSummary {
  readonly provider: string
  readonly model: string
  readonly totalCases: number
  readonly passedCases: number
  readonly schemaPassRatePct: number
  readonly overallPassRatePct: number
  readonly averageRubricScore: number
  readonly totalInputTokens: number
  readonly totalOutputTokens: number
  readonly totalEstimatedCostUsd: string
  readonly averageLatencyMs: number
  readonly outcomes: readonly EvalCaseOutcome[]
}

export interface RunKaviEvalOptions {
  readonly writingProvider: WritingProvider
  readonly model: string
  readonly cases?: readonly KaviEvalCase[]
  readonly filterFeatures?: readonly KaviFeature[]
  readonly repeats?: number
  readonly env?: NodeJS.ProcessEnv
}

function sumUsdStrings(values: readonly string[]): string {
  let totalMicros = 0n
  for (const val of values) {
    const [whole = '0', frac = '0'] = val.split('.')
    const micros =
      BigInt(whole) * 1_000_000n + BigInt(frac.padEnd(6, '0').slice(0, 6))
    totalMicros += micros
  }
  const wholePart = totalMicros / 1_000_000n
  const fracPart = (totalMicros % 1_000_000n).toString().padStart(6, '0')
  return `${wholePart.toString()}.${fracPart}`
}

/**
 * Executes the Kavi EdTech Output Quality Eval Suite against a `WritingProvider`.
 *
 * Safety guardrails (Standard 09, DEV-SCR-002):
 * - Refuses live external provider execution when `NODE_ENV === 'production'`.
 * - Hard-caps case count (`<= 30`) and repeats (`<= 3`) so runaway loops cannot occur.
 * - Runs every case's context through `assertPrivacySafePromptContext` first.
 */
export async function runKaviQualityEval(options: RunKaviEvalOptions): Promise<EvalRunSummary> {
  const env = options.env ?? process.env
  if (options.writingProvider.providerName !== 'fake' && env.NODE_ENV === 'production') {
    throw new Error('Live Kavi eval execution is disabled when NODE_ENV=production.')
  }

  const repeats = options.repeats ?? 1
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > MAX_EVAL_REPEATS_PER_CASE) {
    throw new Error(`Eval repeats must be an integer between 1 and ${MAX_EVAL_REPEATS_PER_CASE}.`)
  }

  const baseCases = options.cases ?? GOLDEN_KAVI_EVAL_DATASET
  const filtered =
    options.filterFeatures && options.filterFeatures.length > 0
      ? baseCases.filter((c) => options.filterFeatures!.includes(c.feature))
      : baseCases

  if (filtered.length === 0) {
    throw new Error('No eval cases matched the requested filter.')
  }
  if (filtered.length * repeats > MAX_EVAL_CASES_PER_RUN) {
    throw new Error(
      `Eval invocation (${filtered.length * repeats} runs) exceeds safety cap of ${MAX_EVAL_CASES_PER_RUN}.`,
    )
  }

  const outcomes: EvalCaseOutcome[] = []

  for (const evalCase of filtered) {
    for (let rep = 0; rep < repeats; rep += 1) {
      const routeKind = evalCase.feature === 'summary_from_recording' ? 'job' : 'stream'
      assertPrivacySafePromptContext({
        feature: evalCase.feature,
        routeKind,
        context: evalCase.promptContext,
      })

      const template = getTemplateForFeature(evalCase.feature)
      const jsonSchema = getProviderJsonSchemaForTemplate(template)

      const started = Date.now()
      let inputTokens = 0
      let outputTokens = 0
      let retriedSchema = false
      let repairError: string | undefined
      let validatedDraft: KaviDraftMap[typeof evalCase.feature] | null = null
      let lastSchemaError: string | undefined
      let resolvedModel = options.model

      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (attempt === 1) retriedSchema = true
        const assembled = template.buildPrompt({
          context: evalCase.promptContext,
          settings: evalCase.settings,
          repairError,
        })

        const res = await options.writingProvider.generateStructured({
          feature: evalCase.feature,
          model: options.model,
          systemPrompt: assembled.systemPrompt,
          userPrompt: assembled.userPrompt,
          images: evalCase.images,
          jsonSchema,
          maxOutputTokens: template.maxOutputTokens,
          temperature: template.temperature,
          fixtureHints: evalCase.fixtureHints,
        })

        inputTokens += res.inputTokens
        outputTokens += res.outputTokens
        resolvedModel = res.model

        let parsedJson: unknown
        try {
          parsedJson = JSON.parse(res.rawText)
        } catch {
          lastSchemaError = 'Malformed JSON output'
          repairError = lastSchemaError
          continue
        }

        const providerValid = template.providerOutputSchema.safeParse(parsedJson)
        if (!providerValid.success) {
          const issue = providerValid.error.issues[0]
          lastSchemaError = `${issue?.path.join('.') || 'root'}: ${issue?.message ?? 'invalid'}`
          repairError = lastSchemaError
          continue
        }

        if (template.finalizeDraft) {
          const finalized = template.finalizeDraft(providerValid.data, evalCase.promptContext)
          if (!finalized.ok) {
            lastSchemaError =
              finalized.kind === 'schema_error' ? finalized.message : finalized.reason_code
            repairError = lastSchemaError
            continue
          }
          validatedDraft = finalized.draft
          lastSchemaError = undefined
          break
        }

        const draftValid = template.draftSchema.safeParse(providerValid.data)
        if (!draftValid.success) {
          const issue = draftValid.error.issues[0]
          lastSchemaError = `${issue?.path.join('.') || 'root'}: ${issue?.message ?? 'invalid'}`
          repairError = lastSchemaError
          continue
        }

        validatedDraft = draftValid.data as KaviDraftMap[typeof evalCase.feature]
        lastSchemaError = undefined
        break
      }

      const latencyMs = Math.max(0, Date.now() - started)
      const cost = calculateWritingCostUsd({
        model: resolvedModel,
        provider: options.writingProvider.providerName,
        inputTokens,
        outputTokens,
      })

      const rubric = validatedDraft
        ? evaluateFeatureDraftQuality({
            feature: evalCase.feature,
            draft: validatedDraft,
            settings: evalCase.settings,
            expectedLessonMinutes: evalCase.expectedLessonMinutes,
            explicitCourseLevel: evalCase.explicitCourseLevel,
            allowedCitationSourceIds: evalCase.allowedCitationSourceIds,
          })
        : null

      const schemaPassed = validatedDraft !== null
      const passedOverall = schemaPassed && Boolean(rubric?.passedAllBlockers)

      outcomes.push({
        caseId: repeats > 1 ? `${evalCase.id}#${rep + 1}` : evalCase.id,
        title: evalCase.title,
        feature: evalCase.feature,
        model: resolvedModel,
        provider: options.writingProvider.providerName,
        schemaPassed,
        retriedSchema,
        schemaError: lastSchemaError,
        rubric,
        passedOverall,
        latencyMs,
        inputTokens,
        outputTokens,
        estimatedCostUsd: cost.estimatedCostUsd,
      })
    }
  }

  const totalCases = outcomes.length
  const passedCases = outcomes.filter((o) => o.passedOverall).length
  const schemaPassedCount = outcomes.filter((o) => o.schemaPassed).length
  const avgRubric =
    outcomes.reduce((sum, o) => sum + (o.rubric?.scoreOutOf100 ?? 0), 0) / totalCases
  const avgLatency = outcomes.reduce((sum, o) => sum + o.latencyMs, 0) / totalCases

  return {
    provider: options.writingProvider.providerName,
    model: options.model,
    totalCases,
    passedCases,
    schemaPassRatePct: Math.round((schemaPassedCount / totalCases) * 1000) / 10,
    overallPassRatePct: Math.round((passedCases / totalCases) * 1000) / 10,
    averageRubricScore: Math.round(avgRubric * 10) / 10,
    totalInputTokens: outcomes.reduce((s, o) => s + o.inputTokens, 0),
    totalOutputTokens: outcomes.reduce((s, o) => s + o.outputTokens, 0),
    totalEstimatedCostUsd: sumUsdStrings(outcomes.map((o) => o.estimatedCostUsd)),
    averageLatencyMs: Math.round(avgLatency),
    outcomes,
  }
}

export function formatEvalReportMarkdown(summary: EvalRunSummary): string {
  const lines: string[] = [
    `# Kavi EdTech Quality Scorecard (${summary.provider} / ${summary.model})`,
    '',
    `- **Overall Pass Rate (Schema + Pedagogy Blockers):** ${summary.passedCases}/${summary.totalCases} (${summary.overallPassRatePct}%)`,
    `- **Schema Pass Rate:** ${summary.schemaPassRatePct}%`,
    `- **Average Pedagogy Rubric Score:** ${summary.averageRubricScore} / 100`,
    `- **Average Latency:** ${summary.averageLatencyMs} ms`,
    `- **Tokens:** ${summary.totalInputTokens} in / ${summary.totalOutputTokens} out`,
    `- **Estimated Cost:** $${summary.totalEstimatedCostUsd} USD`,
    '',
    '| Case | Feature | Schema | Rubric | Status | Cost (USD) | Notes |',
    '|---|---|---|---|---|---|---|',
  ]

  for (const o of summary.outcomes) {
    const failedChecks =
      o.rubric?.findings
        .filter((f) => !f.passed)
        .map((f) => `[${f.severity}] ${f.checkId}: ${f.message}`) ?? []
    const note = o.schemaError
      ? `Schema error: ${o.schemaError}`
      : failedChecks.length > 0
        ? failedChecks.join(' · ')
        : 'All pedagogical checks passed'

    lines.push(
      `| \`${o.caseId}\` | \`${o.feature}\` | ${o.schemaPassed ? 'PASS' : 'FAIL'}${o.retriedSchema ? ' (retry)' : ''} | ${o.rubric?.scoreOutOf100 ?? 0}/100 | ${o.passedOverall ? 'PASS' : 'FAIL'} | $${o.estimatedCostUsd} | ${note} |`,
    )
  }

  return lines.join('\n')
}
