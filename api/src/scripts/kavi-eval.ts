import 'dotenv/config'
import { DEFAULT_WRITING_MODEL, loadKaviConfig } from '../kavi/config'
import { KAVI_FEATURES, type KaviFeature } from '../kavi/contracts'
import { formatEvalReportMarkdown, runKaviQualityEval } from '../kavi/eval/runner'
import { AnthropicWritingProvider } from '../kavi/providers/anthropic'
import { FakeWritingProvider } from '../kavi/providers/fake'
import { OpenAICompatibleWritingProvider } from '../kavi/providers/openai-compatible'
import type { WritingProvider } from '../kavi/providers/types'

function parseCliFlag(args: readonly string[], prefix: string): string | undefined {
  const hit = args.find((a) => a.startsWith(`${prefix}=`))
  return hit ? hit.slice(prefix.length + 1).trim() : undefined
}

export async function main(argv: readonly string[] = process.argv.slice(2)): Promise<void> {
  const isLive = argv.includes('--live')
  const asJson = argv.includes('--json')
  const modelArg = parseCliFlag(argv, '--model')
  const compareModelArg = parseCliFlag(argv, '--compare')
  const featureArg = parseCliFlag(argv, '--feature')

  const filterFeatures: KaviFeature[] | undefined = featureArg
    ? featureArg
        .split(',')
        .map((f) => f.trim() as KaviFeature)
        .filter((f) => (KAVI_FEATURES as readonly string[]).includes(f))
    : undefined

  let provider: WritingProvider
  let primaryModel: string

  if (isLive) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Refusing to run live Kavi eval script when NODE_ENV=production.')
    }
    const cfg = loadKaviConfig({ ...process.env, KAVI_PROVIDER_MODE: 'live' })
    if (cfg.writingVendor === 'anthropic') {
      provider = new AnthropicWritingProvider({
        apiKey: cfg.anthropicApiKey!,
        baseUrl: cfg.anthropicBaseUrl,
        timeoutMs: cfg.streamTimeoutMs,
      })
    } else {
      const key =
        cfg.writingVendor === 'groq'
          ? cfg.groqApiKey!
          : cfg.writingVendor === 'openai'
            ? cfg.openaiApiKey!
            : cfg.openrouterApiKey!
      const baseUrl =
        cfg.writingVendor === 'groq'
          ? cfg.groqBaseUrl
          : cfg.writingVendor === 'openai'
            ? cfg.openaiBaseUrl
            : cfg.openrouterBaseUrl
      provider = new OpenAICompatibleWritingProvider({
        vendor: cfg.writingVendor,
        apiKey: key,
        baseUrl,
        timeoutMs: cfg.streamTimeoutMs,
      })
    }
    primaryModel = modelArg || cfg.writingModel || DEFAULT_WRITING_MODEL
  } else {
    provider = new FakeWritingProvider({ tickMs: 0 })
    primaryModel = modelArg || 'fake'
  }

  const primarySummary = await runKaviQualityEval({
    writingProvider: provider,
    model: primaryModel,
    filterFeatures,
  })

  if (compareModelArg && isLive) {
    const comparisonSummary = await runKaviQualityEval({
      writingProvider: provider,
      model: compareModelArg,
      filterFeatures,
    })
    if (asJson) {
      console.log(JSON.stringify({ primary: primarySummary, comparison: comparisonSummary }, null, 2))
      return
    }
    console.log(formatEvalReportMarkdown(primarySummary))
    console.log('\n---\n')
    console.log(formatEvalReportMarkdown(comparisonSummary))
    if (
      primarySummary.passedCases < primarySummary.totalCases ||
      comparisonSummary.passedCases < comparisonSummary.totalCases
    ) {
      process.exitCode = 1
    }
    return
  }

  if (asJson) {
    console.log(JSON.stringify(primarySummary, null, 2))
  } else {
    console.log(formatEvalReportMarkdown(primarySummary))
  }

  if (primarySummary.passedCases < primarySummary.totalCases) {
    process.exitCode = 1
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err))
    process.exitCode = 1
  })
}
