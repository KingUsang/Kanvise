import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authenticatedApiFetch: vi.fn(),
}))

vi.mock('@/lib/authenticated-fetch', () => ({
  authenticatedApiFetch: mocks.authenticatedApiFetch,
}))

vi.mock('@/config/api', () => ({
  getApiUrl: () => 'https://api.kanvise.test',
}))

import { ApiRequestError } from '@/lib/api-request'
import {
  fetchKaviAvailability,
  mapKaviErrorMessage,
  saveKaviSettings,
  stopKaviRequest,
  streamKaviFeature,
  submitKaviFeedback,
} from './api'

function makeSseStream(chunks: string[]) {
  const encoder = new TextEncoder()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    },
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Kavi web API client', () => {
  it('fetches availability, updates settings, stops requests, and submits feedback', async () => {
    mocks.authenticatedApiFetch
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { configured: true } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { writing_style: 'concise' } }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: 'req-1', status: 'cancelled' } }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ data: { id: 'fb-1' } }), { status: 201 }),
      )

    const avail = await fetchKaviAvailability()
    expect(avail.configured).toBe(true)

    const updated = await saveKaviSettings({ writing_style: 'concise' })
    expect(updated.writing_style).toBe('concise')

    const stopped = await stopKaviRequest('req-1')
    expect(stopped.status).toBe('cancelled')

    const fb = await submitKaviFeedback({
      draft_id: 'draft-1',
      feature: 'course_plan',
      rating: 'up',
    })
    expect(fb.id).toBe('fb-1')
  })

  it('streams SSE frames, exposes X-Kavi-Request-Id, and clears items on retry', async () => {
    const sseBody = makeSseStream([
      'event: status\ndata: {"request_id":"req-1","feature":"course_plan","state":"preparing","clear_items":false}\n\n',
      'event: item\ndata: {"request_id":"req-1","feature":"course_plan","index":0,"item_kind":"module","item":{"title":"Old"}}\n\n',
      'event: status\ndata: {"request_id":"req-1","feature":"course_plan","state":"retrying","clear_items":true}\n\n',
      'event: item\ndata: {"request_id":"req-1","feature":"course_plan","index":0,"item_kind":"module","item":{"title":"Fixed"}}\n\n',
      'event: done\ndata: {"request_id":"req-1","draft_id":"draft-1","feature":"course_plan","model":"claude-haiku-5-5","draft":{"modules":[{"title":"Fixed"}]}}\n\n',
    ])

    mocks.authenticatedApiFetch.mockResolvedValueOnce(
      new Response(sseBody, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream',
          'X-Kavi-Request-Id': 'req-1',
        },
      }),
    )

    const events: string[] = []
    let items: Array<{ title: string }> = []
    let doneDraftId: string | null = null

    await streamKaviFeature<{ modules: Array<{ title: string }> }, { title: string }>({
      feature: 'course_plan',
      body: { course_id: 'course-1', prompt: 'Teach quadratic equations clearly' },
      fakeScenario: 'retry_once',
      handlers: {
        onRequestId: (id) => events.push(`id:${id}`),
        onStatus: (ev) => {
          events.push(`status:${ev.state}`)
          if (ev.clear_items) items = []
        },
        onItem: (ev) => {
          items.push(ev.item)
          events.push(`item:${ev.item.title}`)
        },
        onDone: (ev) => {
          doneDraftId = ev.draft_id
          events.push(`done:${ev.draft_id}`)
        },
      },
    })

    expect(events).toEqual([
      'id:req-1',
      'status:preparing',
      'item:Old',
      'status:retrying',
      'item:Fixed',
      'done:draft-1',
    ])
    expect(items).toEqual([{ title: 'Fixed' }])
    expect(doneDraftId).toBe('draft-1')
  })

  it('throws typed ApiRequestError on pre-stream 409 KAVI_STREAM_IN_PROGRESS and maps error copy', async () => {
    mocks.authenticatedApiFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: 'Kavi is already drafting this for you.',
          code: 'KAVI_STREAM_IN_PROGRESS',
        }),
        { status: 409 },
      ),
    )

    let caught: unknown
    try {
      await streamKaviFeature({
        feature: 'lesson_plan',
        body: { lesson_id: 'lesson-1' },
        handlers: {},
      })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ApiRequestError)
    expect(mapKaviErrorMessage(caught)).toBe(
      'Kavi is already drafting this — wait for it to finish or press Stop.',
    )
    expect(
      mapKaviErrorMessage({
        request_id: 'r-1',
        code: 'KAVI_NOT_ENOUGH',
        kind: 'not_enough',
        reason_code: 'lesson_notes_too_short',
        error: 'Not enough context.',
        retryable: false,
      }),
    ).toBe('Add a sentence or two to your lesson notes first.')
  })
})
