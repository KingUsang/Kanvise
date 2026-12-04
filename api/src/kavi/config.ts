import type { KaviFeature } from './contracts'

export type KaviProviderMode = 'live' | 'fake' | 'off'
export type KaviWritingVendor = 'anthropic' | 'groq' | 'openai' | 'openrouter'

export interface KaviRuntimeConfig {
  readonly mode: KaviProviderMode
  readonly writingVendor: KaviWritingVendor
  readonly anthropicApiKey: string | null
  readonly anthropicBaseUrl: string
  readonly groqApiKey: string | null
  readonly groqBaseUrl: string
  readonly openaiApiKey: string | null
  readonly openaiBaseUrl: string
  readonly openrouterApiKey: string | null
  readonly openrouterBaseUrl: string
  readonly writingModel: string
  readonly featureModelOverrides: Partial<Record<KaviFeature, string>>
  readonly deepgramApiKey: string | null
  readonly deepgramBaseUrl: string
  readonly transcribeModel: string
  readonly streamTimeoutMs: number
  readonly transcribeTimeoutMs: number
  readonly fakeTickMs: number
  /**
   * Accuracy-benchmark gate (`20 DM-27`): keeps the live recording-to-summary
   * pipeline off in production until Nigerian-English and young-voices accuracy
   * benchmarks pass, while allowing fake/test verification out of the box.
   */
  readonly recordingSummaryEnabled: boolean
}

const DEFAULT_ANTHROPIC_BASE_URL = 'https://api.anthropic.com'
const DEFAULT_GROQ_BASE_URL = 'https://api.groq.com/openai/v1'
const DEFAULT_OPENAI_BASE_URL = 'https://api.openai.com/v1'
const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'
const DEFAULT_DEEPGRAM_BASE_URL = 'https://api.deepgram.com'

export const DEFAULT_WRITING_MODEL = 'claude-haiku-5-5'
export const DEFAULT_TRANSCRIBE_MODEL = 'nova-3'

export const DEFAULT_MODEL_BY_VENDOR: Readonly<Record<KaviWritingVendor, string>> = {
  anthropic: DEFAULT_WRITING_MODEL,
  groq: 'qwen/qwen3.8-27b',
  openai: 'gpt-5-mini',
  openrouter: 'openai/gpt-5-mini',
}

function cleanEnvString(value: string | undefined): string | null {
  const trimmed = value?.trim()
  return trimmed && trimmed.length > 0 ? trimmed : null
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

function parseBooleanFlag(value: string | undefined, fallback: boolean): boolean {
  const cleaned = cleanEnvString(value)?.toLowerCase()
  if (!cleaned) return fallback
  if (cleaned === 'true' || cleaned === '1' || cleaned === 'yes' || cleaned === 'on') return true
  if (cleaned === 'false' || cleaned === '0' || cleaned === 'no' || cleaned === 'off') return false
  return fallback
}

function resolveWritingVendor(
  env: NodeJS.ProcessEnv,
  keys: {
    anthropic: string | null
    groq: string | null
    openai: string | null
    openrouter: string | null
  },
): KaviWritingVendor {
  const explicit = cleanEnvString(env.KAVI_WRITING_PROVIDER)?.toLowerCase()
  if (
    explicit === 'anthropic' ||
    explicit === 'groq' ||
    explicit === 'openai' ||
    explicit === 'openrouter'
  ) {
    return explicit
  }
  if (keys.anthropic) return 'anthropic'
  if (keys.groq) return 'groq'
  if (keys.openai) return 'openai'
  if (keys.openrouter) return 'openrouter'
  return 'anthropic'
}

function resolveMode(env: NodeJS.ProcessEnv, hasSelectedWritingKey: boolean): KaviProviderMode {
  const explicit = cleanEnvString(env.KAVI_PROVIDER_MODE)?.toLowerCase()
  if (explicit === 'live' || explicit === 'fake' || explicit === 'off') {
    return explicit
  }
  if (env.NODE_ENV === 'test') {
    return 'fake'
  }
  if (hasSelectedWritingKey) {
    return 'live'
  }
  // DM-21: in deployed environments (production or staging), unconfigured Kavi
  // cleanly reports "not available" so every screen shows its Without Kavi
  // manual route instead of crashing or serving hardcoded fixtures.
  const deployEnv = cleanEnvString(env.DEPLOY_ENVIRONMENT)?.toLowerCase()
  if (
    env.NODE_ENV === 'production' ||
    env.NODE_ENV === 'staging' ||
    deployEnv === 'production' ||
    deployEnv === 'staging'
  ) {
    return 'off'
  }
  return 'fake'
}

export function activeWritingKeyForConfig(config: KaviRuntimeConfig): string | null {
  switch (config.writingVendor) {
    case 'anthropic':
      return config.anthropicApiKey
    case 'groq':
      return config.groqApiKey
    case 'openai':
      return config.openaiApiKey
    case 'openrouter':
      return config.openrouterApiKey
  }
}

/**
 * Single configuration boundary for Kavi (Standard 08, DM-21).
 * Nothing outside `api/src/kavi/` reads provider API keys.
 */
export function loadKaviConfig(env: NodeJS.ProcessEnv = process.env): KaviRuntimeConfig {
  const anthropicApiKey = cleanEnvString(env.ANTHROPIC_API_KEY)
  const groqApiKey = cleanEnvString(env.GROQ_API_KEY)
  const openaiApiKey = cleanEnvString(env.OPENAI_API_KEY)
  const openrouterApiKey = cleanEnvString(env.OPENROUTER_API_KEY)
  const deepgramApiKey = cleanEnvString(env.DEEPGRAM_API_KEY)

  const writingVendor = resolveWritingVendor(env, {
    anthropic: anthropicApiKey,
    groq: groqApiKey,
    openai: openaiApiKey,
    openrouter: openrouterApiKey,
  })

  const selectedKey =
    writingVendor === 'anthropic'
      ? anthropicApiKey
      : writingVendor === 'groq'
        ? groqApiKey
        : writingVendor === 'openai'
          ? openaiApiKey
          : openrouterApiKey

  const mode = resolveMode(env, Boolean(selectedKey))

  if (mode === 'live' && !selectedKey) {
    const expectedEnv =
      writingVendor === 'anthropic'
        ? 'ANTHROPIC_API_KEY'
        : writingVendor === 'groq'
          ? 'GROQ_API_KEY'
          : writingVendor === 'openai'
            ? 'OPENAI_API_KEY'
            : 'OPENROUTER_API_KEY'
    throw new Error(
      `KAVI_PROVIDER_MODE=live with provider=${writingVendor} requires ${expectedEnv} to be set.`,
    )
  }

  const featureModelOverrides: Partial<Record<KaviFeature, string>> = {}
  const overridePrefix = 'KAVI_MODEL_'
  for (const [key, rawValue] of Object.entries(env)) {
    if (!key.startsWith(overridePrefix)) continue
    const val = cleanEnvString(rawValue)
    if (!val) continue
    const featureKey = key.slice(overridePrefix.length).toLowerCase() as KaviFeature
    featureModelOverrides[featureKey] = val
  }

  const defaultFakeTick = env.NODE_ENV === 'test' ? 5 : 80

  return {
    mode,
    writingVendor,
    anthropicApiKey,
    anthropicBaseUrl: cleanEnvString(env.ANTHROPIC_BASE_URL) ?? DEFAULT_ANTHROPIC_BASE_URL,
    groqApiKey,
    groqBaseUrl: cleanEnvString(env.GROQ_BASE_URL) ?? DEFAULT_GROQ_BASE_URL,
    openaiApiKey,
    openaiBaseUrl: cleanEnvString(env.OPENAI_BASE_URL) ?? DEFAULT_OPENAI_BASE_URL,
    openrouterApiKey,
    openrouterBaseUrl: cleanEnvString(env.OPENROUTER_BASE_URL) ?? DEFAULT_OPENROUTER_BASE_URL,
    writingModel:
      cleanEnvString(env.KAVI_WRITING_MODEL) ?? DEFAULT_MODEL_BY_VENDOR[writingVendor],
    featureModelOverrides,
    deepgramApiKey,
    deepgramBaseUrl: cleanEnvString(env.DEEPGRAM_BASE_URL) ?? DEFAULT_DEEPGRAM_BASE_URL,
    transcribeModel: cleanEnvString(env.KAVI_TRANSCRIBE_MODEL) ?? DEFAULT_TRANSCRIBE_MODEL,
    streamTimeoutMs: parsePositiveInt(env.KAVI_STREAM_TIMEOUT_MS, 60_000),
    transcribeTimeoutMs: parsePositiveInt(env.KAVI_TRANSCRIBE_TIMEOUT_MS, 300_000),
    fakeTickMs: parsePositiveInt(env.KAVI_FAKE_TICK_MS, defaultFakeTick),
    recordingSummaryEnabled: parseBooleanFlag(
      env.KAVI_RECORDING_SUMMARY_ENABLED,
      mode === 'fake',
    ),
  }
}

export function resolveWritingModelForFeature(
  config: KaviRuntimeConfig,
  feature: KaviFeature,
): string {
  return config.featureModelOverrides[feature] ?? config.writingModel
}

/**
 * Redacts known API keys, Authorization/x-api-key values, and query key params
 * from any string before it can reach logs or diagnostics (Standard 08, DM-21).
 */
export function redactSecrets(
  input: string,
  extraSecrets: ReadonlyArray<string | null | undefined> = [],
): string {
  let output = input
  for (const secret of extraSecrets) {
    if (secret && secret.length >= 4) {
      output = output.split(secret).join('[REDACTED]')
    }
  }
  output = output.replace(/([?&](?:key|api_key|token)=)[^&\s]+/gi, '$1[REDACTED]')
  output = output.replace(/((?:Bearer|Token)\s+)[A-Za-z0-9._~+/=-]+/gi, '$1[REDACTED]')
  output = output.replace(/(sk-(?:ant|proj|or)-[A-Za-z0-9_-]+)/g, '[REDACTED]')
  output = output.replace(/(gsk_[A-Za-z0-9_-]+)/g, '[REDACTED]')
  return output
}
