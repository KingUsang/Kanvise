/**
 * Dated Kavi provider pricing table and exact integer-microdollar calculator.
 *
 * Authority:
 * - Standard 04: never use floating point for durable money representations.
 * - 20 DM-27 & DM-28: record cost in USD alongside the price table date.
 */

export const KAVI_PRICE_TABLE_DATE = '2026-11-29'
export const KAVI_CURRENCY = 'USD' as const

export interface TextModelPricing {
  /** USD per 1,000,000 input tokens (standard tier <= threshold) */
  readonly inputUsdPerMillion: number
  /** USD per 1,000,000 output tokens (standard tier <= threshold) */
  readonly outputUsdPerMillion: number
  /** Optional long-context threshold in input tokens */
  readonly longContextThresholdTokens?: number
  readonly longContextInputUsdPerMillion?: number
  readonly longContextOutputUsdPerMillion?: number
}

export interface AudioModelPricing {
  /** USD per 60 seconds of pre-recorded audio (including diarization) */
  readonly usdPerMinute: number
}

export const TEXT_MODEL_PRICES: Readonly<Record<string, TextModelPricing>> = {
  'claude-haiku-5-5': {
    inputUsdPerMillion: 0.1,
    outputUsdPerMillion: 0.5,
    longContextThresholdTokens: 100_000,
    longContextInputUsdPerMillion: 0.5,
    longContextOutputUsdPerMillion: 2.5,
  },
  'claude-sonnet-5-5': {
    inputUsdPerMillion: 2.0,
    outputUsdPerMillion: 10.0,
  },
  'claude-opus-5-5': {
    inputUsdPerMillion: 4.0,
    outputUsdPerMillion: 20.0,
  },
  'claude-haiku-4-5': {
    inputUsdPerMillion: 1.0,
    outputUsdPerMillion: 5.0,
  },
  'gemini-3.5-flash-lite': {
    inputUsdPerMillion: 0.3,
    outputUsdPerMillion: 2.5,
  },
  'gemini-3.8-flash': {
    inputUsdPerMillion: 0.75,
    outputUsdPerMillion: 3.75,
  },
  'gpt-5-mini': {
    inputUsdPerMillion: 0.25,
    outputUsdPerMillion: 2.0,
  },
  'openai/gpt-5-mini': {
    inputUsdPerMillion: 0.25,
    outputUsdPerMillion: 2.0,
  },
  'gpt-4.1-mini': {
    inputUsdPerMillion: 0.4,
    outputUsdPerMillion: 1.6,
  },
  'qwen/qwen3.8-27b': {
    inputUsdPerMillion: 0.2,
    outputUsdPerMillion: 0.6,
  },
  'openai/gpt-oss-120b': {
    inputUsdPerMillion: 0.15,
    outputUsdPerMillion: 0.6,
  },
  'openai/gpt-oss-20b': {
    inputUsdPerMillion: 0.075,
    outputUsdPerMillion: 0.3,
  },
  'meta-llama/llama-4-scout-17b-16e-instruct': {
    inputUsdPerMillion: 0.11,
    outputUsdPerMillion: 0.34,
  },
  'meta-llama/llama-4-maverick-17b-128e-instruct': {
    inputUsdPerMillion: 0.2,
    outputUsdPerMillion: 0.6,
  },
  fake: {
    inputUsdPerMillion: 0,
    outputUsdPerMillion: 0,
  },
}

export const AUDIO_MODEL_PRICES: Readonly<Record<string, AudioModelPricing>> = {
  'nova-3': {
    usdPerMinute: 0.0043,
  },
  'nova-2': {
    usdPerMinute: 0.0043,
  },
  fake: {
    usdPerMinute: 0,
  },
}

export interface CostEstimate {
  /** Exact 6-decimal string suitable for PostgreSQL `numeric(12, 6)` */
  readonly estimatedCostUsd: string
  readonly currency: typeof KAVI_CURRENCY
  readonly priceTableDate: string
}

function normalizeModelPrefix(model: string, table: Readonly<Record<string, unknown>>): string | null {
  const exact = model.trim()
  if (exact in table) return exact
  for (const key of Object.keys(table)) {
    if (key !== 'fake' && exact.startsWith(`${key}-`)) {
      return key
    }
  }
  return null
}

/** Format integer nanodollars (10^-9 USD) to rounded 6-decimal microdollar string. */
function formatNanoUsdToMicroString(nanoUsd: bigint): string {
  const roundedMicros = (nanoUsd + 500n) / 1000n
  const whole = roundedMicros / 1_000_000n
  const frac = (roundedMicros % 1_000_000n).toString().padStart(6, '0')
  return `${whole.toString()}.${frac}`
}

export function calculateWritingCostUsd(input: {
  model: string
  provider: string
  inputTokens: number
  outputTokens: number
}): CostEstimate {
  if (input.provider === 'fake' || (input.inputTokens <= 0 && input.outputTokens <= 0)) {
    return {
      estimatedCostUsd: '0.000000',
      currency: KAVI_CURRENCY,
      priceTableDate: KAVI_PRICE_TABLE_DATE,
    }
  }

  const key = normalizeModelPrefix(input.model, TEXT_MODEL_PRICES)
  const pricing = key ? TEXT_MODEL_PRICES[key] : TEXT_MODEL_PRICES['claude-haiku-5-5']

  const inTokens = BigInt(Math.max(0, Math.trunc(input.inputTokens)))
  const outTokens = BigInt(Math.max(0, Math.trunc(input.outputTokens)))

  const isLongContext =
    pricing.longContextThresholdTokens !== undefined &&
    input.inputTokens > pricing.longContextThresholdTokens

  const inRateMicrosPerMillion = BigInt(
    Math.round(
      (isLongContext && pricing.longContextInputUsdPerMillion !== undefined
        ? pricing.longContextInputUsdPerMillion
        : pricing.inputUsdPerMillion) * 1_000_000,
    ),
  )
  const outRateMicrosPerMillion = BigInt(
    Math.round(
      (isLongContext && pricing.longContextOutputUsdPerMillion !== undefined
        ? pricing.longContextOutputUsdPerMillion
        : pricing.outputUsdPerMillion) * 1_000_000,
    ),
  )

  // 1 token * (micros / 1,000,000) = picodollars; divide by 1,000 -> nanodollars
  const totalPicodollars = inTokens * inRateMicrosPerMillion + outTokens * outRateMicrosPerMillion
  const nanoUsd = (totalPicodollars + 500n) / 1000n

  return {
    estimatedCostUsd: formatNanoUsdToMicroString(nanoUsd),
    currency: KAVI_CURRENCY,
    priceTableDate: KAVI_PRICE_TABLE_DATE,
  }
}

export function calculateAudioCostUsd(input: {
  model: string
  provider: string
  audioSeconds: number
}): CostEstimate {
  if (input.provider === 'fake' || input.audioSeconds <= 0) {
    return {
      estimatedCostUsd: '0.000000',
      currency: KAVI_CURRENCY,
      priceTableDate: KAVI_PRICE_TABLE_DATE,
    }
  }

  const key = normalizeModelPrefix(input.model, AUDIO_MODEL_PRICES)
  const pricing = key ? AUDIO_MODEL_PRICES[key] : AUDIO_MODEL_PRICES['nova-3']

  // Convert audioSeconds to integer milliseconds and usdPerMinute to nanodollars/min
  const audioMillis = BigInt(Math.max(0, Math.round(input.audioSeconds * 1000)))
  const nanoUsdPerMinute = BigInt(Math.round(pricing.usdPerMinute * 1_000_000_000))
  const nanoUsd = (audioMillis * nanoUsdPerMinute + 30_000n) / 60_000n

  return {
    estimatedCostUsd: formatNanoUsdToMicroString(nanoUsd),
    currency: KAVI_CURRENCY,
    priceTableDate: KAVI_PRICE_TABLE_DATE,
  }
}
