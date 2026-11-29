import type { KaviFeature } from '../contracts'

export type SupportedVisionMediaType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/gif'

export interface KaviVisionImage {
  readonly mediaType: SupportedVisionMediaType
  /** Raw base64 payload (no `data:image/...;base64,` prefix) */
  readonly base64Data: string
}

export type FakeScenario =
  | 'happy'
  | 'retry_once'
  | 'couldnt_generate'
  | 'unreadable_work'
  | 'slow'
  | 'rate_limited'

export interface WritingProviderRequest {
  readonly feature: KaviFeature
  readonly model: string
  readonly systemPrompt: string
  readonly userPrompt: string
  readonly images?: readonly KaviVisionImage[]
  readonly jsonSchema: Record<string, unknown>
  readonly maxOutputTokens?: number
  readonly temperature?: number
  readonly signal?: AbortSignal
  /** Test/dev fault injection only honored by FakeWritingProvider */
  readonly fakeScenario?: FakeScenario
  /** Hints passed to FakeWritingProvider so generated IDs match test fixtures */
  readonly fixtureHints?: Readonly<Record<string, unknown>>
}

export interface WritingProviderResult {
  readonly provider: string
  readonly model: string
  readonly rawText: string
  readonly inputTokens: number
  readonly outputTokens: number
  readonly retriedUpstream: boolean
  readonly providerRequestId?: string | null
}

export interface WritingProvider {
  readonly providerName: string
  generateStructured(request: WritingProviderRequest): Promise<WritingProviderResult>
  streamStructured(
    request: WritingProviderRequest,
    onTextDelta?: (delta: string) => void,
  ): Promise<WritingProviderResult>
}

export interface TranscriptUtterance {
  readonly speaker: number
  readonly startSeconds: number
  readonly endSeconds: number
  readonly confidence: number
  readonly transcript: string
}

export interface TranscriptionProviderRequest {
  readonly audio: Uint8Array | ReadableStream<Uint8Array>
  readonly contentType: string
  readonly model: string
  readonly language?: string
  readonly keyterms?: readonly string[]
  readonly signal?: AbortSignal
  readonly fakeScenario?: FakeScenario
}

export interface TranscriptionProviderResult {
  readonly provider: string
  readonly model: string
  readonly language: string
  readonly transcript: string
  readonly utterances: readonly TranscriptUtterance[]
  readonly speakerCount: number
  readonly durationSeconds: number
  readonly retriedUpstream: boolean
  readonly providerRequestId?: string | null
}

export interface TranscriptionProvider {
  readonly providerName: string
  transcribe(request: TranscriptionProviderRequest): Promise<TranscriptionProviderResult>
}

export type KaviProviderErrorKind =
  | 'rate_limited'
  | 'timeout'
  | 'aborted'
  | 'transient_upstream'
  | 'permanent_upstream'
  | 'invalid_response'

export class KaviProviderError extends Error {
  readonly kind: KaviProviderErrorKind
  readonly retryable: boolean
  readonly safeCode: string
  readonly httpStatus?: number

  constructor(params: {
    kind: KaviProviderErrorKind
    safeCode: string
    message: string
    retryable: boolean
    httpStatus?: number
  }) {
    super(params.message)
    this.name = 'KaviProviderError'
    this.kind = params.kind
    this.safeCode = params.safeCode
    this.retryable = params.retryable
    this.httpStatus = params.httpStatus
  }
}

const MAX_VISION_IMAGE_BYTES = 10 * 1024 * 1024

/**
 * Verifies that base64 image bytes match the declared media_type via magic bytes,
 * preventing Anthropic 400 media-mismatch errors and disguised non-image payloads.
 */
export function detectVisionMediaTypeFromBase64(base64Data: string): SupportedVisionMediaType | null {
  const bytes = Buffer.from(base64Data, 'base64')
  if (bytes.length < 12 || bytes.length > MAX_VISION_IMAGE_BYTES) return null

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif'
  }
  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }

  return null
}

export function assertValidVisionImages(images: readonly KaviVisionImage[] | undefined): void {
  if (!images || images.length === 0) return
  if (images.length > 10) {
    throw new KaviProviderError({
      kind: 'permanent_upstream',
      safeCode: 'too_many_images',
      message: 'At most 10 images may be attached to a Kavi request.',
      retryable: false,
    })
  }
  for (const img of images) {
    const detected = detectVisionMediaTypeFromBase64(img.base64Data)
    if (!detected || detected !== img.mediaType) {
      throw new KaviProviderError({
        kind: 'permanent_upstream',
        safeCode: 'invalid_image_signature',
        message: 'Attached image signature does not match declared media type or exceeds size limit.',
        retryable: false,
      })
    }
  }
}
