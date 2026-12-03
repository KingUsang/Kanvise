import { redactSecrets } from '../config'
import {
  classifyUpstreamHttpStatus,
  combineAbortSignals,
  withProviderRetry,
  type RetryOptions,
} from './retry'
import {
  KaviProviderError,
  type TranscriptUtterance,
  type TranscriptionProvider,
  type TranscriptionProviderRequest,
  type TranscriptionProviderResult,
} from './types'

const MAX_TRANSCRIPT_RESPONSE_BYTES = 10 * 1024 * 1024

export interface DeepgramTranscriptionProviderOptions {
  readonly apiKey: string
  readonly baseUrl?: string
  readonly timeoutMs?: number
  readonly fetchImpl?: typeof fetch
  readonly retryOptions?: Omit<RetryOptions, 'signal'>
}

export class DeepgramTranscriptionProvider implements TranscriptionProvider {
  readonly providerName = 'deepgram'
  private readonly apiKey: string
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch
  private readonly retryOptions?: Omit<RetryOptions, 'signal'>

  constructor(options: DeepgramTranscriptionProviderOptions) {
    const trimmedKey = options.apiKey.trim()
    if (!trimmedKey) {
      throw new Error('DeepgramTranscriptionProvider requires a non-empty apiKey.')
    }
    this.apiKey = trimmedKey
    this.baseUrl = (options.baseUrl ?? 'https://api.deepgram.com').replace(/\/+$/, '')
    this.timeoutMs = options.timeoutMs ?? 300_000
    this.fetchImpl = options.fetchImpl ?? fetch
    this.retryOptions = options.retryOptions
  }

  /**
   * Builds the Deepgram `/v1/listen` URL.
   * Invariants (DM-21, DM-26):
   * - `mip_opt_out=true` is ALWAYS set for Zero Data Retention.
   * - `diarize_model=latest` and `utterances=true` are set for speaker separation.
   * - API key is NEVER placed in query parameters.
   */
  buildListenUrl(request: Pick<TranscriptionProviderRequest, 'model' | 'language' | 'keyterms'>): string {
    const url = new URL(`${this.baseUrl}/v1/listen`)
    url.searchParams.set('model', request.model || 'nova-3')
    url.searchParams.set('diarize_model', 'latest')
    url.searchParams.set('utterances', 'true')
    url.searchParams.set('smart_format', 'true')
    url.searchParams.set('mip_opt_out', 'true')
    if (request.language) {
      url.searchParams.set('language', request.language)
    }
    for (const term of (request.keyterms ?? []).slice(0, 30)) {
      const cleaned = term.trim()
      if (cleaned) url.searchParams.append('keyterm', cleaned)
    }
    return url.toString()
  }

  async transcribe(request: TranscriptionProviderRequest): Promise<TranscriptionProviderResult> {
    const listenUrl = this.buildListenUrl(request)

    // ReadableStream cannot be replayed on retry, so only Uint8Array retries upstream 5xx.
    const canReplayAudio = request.audio instanceof Uint8Array
    const maxRetries = canReplayAudio ? (this.retryOptions?.maxRetries ?? 2) : 0

    const { result, retried } = await withProviderRetry(
      async () => {
        const combined = combineAbortSignals(request.signal, this.timeoutMs)
        try {
          const init: RequestInit & { duplex?: 'half' } = {
            method: 'POST',
            headers: {
              Authorization: `Token ${this.apiKey}`,
              'Content-Type': request.contentType || 'video/mp4',
            },
            body: request.audio as BodyInit,
            signal: combined.signal,
          }
          if (!canReplayAudio) {
            init.duplex = 'half'
          }

          const response = await this.fetchImpl(listenUrl, init)
          if (!response.ok) {
            throw classifyUpstreamHttpStatus(response.status, 'deepgram')
          }

          const rawBody = await response.text()
          if (rawBody.length > MAX_TRANSCRIPT_RESPONSE_BYTES) {
            throw new KaviProviderError({
              kind: 'invalid_response',
              safeCode: 'deepgram_response_too_large',
              message: 'Deepgram response exceeded size bound.',
              retryable: false,
            })
          }

          let parsed: any
          try {
            parsed = JSON.parse(rawBody)
          } catch {
            throw new KaviProviderError({
              kind: 'invalid_response',
              safeCode: 'deepgram_invalid_json',
              message: 'Deepgram returned malformed JSON.',
              retryable: false,
            })
          }

          const alt = parsed?.results?.channels?.[0]?.alternatives?.[0]
          const transcriptText = typeof alt?.transcript === 'string' ? alt.transcript.trim() : ''
          const rawUtterances: any[] = Array.isArray(parsed?.results?.utterances)
            ? parsed.results.utterances
            : []

          const utterances: TranscriptUtterance[] = rawUtterances
            .filter((u) => typeof u?.transcript === 'string' && u.transcript.trim().length > 0)
            .map((u) => ({
              speaker: typeof u.speaker === 'number' && Number.isInteger(u.speaker) ? u.speaker : 0,
              startSeconds: typeof u.start === 'number' && Number.isFinite(u.start) ? u.start : 0,
              endSeconds: typeof u.end === 'number' && Number.isFinite(u.end) ? u.end : 0,
              confidence:
                typeof u.confidence === 'number' && Number.isFinite(u.confidence) ? u.confidence : 0,
              transcript: u.transcript.trim(),
            }))

          const finalTranscript =
            transcriptText || utterances.map((u) => u.transcript).join(' ').trim()

          if (!finalTranscript) {
            throw new KaviProviderError({
              kind: 'invalid_response',
              safeCode: 'deepgram_empty_transcript',
              message: 'Deepgram returned an empty transcript.',
              retryable: false,
            })
          }

          const speakers = new Set<number>()
          for (const u of utterances) speakers.add(u.speaker)
          if (speakers.size === 0 && Array.isArray(alt?.words)) {
            for (const w of alt.words) {
              if (typeof w?.speaker === 'number') speakers.add(w.speaker)
            }
          }

          const durationSeconds = Number(parsed?.metadata?.duration ?? 0)

          return {
            language:
              typeof parsed?.results?.channels?.[0]?.detected_language === 'string'
                ? parsed.results.channels[0].detected_language
                : request.language ?? 'en',
            transcript: finalTranscript,
            utterances,
            speakerCount: Math.max(1, speakers.size),
            durationSeconds:
              Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0,
            providerRequestId:
              typeof parsed?.metadata?.request_id === 'string'
                ? parsed.metadata.request_id
                : response.headers.get('dg-request-id'),
          }
        } catch (err) {
          if (err instanceof KaviProviderError) throw err
          if (combined.didTimeout()) {
            throw new KaviProviderError({
              kind: 'timeout',
              safeCode: 'deepgram_timeout',
              message: 'Deepgram transcription timed out.',
              retryable: false,
            })
          }
          if (err instanceof Error && err.name === 'AbortError') {
            throw new KaviProviderError({
              kind: 'aborted',
              safeCode: 'request_aborted',
              message: 'Deepgram transcription was cancelled.',
              retryable: false,
            })
          }
          const safeMsg = redactSecrets(
            err instanceof Error ? err.message : 'network_error',
            [this.apiKey],
          )
          throw new KaviProviderError({
            kind: 'transient_upstream',
            safeCode: 'deepgram_network_error',
            message: `Deepgram network error: ${safeMsg.slice(0, 120)}`,
            retryable: true,
          })
        } finally {
          combined.cleanup()
        }
      },
      { ...this.retryOptions, maxRetries, signal: request.signal },
    )

    return {
      provider: this.providerName,
      model: request.model || 'nova-3',
      language: result.language,
      transcript: result.transcript,
      utterances: result.utterances,
      speakerCount: result.speakerCount,
      durationSeconds: result.durationSeconds,
      retriedUpstream: retried,
      providerRequestId: result.providerRequestId,
    }
  }
}
