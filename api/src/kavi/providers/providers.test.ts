import { describe, expect, it, vi } from 'vitest'
import { loadKaviConfig, redactSecrets } from '../config'
import { calculateAudioCostUsd, calculateWritingCostUsd } from '../pricing'
import { AnthropicWritingProvider } from './anthropic'
import { DeepgramTranscriptionProvider } from './deepgram'
import { OpenAICompatibleWritingProvider } from './openai-compatible'
import { computeBackoffDelayMs } from './retry'
import { KaviProviderError } from './types'

// Minimal valid 1x1 PNG bytes encoded as base64 (starts with 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

function buildSseStreamResponse(frames: string[], status = 200): Response {
  const encoder = new TextEncoder()
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(`${frame}\n\n`))
      }
      controller.close()
    },
  })
  return new Response(stream, {
    status,
    headers: {
      'content-type': 'text/event-stream',
      'request-id': 'ant-req-123',
    },
  })
}

describe('Kavi config, secret redaction, and pricing', () => {
  it('defaults to claude-haiku-5-5 and nova-3 and fails closed if live mode lacks ANTHROPIC_API_KEY', () => {
    const testCfg = loadKaviConfig({ NODE_ENV: 'test' })
    expect(testCfg.mode).toBe('fake')
    expect(testCfg.writingModel).toBe('claude-haiku-5-5')
    expect(testCfg.transcribeModel).toBe('nova-3')

    const prodNoKey = loadKaviConfig({ NODE_ENV: 'production' })
    expect(prodNoKey.mode).toBe('off')

    const stagingNoKey = loadKaviConfig({ NODE_ENV: 'staging' })
    expect(stagingNoKey.mode).toBe('off')

    const deployStagingNoKey = loadKaviConfig({
      NODE_ENV: 'development',
      DEPLOY_ENVIRONMENT: 'staging',
    })
    expect(deployStagingNoKey.mode).toBe('off')

    const stagingWithKey = loadKaviConfig({
      NODE_ENV: 'staging',
      ANTHROPIC_API_KEY: 'sk-ant-test',
    })
    expect(stagingWithKey.mode).toBe('live')

    const stagingExplicitFake = loadKaviConfig({
      NODE_ENV: 'staging',
      KAVI_PROVIDER_MODE: 'fake',
    })
    expect(stagingExplicitFake.mode).toBe('fake')

    expect(() =>
      loadKaviConfig({ NODE_ENV: 'production', KAVI_PROVIDER_MODE: 'live' }),
    ).toThrow(/ANTHROPIC_API_KEY/)
  })

  it('redacts API keys, query keys, and Authorization tokens from diagnostic strings', () => {
    const raw =
      'Failed calling https://example.com?key=dg-secret-9999 with Authorization: Token dg-secret-9999 and sk-ant-api03-secretXYZ123'
    const redacted = redactSecrets(raw, ['dg-secret-9999'])
    expect(redacted).not.toContain('dg-secret-9999')
    expect(redacted).not.toContain('sk-ant-api03-secretXYZ123')
    expect(redacted).toContain('[REDACTED]')
  })

  it('calculates exact microdollar costs for claude-haiku-5-5 and deepgram nova-3 without float drift', () => {
    // 10,000 input ($0.10/1M = $0.001000) + 2,000 output ($0.50/1M = $0.001000) => $0.002000
    const haiku = calculateWritingCostUsd({
      model: 'claude-haiku-5-5',
      provider: 'anthropic',
      inputTokens: 10_000,
      outputTokens: 2_000,
    })
    expect(haiku.estimatedCostUsd).toBe('0.002000')
    expect(haiku.currency).toBe('USD')

    // >100k long-context tier: 150,000 input ($0.50/1M = $0.075000) + 4,000 output ($2.50/1M = $0.010000) => $0.085000
    const haikuLong = calculateWritingCostUsd({
      model: 'claude-haiku-5-5',
      provider: 'anthropic',
      inputTokens: 150_000,
      outputTokens: 4_000,
    })
    expect(haikuLong.estimatedCostUsd).toBe('0.085000')

    // 60-minute recorded lesson (3,600s) * $0.0043/min = $0.258000
    const audio = calculateAudioCostUsd({
      model: 'nova-3',
      provider: 'deepgram',
      audioSeconds: 3_600,
    })
    expect(audio.estimatedCostUsd).toBe('0.258000')
  })

  it('computes bounded exponential backoff with jitter', () => {
    expect(computeBackoffDelayMs(0, { baseDelayMs: 200, maxDelayMs: 2000, random: () => 0 })).toBe(100)
    expect(computeBackoffDelayMs(0, { baseDelayMs: 200, maxDelayMs: 2000, random: () => 0.999 })).toBe(200)
    expect(computeBackoffDelayMs(5, { baseDelayMs: 200, maxDelayMs: 1000, random: () => 0.5 })).toBeGreaterThanOrEqual(500)
    expect(computeBackoffDelayMs(5, { baseDelayMs: 200, maxDelayMs: 1000, random: () => 0.999 })).toBeLessThanOrEqual(1000)
  })
})

describe('AnthropicWritingProvider adapter', () => {
  it('sends x-api-key in header (never URL), places validated vision image before text, and streams SSE deltas', async () => {
    const seenRequests: Array<{ url: string; headers: Record<string, string>; body: any }> = []
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      seenRequests.push({
        url: String(input),
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: JSON.parse(String(init?.body ?? '{}')),
      })
      return buildSseStreamResponse([
        'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-haiku-5-5","usage":{"input_tokens":310}}}',
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"{\\"readable\\":true,"}}',
        'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"\\"feedback\\":\\"Great substitution check.\\"}"}}',
        'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":45}}',
        'event: message_stop\ndata: {"type":"message_stop"}',
      ])
    }) as unknown as typeof fetch

    const provider = new AnthropicWritingProvider({
      apiKey: 'sk-ant-secret-key-999',
      fetchImpl: mockFetch,
    })

    const deltas: string[] = []
    const res = await provider.streamStructured(
      {
        feature: 'homework_feedback',
        model: 'claude-haiku-5-5',
        systemPrompt: 'System prompt',
        userPrompt: 'Review this work',
        images: [{ mediaType: 'image/png', base64Data: VALID_PNG_BASE64 }],
        jsonSchema: { type: 'object' },
      },
      (d) => deltas.push(d),
    )

    expect(seenRequests).toHaveLength(1)
    expect(seenRequests[0].url).toBe('https://api.anthropic.com/v1/messages')
    expect(seenRequests[0].url).not.toContain('sk-ant-secret-key-999')
    expect(seenRequests[0].headers['x-api-key']).toBe('sk-ant-secret-key-999')
    expect(seenRequests[0].headers['anthropic-version']).toBe('2023-06-01')

    // Image block comes BEFORE text block per Anthropic vision best practices
    expect(seenRequests[0].body.messages[0].content[0].type).toBe('image')
    expect(seenRequests[0].body.messages[0].content[1].type).toBe('text')
    expect(seenRequests[0].body.output_config.format.type).toBe('json_schema')

    expect(deltas.join('')).toBe('{"readable":true,"feedback":"Great substitution check."}')
    expect(res.inputTokens).toBe(310)
    expect(res.outputTokens).toBe(45)
    expect(res.providerRequestId).toBe('ant-req-123')
  })

  it('rejects mismatched image magic bytes before making any network call', async () => {
    const mockFetch = vi.fn() as unknown as typeof fetch
    const provider = new AnthropicWritingProvider({
      apiKey: 'sk-ant-secret-key-999',
      fetchImpl: mockFetch,
    })

    await expect(
      provider.generateStructured({
        feature: 'homework_feedback',
        model: 'claude-haiku-5-5',
        systemPrompt: 'System',
        userPrompt: 'User',
        images: [
          {
            mediaType: 'image/jpeg',
            base64Data: VALID_PNG_BASE64, // PNG bytes declared as JPEG -> rejected!
          },
        ],
        jsonSchema: { type: 'object' },
      }),
    ).rejects.toMatchObject({
      safeCode: 'invalid_image_signature',
    })
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('retries 503 transient errors with backoff, never retries 429, and redacts secrets on network errors', async () => {
    let calls = 0
    const mockFetch503ThenOk = vi.fn(async () => {
      calls += 1
      if (calls === 1) {
        return new Response('overloaded', { status: 529 })
      }
      return new Response(
        JSON.stringify({
          model: 'claude-haiku-5-5',
          content: [{ type: 'text', text: '{"ok":true}' }],
          usage: { input_tokens: 50, output_tokens: 10 },
        }),
        { status: 200 },
      )
    }) as unknown as typeof fetch

    const provider = new AnthropicWritingProvider({
      apiKey: 'sk-ant-secret-123456',
      fetchImpl: mockFetch503ThenOk,
      retryOptions: { baseDelayMs: 1, maxDelayMs: 5 },
    })

    const okRes = await provider.generateStructured({
      feature: 'course_plan',
      model: 'claude-haiku-5-5',
      systemPrompt: 's',
      userPrompt: 'u',
      jsonSchema: { type: 'object' },
    })
    expect(calls).toBe(2)
    expect(okRes.retriedUpstream).toBe(true)

    // 429 must NOT retry
    const mockFetch429 = vi.fn(async () => new Response('rate limit', { status: 429 }))
    const rateLimitedProvider = new AnthropicWritingProvider({
      apiKey: 'sk-ant-secret-123456',
      fetchImpl: mockFetch429 as unknown as typeof fetch,
      retryOptions: { baseDelayMs: 1, maxDelayMs: 5 },
    })
    await expect(
      rateLimitedProvider.generateStructured({
        feature: 'course_plan',
        model: 'claude-haiku-5-5',
        systemPrompt: 's',
        userPrompt: 'u',
        jsonSchema: { type: 'object' },
      }),
    ).rejects.toMatchObject({ kind: 'rate_limited' })
    expect(mockFetch429).toHaveBeenCalledTimes(1)

    // Network exception containing secret is redacted
    const mockFetchLeak = vi.fn(async () => {
      throw new Error('Socket failed with sk-ant-secret-123456')
    })
    const leakProvider = new AnthropicWritingProvider({
      apiKey: 'sk-ant-secret-123456',
      fetchImpl: mockFetchLeak as unknown as typeof fetch,
      retryOptions: { maxRetries: 0 },
    })
    try {
      await leakProvider.generateStructured({
        feature: 'course_plan',
        model: 'claude-haiku-5-5',
        systemPrompt: 's',
        userPrompt: 'u',
        jsonSchema: { type: 'object' },
      })
      expect.unreachable()
    } catch (err) {
      expect(err).toBeInstanceOf(KaviProviderError)
      expect((err as Error).message).not.toContain('sk-ant-secret-123456')
    }
  })
})

describe('DeepgramTranscriptionProvider adapter', () => {
  it('enforces mip_opt_out=true, diarize_model=latest, utterances=true, and header-only auth', async () => {
    let capturedUrl = ''
    let capturedAuth = ''

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input)
      capturedAuth = ((init?.headers as Record<string, string>) ?? {}).Authorization ?? ''
      return new Response(
        JSON.stringify({
          metadata: { request_id: 'dg-req-77', duration: 612.5 },
          results: {
            channels: [
              {
                detected_language: 'en',
                alternatives: [
                  {
                    transcript: 'Let us eliminate y first. Minus two y minus y gives minus three y.',
                  },
                ],
              },
            ],
            utterances: [
              {
                speaker: 0,
                start: 1.2,
                end: 6.4,
                confidence: 0.96,
                transcript: 'Let us eliminate y first.',
              },
              {
                speaker: 1,
                start: 7.0,
                end: 12.1,
                confidence: 0.93,
                transcript: 'Minus two y minus y gives minus three y.',
              },
            ],
          },
        }),
        { status: 200 },
      )
    }) as unknown as typeof fetch

    const provider = new DeepgramTranscriptionProvider({
      apiKey: 'dg-live-secret-token',
      fetchImpl: mockFetch,
    })

    const res = await provider.transcribe({
      audio: new Uint8Array([1, 2, 3, 4]),
      contentType: 'video/mp4',
      model: 'nova-3',
      keyterms: ['factorising', 'simultaneous equations'],
    })

    const parsedUrl = new URL(capturedUrl)
    expect(parsedUrl.searchParams.get('mip_opt_out')).toBe('true')
    expect(parsedUrl.searchParams.get('diarize_model')).toBe('latest')
    expect(parsedUrl.searchParams.get('utterances')).toBe('true')
    expect(capturedUrl).not.toContain('dg-live-secret-token')
    expect(capturedAuth).toBe('Token dg-live-secret-token')

    expect(res.speakerCount).toBe(2)
    expect(res.durationSeconds).toBe(612.5)
    expect(res.utterances).toHaveLength(2)
  })

  it('supports Groq and OpenAI via OpenAICompatibleWritingProvider with Bearer header auth, vision image_url, and json_object fallback', async () => {
    const calls: Array<{ url: string; auth: string | null; body: any }> = []
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers)
      const body = JSON.parse(String(init?.body ?? '{}'))
      calls.push({
        url: String(input),
        auth: headers.get('Authorization'),
        body,
      })
      // Simulate model rejecting json_schema on call 1 -> automatic json_object fallback on call 2
      if (calls.length === 1) {
        return new Response(
          JSON.stringify({ error: { message: 'response_format json_schema unsupported for model' } }),
          { status: 400 },
        )
      }
      return new Response(
        JSON.stringify({
          id: 'chatcmpl-groq-1',
          model: 'qwen/qwen3.8-27b',
          choices: [
            {
              message: {
                content: '<think>Checking work...</think>{"readable":true,"feedback":"Great algebraic alignment."}',
              },
            },
          ],
          usage: { prompt_tokens: 310, completion_tokens: 45 },
        }),
        { status: 200 },
      )
    }) as unknown as typeof fetch

    const groqCfg = loadKaviConfig({
      NODE_ENV: 'development',
      GROQ_API_KEY: 'gsk_secret_live_key_12345',
    })
    expect(groqCfg.writingVendor).toBe('groq')
    expect(groqCfg.mode).toBe('live')
    expect(groqCfg.writingModel).toBe('qwen/qwen3.8-27b')
    expect(redactSecrets('Key gsk_secret_live_key_12345 failed')).not.toContain(
      'gsk_secret_live_key_12345',
    )

    const provider = new OpenAICompatibleWritingProvider({
      vendor: 'groq',
      apiKey: 'gsk_secret_live_key_12345',
      fetchImpl: mockFetch,
    })

    const out = await provider.streamStructured({
      feature: 'homework_feedback',
      model: groqCfg.writingModel,
      systemPrompt: 'System instructions',
      userPrompt: 'Review student work',
      images: [{ mediaType: 'image/png', base64Data: VALID_PNG_BASE64 }],
      jsonSchema: { type: 'object', properties: { readable: { type: 'boolean' } } },
    })

    expect(calls).toHaveLength(2)
    expect(calls[0].url).toBe('https://api.groq.com/openai/v1/chat/completions')
    expect(calls[0].auth).toBe('Bearer gsk_secret_live_key_12345')
    expect(calls[0].body.max_tokens).toBe(950)
    expect(calls[0].body.reasoning_effort).toBe('none')
    expect(calls[0].body.response_format.type).toBe('json_schema')
    expect(calls[1].body.response_format.type).toBe('json_object')
    expect(calls[1].body.messages[1].content[0].type).toBe('image_url')
    expect(out.rawText).toBe('{"readable":true,"feedback":"Great algebraic alignment."}')
    expect(out.inputTokens).toBe(310)
    expect(out.outputTokens).toBe(45)
  })
})
