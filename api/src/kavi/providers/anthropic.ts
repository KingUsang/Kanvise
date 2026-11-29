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

const ANTHROPIC_API_VERSION = '2023-06-01'
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024

export interface AnthropicWritingProviderOptions {
  readonly apiKey: string
  readonly baseUrl?: string
  readonly timeoutMs?: number
  readonly fetchImpl?: typeof fetch
  readonly retryOptions?: Omit<RetryOptions, 'signal'>
}

function buildAnthropicMessagesBody(request: WritingProviderRequest, stream: boolean) {
  assertValidVisionImages(request.images)

  // Anthropic vision docs: place image blocks BEFORE text blocks for best layout comprehension.
  const userContent: Array<Record<string, unknown>> = []
  for (const img of request.images ?? []) {
    userContent.push({
      type: 'image',
      source: {
        type: 'base64',
        media_type: img.mediaType,
        data: img.base64Data,
      },
    })
  }
  userContent.push({
    type: 'text',
    text: request.userPrompt,
  })

  return {
    model: request.model,
    max_tokens: request.maxOutputTokens ?? 4_096,
    temperature: request.temperature ?? 0.3,
    system: request.systemPrompt,
    messages: [
      {
        role: 'user',
        content: userContent,
      },
    ],
    output_config: {
      format: {
        type: 'json_schema',
        schema: request.jsonSchema,
      },
    },
    stream,
  }
}

export class AnthropicWritingProvider implements WritingProvider {
  readonly providerName = 'anthropic'
  private readonly apiKey: string
  private readonly endpointUrl: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private readonly retryOptions?: Omit<RetryOptions, 'signal'>

  constructor(options: AnthropicWritingProviderOptions) {
    const trimmedKey = options.apiKey.trim()
    if (!trimmedKey) {
      throw new Error('AnthropicWritingProvider requires a non-empty apiKey.')
    }
    const base = (options.baseUrl ?? 'https://api.anthropic.com').replace(/\/+$/, '')
    const parsedUrl = new URL(`${base}/v1/messages`)
    if (parsedUrl.search) {
      throw new Error('Anthropic endpoint URL must not include query parameters.')
    }
    this.apiKey = trimmedKey
    this.endpointUrl = parsedUrl.toString()
    this.timeoutMs = options.timeoutMs ?? 60_000
    this.fetchImpl = options.fetchImpl ?? fetch
    this.retryOptions = options.retryOptions
  }

  private headers(): Record<string, string> {
    return {
      'content-type': 'application/json',
      'x-api-key': this.apiKey,
      'anthropic-version': ANTHROPIC_API_VERSION,
    }
  }

  private wrapUnexpectedError(err: unknown, didTimeout: boolean): KaviProviderError {
    if (err instanceof KaviProviderError) return err
    if (didTimeout) {
      return new KaviProviderError({
        kind: 'timeout',
        safeCode: 'anthropic_timeout',
        message: 'Anthropic request timed out.',
        retryable: false,
      })
    }
    if (err instanceof Error && err.name === 'AbortError') {
      return new KaviProviderError({
        kind: 'aborted',
        safeCode: 'request_aborted',
        message: 'Anthropic request was cancelled.',
        retryable: false,
      })
    }
    const safeMsg = redactSecrets(err instanceof Error ? err.message : 'network_error', [
      this.apiKey,
    ])
    return new KaviProviderError({
      kind: 'transient_upstream',
      safeCode: 'anthropic_network_error',
      message: `Anthropic network error: ${safeMsg.slice(0, 120)}`,
      retryable: true,
    })
  }

  async generateStructured(request: WritingProviderRequest): Promise<WritingProviderResult> {
    const bodyJson = JSON.stringify(buildAnthropicMessagesBody(request, false))

    const { result, retried } = await withProviderRetry(
      async () => {
        const combined = combineAbortSignals(request.signal, this.timeoutMs)
        try {
          const response = await this.fetchImpl(this.endpointUrl, {
            method: 'POST',
            headers: this.headers(),
            body: bodyJson,
            signal: combined.signal,
          })

          if (!response.ok) {
            throw classifyUpstreamHttpStatus(response.status, 'anthropic')
          }

          const rawBody = await response.text()
          if (rawBody.length > MAX_RESPONSE_BYTES) {
            throw new KaviProviderError({
              kind: 'invalid_response',
              safeCode: 'anthropic_response_too_large',
              message: 'Anthropic response exceeded size bound.',
              retryable: false,
            })
          }

          let parsed: any
          try {
            parsed = JSON.parse(rawBody)
          } catch {
            throw new KaviProviderError({
              kind: 'invalid_response',
              safeCode: 'anthropic_invalid_json',
              message: 'Anthropic returned malformed JSON.',
              retryable: false,
            })
          }

          const textBlock = Array.isArray(parsed?.content)
            ? parsed.content.find((b: any) => b?.type === 'text' && typeof b?.text === 'string')
            : null

          if (!textBlock?.text) {
            throw new KaviProviderError({
              kind: 'invalid_response',
              safeCode: 'anthropic_empty_content',
              message: 'Anthropic returned no text content.',
              retryable: false,
            })
          }

          const usage = parsed?.usage ?? {}
          const inputTokens =
            Number(usage.input_tokens ?? 0) +
            Number(usage.cache_creation_input_tokens ?? 0) +
            Number(usage.cache_read_input_tokens ?? 0)
          const outputTokens = Number(usage.output_tokens ?? 0)

          return {
            model: typeof parsed?.model === 'string' ? parsed.model : request.model,
            rawText: textBlock.text as string,
            inputTokens: Number.isFinite(inputTokens) ? inputTokens : 0,
            outputTokens: Number.isFinite(outputTokens) ? outputTokens : 0,
            providerRequestId: response.headers.get('request-id'),
          }
        } catch (err) {
          throw this.wrapUnexpectedError(err, combined.didTimeout())
        } finally {
          combined.cleanup()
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
    const bodyJson = JSON.stringify(buildAnthropicMessagesBody(request, true))

    const { result, retried } = await withProviderRetry(
      async () => {
        const combined = combineAbortSignals(request.signal, this.timeoutMs)
        try {
          const response = await this.fetchImpl(this.endpointUrl, {
            method: 'POST',
            headers: this.headers(),
            body: bodyJson,
            signal: combined.signal,
          })

          if (!response.ok) {
            throw classifyUpstreamHttpStatus(response.status, 'anthropic')
          }
          if (!response.body) {
            throw new KaviProviderError({
              kind: 'invalid_response',
              safeCode: 'anthropic_missing_stream',
              message: 'Anthropic returned an empty stream body.',
              retryable: false,
            })
          }

          const reader = response.body.getReader()
          const decoder = new TextDecoder()
          let sseBuffer = ''
          let accumulatedText = ''
          let inputTokens = 0
          let outputTokens = 0
          let resolvedModel = request.model

          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            sseBuffer += decoder.decode(value, { stream: true })
            if (sseBuffer.length + accumulatedText.length > MAX_RESPONSE_BYTES) {
              await reader.cancel().catch(() => {})
              throw new KaviProviderError({
                kind: 'invalid_response',
                safeCode: 'anthropic_response_too_large',
                message: 'Anthropic stream exceeded size bound.',
                retryable: false,
              })
            }

            const frames = sseBuffer.split(/\r?\n\r?\n/)
            sseBuffer = frames.pop() ?? ''

            for (const frame of frames) {
              let eventName = ''
              const dataLines: string[] = []
              for (const line of frame.split(/\r?\n/)) {
                if (line.startsWith('event:')) {
                  eventName = line.slice(6).trim()
                } else if (line.startsWith('data:')) {
                  dataLines.push(line.slice(5).trim())
                }
              }
              if (dataLines.length === 0) continue
              const rawData = dataLines.join('\n')
              if (rawData === '[DONE]') continue

              let payload: any
              try {
                payload = JSON.parse(rawData)
              } catch {
                continue
              }

              const type = eventName || payload?.type
              if (type === 'error') {
                throw new KaviProviderError({
                  kind: 'transient_upstream',
                  safeCode: 'anthropic_stream_error',
                  message: 'Anthropic emitted an upstream stream error.',
                  retryable: true,
                })
              }
              if (type === 'message_start') {
                if (typeof payload?.message?.model === 'string') {
                  resolvedModel = payload.message.model
                }
                const usage = payload?.message?.usage ?? {}
                inputTokens +=
                  Number(usage.input_tokens ?? 0) +
                  Number(usage.cache_creation_input_tokens ?? 0) +
                  Number(usage.cache_read_input_tokens ?? 0)
                outputTokens = Math.max(outputTokens, Number(usage.output_tokens ?? 0))
              } else if (type === 'content_block_delta') {
                const deltaText =
                  payload?.delta?.type === 'text_delta'
                    ? payload.delta.text
                    : payload?.delta?.type === 'input_json_delta'
                      ? payload.delta.partial_json
                      : ''
                if (typeof deltaText === 'string' && deltaText.length > 0) {
                  accumulatedText += deltaText
                  onTextDelta?.(deltaText)
                }
              } else if (type === 'message_delta') {
                if (typeof payload?.usage?.output_tokens === 'number') {
                  outputTokens = payload.usage.output_tokens
                }
              }
            }
          }

          if (!accumulatedText.trim()) {
            throw new KaviProviderError({
              kind: 'invalid_response',
              safeCode: 'anthropic_empty_stream_output',
              message: 'Anthropic stream completed with empty content.',
              retryable: false,
            })
          }

          return {
            model: resolvedModel,
            rawText: accumulatedText,
            inputTokens: Number.isFinite(inputTokens) ? inputTokens : 0,
            outputTokens: Number.isFinite(outputTokens) ? outputTokens : 0,
            providerRequestId: response.headers.get('request-id'),
          }
        } catch (err) {
          throw this.wrapUnexpectedError(err, combined.didTimeout())
        } finally {
          combined.cleanup()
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
}
