import { getApiUrl } from '@/config/api'
import { ApiRequestError, apiRequest, parseApiResponse } from '@/lib/api-request'
import { authenticatedApiFetch } from '@/lib/authenticated-fetch'
import type {
  KaviAccountSettings,
  KaviAvailabilityResponse,
  KaviDraftActionStatus,
  KaviFakeScenario,
  KaviFeature,
  KaviFeedbackCreateInput,
  KaviLatestDraftResponse,
  KaviRelatedEntityType,
  KaviSettingsPatch,
  KaviSseDoneEvent,
  KaviSseErrorEvent,
  KaviSseItemEvent,
  KaviSseStatusEvent,
  KaviStreamFeature,
  KaviSuggestionCardDraft,
} from './types'

const JSON_HEADERS = { 'Content-Type': 'application/json' }

export interface KaviStreamHandlers<TDraft = unknown, TItem = unknown> {
  onRequestId?: (requestId: string) => void
  onStatus?: (event: KaviSseStatusEvent) => void
  onItem?: (event: KaviSseItemEvent<TItem>) => void
  onDone?: (event: KaviSseDoneEvent<TDraft>) => void
  onError?: (event: KaviSseErrorEvent) => void
}

export async function fetchKaviAvailability(): Promise<KaviAvailabilityResponse> {
  const body = await apiRequest<{ data: KaviAvailabilityResponse }>(
    `${getApiUrl()}/kavi/availability`,
    "We couldn't check Kavi right now.",
    { cache: 'no-store' },
  )
  return body.data
}

export async function saveKaviSettings(
  patch: KaviSettingsPatch,
): Promise<KaviAccountSettings> {
  const body = await apiRequest<{ data: KaviAccountSettings }>(
    `${getApiUrl()}/kavi/settings`,
    "Couldn't save. Try again.",
    {
      method: 'PATCH',
      headers: JSON_HEADERS,
      body: JSON.stringify(patch),
    },
  )
  return body.data
}

export async function fetchLatestKaviDraft<TDraft = unknown>(params: {
  feature: KaviFeature
  relatedType: KaviRelatedEntityType
  relatedId: string
}): Promise<KaviLatestDraftResponse<TDraft>> {
  const qs = new URLSearchParams({
    feature: params.feature,
    related_type: params.relatedType,
    related_id: params.relatedId,
  })
  const body = await apiRequest<{ data: KaviLatestDraftResponse<TDraft> }>(
    `${getApiUrl()}/kavi/drafts/latest?${qs.toString()}`,
    "We couldn't load Kavi's draft right now.",
    { cache: 'no-store' },
  )
  return body.data
}

export async function updateKaviDraftStatus(
  draftId: string,
  status: KaviDraftActionStatus,
): Promise<{ id: string; status: KaviDraftActionStatus }> {
  const body = await apiRequest<{ data: { id: string; status: KaviDraftActionStatus } }>(
    `${getApiUrl()}/kavi/drafts/${encodeURIComponent(draftId)}/status`,
    "Couldn't update that draft.",
    {
      method: 'PATCH',
      headers: JSON_HEADERS,
      body: JSON.stringify({ status }),
    },
  )
  return body.data
}

export async function stopKaviRequest(
  requestId: string,
): Promise<{ id: string; status: 'cancelled' }> {
  const body = await apiRequest<{ data: { id: string; status: 'cancelled' } }>(
    `${getApiUrl()}/kavi/requests/${encodeURIComponent(requestId)}/cancel`,
    'Could not stop Kavi right now.',
    { method: 'POST' },
  )
  return body.data
}

export async function fetchKaviSuggestions(
  scope: 'dashboard' | 'student',
  studentId?: string,
): Promise<{ draft_id: string | null; cards: KaviSuggestionCardDraft[] }> {
  const qs = new URLSearchParams({ scope })
  if (studentId) qs.set('student_id', studentId)
  const body = await apiRequest<{
    data: { draft_id: string | null; cards: KaviSuggestionCardDraft[] }
  }>(`${getApiUrl()}/kavi/suggestions?${qs.toString()}`, "We couldn't load Kavi suggestions.", {
    cache: 'no-store',
  })
  return body.data
}

export async function refreshKaviSuggestions(
  params: {
    scope: 'dashboard' | 'student'
    student_id?: string
    course_id?: string
    max_cards?: number
    mode?: 'sync' | 'async'
  },
  fakeScenario?: KaviFakeScenario,
): Promise<
  | { status: 'queued' }
  | { status: 'ready'; draft_id: string | null; cards: KaviSuggestionCardDraft[] }
> {
  const headers: Record<string, string> = { ...JSON_HEADERS }
  if (fakeScenario) headers['X-Kavi-Fake-Scenario'] = fakeScenario

  const body = await apiRequest<{
    data:
      | { status: 'queued' }
      | { status: 'ready'; draft_id: string | null; cards: KaviSuggestionCardDraft[] }
  }>(`${getApiUrl()}/kavi/suggestions/refresh`, "Kavi couldn't refresh suggestions right now.", {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  })
  return body.data
}

export async function submitKaviFeedback(
  input: KaviFeedbackCreateInput,
): Promise<{ id: string }> {
  const body = await apiRequest<{ data: { id: string } }>(
    `${getApiUrl()}/kavi/feedback`,
    "Couldn't send feedback right now.",
    {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(input),
    },
  )
  return body.data
}

export async function streamKaviFeature<TDraft = unknown, TItem = unknown>(params: {
  feature: KaviStreamFeature
  body: Record<string, unknown>
  signal?: AbortSignal
  fakeScenario?: KaviFakeScenario
  handlers: KaviStreamHandlers<TDraft, TItem>
}): Promise<void> {
  const headers: Record<string, string> = { ...JSON_HEADERS }
  if (params.fakeScenario) {
    headers['X-Kavi-Fake-Scenario'] = params.fakeScenario
  }

  let response: Response
  try {
    response = await authenticatedApiFetch(
      `${getApiUrl()}/kavi/${encodeURIComponent(params.feature)}/stream`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(params.body),
        signal: params.signal,
      },
    )
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err
    }
    throw new ApiRequestError(0, 'Kavi could not start drafting right now.')
  }

  if (!response.ok) {
    await parseApiResponse(response, 'Kavi could not start drafting right now.')
    return
  }

  let emittedRequestId: string | null = response.headers.get('X-Kavi-Request-Id')
  if (emittedRequestId) {
    params.handlers.onRequestId?.(emittedRequestId)
  }

  if (!response.body) return
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  const processBlock = (block: string) => {
    const trimmed = block.trim()
    if (!trimmed) return

    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim())
      }
    }
    if (dataLines.length === 0) return

    const payload = JSON.parse(dataLines.join('\n')) as Record<string, any>
    if (eventName === 'status') {
      if (typeof payload.request_id === 'string' && payload.request_id !== emittedRequestId) {
        emittedRequestId = payload.request_id
        params.handlers.onRequestId?.(emittedRequestId)
      }
      params.handlers.onStatus?.(payload as KaviSseStatusEvent)
    } else if (eventName === 'item') {
      params.handlers.onItem?.(payload as KaviSseItemEvent<TItem>)
    } else if (eventName === 'done') {
      params.handlers.onDone?.(payload as KaviSseDoneEvent<TDraft>)
    } else if (eventName === 'error') {
      params.handlers.onError?.(payload as KaviSseErrorEvent)
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const parts = buffer.split(/\r?\n\r?\n/)
      buffer = parts.pop() ?? ''
      for (const part of parts) {
        processBlock(part)
      }
    }
    if (buffer.trim()) {
      processBlock(buffer)
    }
  } finally {
    reader.releaseLock()
  }
}

const REASON_CODE_COPY: Record<string, string> = {
  prompt_too_short: 'Add a bit more detail about what you want to teach first.',
  no_untouched_modules:
    'Every module in this plan is already in use or edited, so Kavi left them as they are.',
  all_topics_lack_detail:
    'Add an objective or a fuller topic name first so Kavi has enough to work from.',
  topics_lack_detail:
    'Add an objective or a fuller topic name first so Kavi has enough to work from.',
  attempt_not_finished: 'Wait until the student finishes this starting check first.',
  no_actionable_topics: 'There are no topics needing an order right now.',
  no_topics_need_teaching: 'There are no topics needing an order right now.',
  lesson_topic_too_thin: 'Add a topic or a short note about this lesson first.',
  no_lesson_context: 'Add a lesson topic or complete a summary first so Kavi has something to build on.',
  no_summary_or_topic_context: 'Kavi needs a bit more to go on. Say what the homework should cover, or add topics to the course plan.',
  empty_lesson_notes: 'Add a sentence or two to your lesson notes first.',
  lesson_notes_too_short: 'Add a sentence or two to your lesson notes first.',
  empty_submission: "The student didn't hand in text or a file for Kavi to read.",
  unsupported_attachment: 'Kavi can only read images or typed answers right now.',
  unreadable_work: "This photo wasn't clear enough to read. You can write your feedback directly.",
  fewer_than_two_summaries: 'Ask Kavi opens after at least 2 completed lesson summaries.',
  insufficient_teaching_history: 'Not enough completed lessons yet to suggest next steps.',
}

export function mapKaviErrorMessage(
  error: unknown,
  fallback = "Kavi couldn't draft this right now. Everything you wrote is safe.",
): string {
  if (error instanceof ApiRequestError) {
    if (error.code === 'KAVI_STREAM_IN_PROGRESS') {
      return 'Kavi is already drafting this — wait for it to finish or press Stop.'
    }
    if (error.status > 0 && error.status < 500) {
      return error.message
    }
    return fallback
  }

  if (error && typeof error === 'object' && 'kind' in error) {
    const ev = error as KaviSseErrorEvent
    if (ev.kind === 'not_enough' && ev.reason_code && REASON_CODE_COPY[ev.reason_code]) {
      return REASON_CODE_COPY[ev.reason_code]
    }
    if (ev.kind === 'rate_limited') {
      return 'Kavi is busy right now. Please try again in a moment.'
    }
    if (ev.kind === 'not_available') {
      return 'Kavi is turned off for this feature right now.'
    }
    if (ev.kind === 'conflict') {
      return 'Kavi is already drafting this — wait for it to finish or press Stop.'
    }
    if (ev.error && ev.error.trim().length > 0) {
      return ev.error
    }
  }

  return fallback
}
