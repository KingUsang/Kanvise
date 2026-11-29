import { KaviProviderError } from './types'

export interface RetryOptions {
  /** Maximum additional attempts after attempt 1 (DM-22: 2 retries on 5xx) */
  readonly maxRetries?: number
  readonly baseDelayMs?: number
  readonly maxDelayMs?: number
  readonly random?: () => number
  readonly signal?: AbortSignal
}

/**
 * Bounded exponential backoff with jitter (Standard 08).
 * Guarantees delay in `[base/2, maxDelayMs]`.
 */
export function computeBackoffDelayMs(
  attemptIndex: number,
  options: { baseDelayMs?: number; maxDelayMs?: number; random?: () => number } = {},
): number {
  const base = options.baseDelayMs ?? 300
  const max = options.maxDelayMs ?? 3_000
  const rng = options.random ?? Math.random
  const ceiling = Math.min(max, base * 2 ** Math.max(0, attemptIndex))
  const half = Math.floor(ceiling / 2)
  return half + Math.floor(rng() * (ceiling - half + 1))
}

export function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      new KaviProviderError({
        kind: 'aborted',
        safeCode: 'request_aborted',
        message: 'Provider call was cancelled.',
        retryable: false,
      }),
    )
  }
  if (ms <= 0) return Promise.resolve()

  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(
        new KaviProviderError({
          kind: 'aborted',
          safeCode: 'request_aborted',
          message: 'Provider call was cancelled.',
          retryable: false,
        }),
      )
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export function combineAbortSignals(
  callerSignal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; didTimeout: () => boolean; cleanup: () => void } {
  const controller = new AbortController()
  let timedOut = false

  const onCallerAbort = () => controller.abort()
  if (callerSignal) {
    if (callerSignal.aborted) {
      controller.abort()
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true })
    }
  }

  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const cleanup = () => {
    clearTimeout(timer)
    callerSignal?.removeEventListener('abort', onCallerAbort)
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup,
  }
}

/**
 * Classifies HTTP upstream status codes per Standard 08 & DM-22:
 * - 429 is NOT retried at once (quota/rate window).
 * - 500, 502, 503, 504, 529 are transient and retryable.
 * - 4xx errors are permanent and non-retryable.
 */
export function classifyUpstreamHttpStatus(status: number, providerLabel: string): KaviProviderError {
  if (status === 429) {
    return new KaviProviderError({
      kind: 'rate_limited',
      safeCode: `${providerLabel}_rate_limited`,
      message: `${providerLabel} rate limit reached.`,
      retryable: false,
      httpStatus: status,
    })
  }
  if (status === 500 || status === 502 || status === 503 || status === 504 || status === 529) {
    return new KaviProviderError({
      kind: 'transient_upstream',
      safeCode: `${providerLabel}_upstream_${status}`,
      message: `${providerLabel} temporary upstream failure (${status}).`,
      retryable: true,
      httpStatus: status,
    })
  }
  return new KaviProviderError({
    kind: 'permanent_upstream',
    safeCode: `${providerLabel}_http_${status}`,
    message: `${providerLabel} rejected request (${status}).`,
    retryable: false,
    httpStatus: status,
  })
}

export async function withProviderRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {},
): Promise<{ result: T; retried: boolean }> {
  const maxRetries = options.maxRetries ?? 2
  let attempt = 0

  while (true) {
    if (options.signal?.aborted) {
      throw new KaviProviderError({
        kind: 'aborted',
        safeCode: 'request_aborted',
        message: 'Provider call was cancelled.',
        retryable: false,
      })
    }

    try {
      const result = await operation(attempt)
      return { result, retried: attempt > 0 }
    } catch (err) {
      if (
        !(err instanceof KaviProviderError) ||
        !err.retryable ||
        attempt >= maxRetries ||
        options.signal?.aborted
      ) {
        throw err
      }
      const delay = computeBackoffDelayMs(attempt, {
        baseDelayMs: options.baseDelayMs,
        maxDelayMs: options.maxDelayMs,
        random: options.random,
      })
      await sleepWithAbort(delay, options.signal)
      attempt += 1
    }
  }
}
