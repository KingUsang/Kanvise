import { redactSecrets } from '../config'
import {
  classifyUpstreamHttpStatus,
  combineAbortSignals,
  withProviderRetry,
  type RetryOptions,
} from './retry'
import {
  KaviProviderError,
  assertValidVisionImages,
  type WritingProvider,
  type WritingProviderRequest,
  type WritingProviderResult,
} from './types'

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024

export type OpenAICompatibleVendor = 'openai' | 'groq' | 'openrouter'

export interface OpenAICompatibleWritingProviderOptions {
  readonly vendor: OpenAICompatibleVendor
  readonly apiKey: string
  readonly baseUrl?: string
  /**
   * OpenAI supports `strict: true` for schemas whose objects mark every property
   * required; `strict: false` enforces `json_schema` without failing on optional
   * union fields (and KaviService always validates output against strict Zod + 1 repair retry).
   */
  readonly strictSchema?: boolean
  readonly timeoutMs?: number
  readonly fetchImpl?: typeof fetch
  readonly retryOptions?: Omit<RetryOptions, 'signal'>
}

const DEFAULT_VENDOR_BASE_URLS: Readonly<Record<OpenAICompatibleVendor, string>> = {
  openai: 'https://api.openai.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
}

function stripJsonFences(raw: string): string {
  // Strip any optional reasoning `<think>...</think>` blocks emitted by Qwen/reasoning models
  let cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()
  if (cleaned.startsWith('```')) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim()
  }
  return cleaned
}

function buildChatCompletionsBody(
  request: WritingProviderRequest,
  options: {
    vendor: OpenAICompatibleVendor
    stream: boolean
    useJsonObjectFallback: boolean
    strictSchema: boolean
    maxOutputTokensCap?: number
  },
) {
  assertValidVisionImages(request.images)

  const hasImages = Boolean(request.images && request.images.length > 0)
  const userContent: string | Array<Record<string, unknown>> = hasImages
    ? [
        ...(request.images ?? []).map((img) => ({
          type: 'image_url',
          image_url: {
            url: `data:${img.mediaType};base64,${img.base64Data}`,
          },
        })),
        {
          type: 'text',
          text: request.userPrompt,
        },
      ]
    : request.userPrompt

  const systemText = options.useJsonObjectFallback
    ? `${request.systemPrompt}\n\nIMPORTANT: Return ONLY a single valid JSON object matching this exact JSON Schema:\n${JSON.stringify(request.jsonSchema)}`
    : request.systemPrompt

  // GPT-5 reasoning models reject non-1 temperature; omit temperature for gpt-5* models.
  const isReasoningModel = /^gpt-5|^o[134]/i.test(request.model)
  // Groq free/on-demand tiers enforce a 1,000 OTPM ceiling and pre-check max_tokens;
  // capping Groq default max_tokens at 950 and disabling Qwen3 `<think>` tokens prevents
  // spurious 429 "Request too large on OTPM" errors while leaving full JSON room.
  const defaultCap = options.maxOutputTokensCap ?? (options.vendor === 'groq' ? 950 : undefined)
  const rawMaxTokens = request.maxOutputTokens ?? 4_096
  const effectiveMaxTokens =
    defaultCap !== undefined ? Math.min(rawMaxTokens, defaultCap) : rawMaxTokens
  const isGroqQwen3 = options.vendor === 'groq' && /^qwen\/qwen3/i.test(request.model)

  return {
    model: request.model,
    ...(isReasoningModel
      ? { max_completion_tokens: effectiveMaxTokens }
      : {
          max_tokens: effectiveMaxTokens,
          temperature: request.temperature ?? 0.3,
        }),
    ...(isGroqQwen3 ? { reasoning_effort: 'none' } : {}),
    messages: [
      { role: 'system', content: systemText },
      { role: 'user', content: userContent },
    ],
    response_format: options.useJsonObjectFallback
      ? { type: 'json_object' }
      : {
          type: 'json_schema',
          json_schema: {
            name: `kavi_${request.feature}`,
            strict: options.strictSchema,
            schema: request.jsonSchema,
          },
        },
    stream: options.stream,
  }
}

export class OpenAICompatibleWritingProvider implements WritingProvider {
  readonly providerName: OpenAICompatibleVendor
  private readonly apiKey: string
  private readonly endpointUrl: string
  private readonly strictSchema: boolean
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private readonly retryOptions?: Omit<RetryOptions, 'signal'>

  constructor(options: OpenAICompatibleWritingProviderOptions) {
    const trimmedKey = options.apiKey.trim()
    if (!trimmedKey) {
      throw new Error(`OpenAICompatibleWritingProvider (${options.vendor}) requires a non-empty apiKey.`)
    }
    const base = (options.baseUrl ?? DEFAULT_VENDOR_BASE_URLS[options.vendor]).replace(/\/+$/, '')
    const parsedUrl = new URL(`${base}/chat/completions`)
    if (parsedUrl.search) {
      throw new Error(`${options.vendor} endpoint URL must not include query parameters.`)
    }
    this.providerName = options.vendor
    this.apiKey = trimmedKey
    this.endpointUrl = parsedUrl.toString()
    this.strictSchema = options.strictSchema ?? false
    this.timeoutMs = options.timeoutMs ?? 60_000
    this.fetchImpl = options.fetchImpl ?? fetch
    this.retryOptions = options.retryOptions
  }

  private headers(): Record<string, string> {
    return {
      'content-type': 'application/json',
      Authorization: `Bearer ${this.apiKey}`,
    }
  }

  private async sendOnce(
    request: WritingProviderRequest,
    useJsonObjectFallback: boolean,
  ): Promise<Response> {
    const combined = combineAbortSignals(request.signal, this.timeoutMs)
    try {
      const response = await this.fetchImpl(this.endpointUrl, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(
          buildChatCompletionsBody(request, {
            vendor: this.providerName,
            stream: false,
            useJsonObjectFallback,
            strictSchema: this.strictSchema,
          }),
        ),
        signal: combined.signal,
      })
      return response
    } catch (err) {
      if (request.signal?.aborted) {
        throw new KaviProviderError({
          kind: 'aborted',
          safeCode: 'request_cancelled',
          message: 'Request cancelled by caller.',
          retryable: false,
        })
      }
      const isTimeout = err instanceof Error && err.name === 'TimeoutError'
      throw new KaviProviderError({
        kind: isTimeout ? 'timeout' : 'transient_upstream',
        safeCode: isTimeout ? `${this.providerName}_timeout` : `${this.providerName}_network_error`,
        message: redactSecrets(
          err instanceof Error ? err.message : `${this.providerName} network error`,
          [this.apiKey],
        ),
        retryable: !isTimeout,
      })
    } finally {
      combined.cleanup()
    }
  }

  async generateStructured(request: WritingProviderRequest): Promise<WritingProviderResult> {
    const { result, retried } = await withProviderRetry(
      async () => {
        let response = await this.sendOnce(request, false)

        // If a model rejects `json_schema` (400 response_format unsupported), fall back cleanly
        // to `json_object` mode with embedded schema; KaviService still enforces strict Zod validation!
        if (response.status === 400) {
          const errClone = await response.clone().text().catch(() => '')
          if (/json_schema|response_format|schema/i.test(errClone)) {
            response = await this.sendOnce(request, true)
          }
        }

        if (!response.ok) {
          await response.text().catch(() => '')
          throw classifyUpstreamHttpStatus(response.status, this.providerName)
        }

        const rawBody = await response.text()
        if (Buffer.byteLength(rawBody, 'utf8') > MAX_RESPONSE_BYTES) {
          throw new KaviProviderError({
            kind: 'invalid_response',
            safeCode: `${this.providerName}_response_too_large`,
            message: 'Provider response exceeded maximum size.',
            retryable: false,
          })
        }

        let parsed: any
        try {
          parsed = JSON.parse(rawBody)
        } catch {
          throw new KaviProviderError({
            kind: 'invalid_response',
            safeCode: `${this.providerName}_invalid_json`,
            message: 'Provider returned non-JSON HTTP response.',
            retryable: true,
          })
        }

        const content = stripJsonFences(String(parsed?.choices?.[0]?.message?.content ?? ''))
        if (!content) {
          throw new KaviProviderError({
            kind: 'invalid_response',
            safeCode: `${this.providerName}_empty_output`,
            message: 'Provider returned empty message content.',
            retryable: true,
          })
        }

        return {
          model: typeof parsed?.model === 'string' ? parsed.model : request.model,
          rawText: content,
          inputTokens: Number(parsed?.usage?.prompt_tokens ?? 0),
          outputTokens: Number(parsed?.usage?.completion_tokens ?? 0),
          providerRequestId:
            typeof parsed?.id === 'string'
              ? parsed.id
              : response.headers.get('x-request-id'),
        }
      },
      { ...this.retryOptions, signal: request.signal },
    )

    return {
      provider: this.providerName,
      model: result.model,
      rawText: result.rawText,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      retriedUpstream: retried,
      providerRequestId: result.providerRequestId,
    }
  }

  async streamStructured(
    request: WritingProviderRequest,
    onTextDelta?: (delta: string) => void,
  ): Promise<WritingProviderResult> {
    // Use structured JSON generation and emit clean chunk deltas so both json_schema
    // and json_object fallback work reliably across Groq, OpenAI, and OpenRouter.
    const generated = await this.generateStructured(request)
    if (onTextDelta && generated.rawText) {
      const mid = Math.max(1, Math.floor(generated.rawText.length / 2))
      onTextDelta(generated.rawText.slice(0, mid))
      onTextDelta(generated.rawText.slice(mid))
    }
    return generated
  }
}
