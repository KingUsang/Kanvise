import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mapApiError, requestIdMiddleware } from '../lib/api-contract'
import { loadKaviConfig } from '../kavi/config'
import { FakeWritingProvider } from '../kavi/providers/fake'
import { KaviAccessError, KaviService } from '../kavi/service'
import { InMemoryKaviStore } from '../kavi/store'

const authState = vi.hoisted(() => ({
  user: { id: '11111111-1111-4111-8111-111111111111', role: 'admin' } as any,
  account: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    membershipId: 'm-1',
    role: 'admin',
  } as any,
}))

vi.mock('../lib/supabase', () => ({
  supabase: {},
}))

vi.mock('../middleware/auth', async () => {
  const actual = await vi.importActual<typeof import('../middleware/auth')>('../middleware/auth')
  return {
    ...actual,
    jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
    profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => {
      c.set('user', authState.user)
      await next()
    },
    accountContextMiddleware: async (c: any, next: () => Promise<void>) => {
      c.set('account', authState.account)
      await next()
    },
  }
})

import { createKaviRouter } from './kavi'

const COURSE_ID = '22222222-2222-4222-8222-222222222222'
const HOMEWORK_ID = '33333333-3333-4333-8333-333333333333'
const SUBMISSION_ID = '44444444-4444-4444-8444-444444444444'

function parseSseFrames(rawSse: string): Array<{ event: string; data: any }> {
  return rawSse
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      let event = 'message'
      const dataLines: string[] = []
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
      }
      return {
        event,
        data: dataLines.length > 0 ? JSON.parse(dataLines.join('\n')) : null,
      }
    })
}

describe('/kavi Hono routes', () => {
  let store: InMemoryKaviStore
  let fakeWriter: FakeWritingProvider
  let service: KaviService
  let app: Hono

  beforeEach(() => {
    authState.user = { id: '11111111-1111-4111-8111-111111111111', role: 'admin' }
    authState.account = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      membershipId: 'm-1',
      role: 'admin',
    }
    store = new InMemoryKaviStore()
    fakeWriter = new FakeWritingProvider({ tickMs: 2 })
    service = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test', KAVI_FAKE_TICK_MS: '2' }),
      store,
      writingProvider: fakeWriter,
    })

    app = new Hono()
    app.use('/*', requestIdMiddleware)
    app.onError(mapApiError)
    app.route('/kavi', createKaviRouter(service))
  })

  it('denies student (learner) memberships on every Kavi route with 403 INSUFFICIENT_ROLE', async () => {
    authState.account.role = 'learner'
    const res = await app.request('/kavi/availability')
    expect(res.status).toBe(403)
    expect(await res.json()).toMatchObject({ code: 'INSUFFICIENT_ROLE' })

    const streamRes = await app.request('/kavi/course_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_ID,
        prompt: 'SS2 Mathematics covering quadratic equations and graphs',
      }),
    })
    expect(streamRes.status).toBe(403)
  })

  it('allows tutors to read availability and stream drafts, while restricting PATCH /settings to admins', async () => {
    authState.account.role = 'tutor'
    const avail = await app.request('/kavi/availability')
    expect(avail.status).toBe(200)
    expect((await avail.json()).data).toMatchObject({
      configured: true,
      can_manage_settings: false,
      features: {
        course_plan: true,
        homework_feedback: true,
        suggestion_cards: true,
      },
      settings: { writing_style: 'structured', language: 'en-GB' },
    })

    const tutorPatch = await app.request('/kavi/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ writing_style: 'concise' }),
    })
    expect(tutorPatch.status).toBe(403)

    authState.account.role = 'admin'
    const adminPatch = await app.request('/kavi/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        writing_style: 'concise',
        level_scheme: 'jss_ss',
        read_handed_in_work: false,
      }),
    })
    expect(adminPatch.status).toBe(200)
    expect((await adminPatch.json()).data).toMatchObject({
      writing_style: 'concise',
      level_scheme: 'jss_ss',
      read_handed_in_work: false,
    })

    const availAfter = await app.request('/kavi/availability')
    expect((await availAfter.json()).data).toMatchObject({
      can_manage_settings: true,
      features: {
        course_plan: true,
        homework_feedback: false,
      },
    })
  })

  it('streams validated course_plan items, persists kavi_drafts for reload recovery, and records versioned feedback', async () => {
    const streamRes = await app.request('/kavi/course_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_ID,
        prompt: 'SS2 Mathematics covering simultaneous linear equations and quadratic factorising.',
      }),
    })

    expect(streamRes.status).toBe(200)
    expect(streamRes.headers.get('content-type')).toContain('text/event-stream')
    expect(streamRes.headers.get('x-accel-buffering')).toBe('no')
    const headerRequestId = streamRes.headers.get('x-kavi-request-id')
    expect(headerRequestId).toBeTruthy()

    const frames = parseSseFrames(await streamRes.text())
    expect(frames[0]).toMatchObject({
      event: 'status',
      data: { request_id: headerRequestId, feature: 'course_plan', state: 'preparing' },
    })
    const itemFrames = frames.filter((f) => f.event === 'item')
    expect(itemFrames.length).toBeGreaterThanOrEqual(2)
    expect(itemFrames[0].data.item_kind).toBe('module')

    const doneFrame = frames.find((f) => f.event === 'done')
    expect(doneFrame).toBeDefined()
    const draftId = doneFrame!.data.draft_id as string

    // Reload recovery returns the saved ready draft without calling the model again
    const callCountAfterStream = fakeWriter.recordedCalls.length
    const latestRes = await app.request(
      `/kavi/drafts/latest?feature=course_plan&related_type=course&related_id=${COURSE_ID}`,
    )
    expect(latestRes.status).toBe(200)
    const latestBody = await latestRes.json()
    expect(latestBody.data.in_progress).toBe(false)
    expect(latestBody.data.draft.id).toBe(draftId)
    expect(latestBody.data.draft.draft).toEqual(latestBody.data.draft.output)
    expect(latestBody.data.draft.school_id).toBeUndefined()
    expect(latestBody.data.draft.used_by).toBeUndefined()
    expect(fakeWriter.recordedCalls).toHaveLength(callCountAfterStream)

    // Record thumbs-down feedback with reason chip -> linked to template version
    const fbRes = await app.request('/kavi/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        draft_id: draftId,
        feature: 'course_plan',
        rating: 'down',
        reason_chip: 'wrong_level',
        text: 'Needs slightly gentler bridge before quadratic graphs.',
      }),
    })
    expect(fbRes.status).toBe(201)
    const savedFb = await store.listFeedback(authState.account.id)
    expect(savedFb).toHaveLength(1)
    expect(savedFb[0]).toMatchObject({
      draft_id: draftId,
      template_id: 'course_plan',
      template_version: 1,
      rating: 'down',
      reason_chip: 'wrong_level',
    })

    // Mark draft as used
    const patchDraft = await app.request(`/kavi/drafts/${draftId}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'used' }),
    })
    expect(patchDraft.status).toBe(200)
  })

  it('returns not_enough for short prompts ($0 cost) and unreadable homework photos', async () => {
    const shortRes = await app.request('/kavi/course_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_ID,
        prompt: 'Algebra',
      }),
    })
    const shortFrames = parseSseFrames(await shortRes.text())
    const errFrame = shortFrames.find((f) => f.event === 'error')
    expect(errFrame?.data).toMatchObject({
      code: 'KAVI_NOT_ENOUGH',
      kind: 'not_enough',
      reason_code: 'prompt_too_short',
    })
    expect(fakeWriter.recordedCalls).toHaveLength(0)

    // Unreadable homework photo maps to not_enough (unreadable_work)
    const blurryRes = await app.request('/kavi/homework_feedback/stream', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Kavi-Fake-Scenario': 'unreadable_work',
      },
      body: JSON.stringify({
        homework_id: HOMEWORK_ID,
        submission_id: SUBMISSION_ID,
      }),
    })
    const blurryFrames = parseSseFrames(await blurryRes.text())
    const blurryErr = blurryFrames.find((f) => f.event === 'error')
    expect(blurryErr?.data).toMatchObject({
      code: 'KAVI_NOT_ENOUGH',
      kind: 'not_enough',
      reason_code: 'unreadable_work',
    })
  })

  it('enforces 1 active stream per person per feature (409) and cancels cleanly on Stop', async () => {
    const slowStreamPromise = app.request('/kavi/lesson_plan/stream', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Kavi-Fake-Scenario': 'slow',
      },
      body: JSON.stringify({
        lesson_id: COURSE_ID,
        extra_context: 'Simultaneous equations by elimination and substitution',
      }),
    })

    const firstRes = await slowStreamPromise
    expect(firstRes.status).toBe(200)
    const reader = firstRes.body!.getReader()
    const firstChunk = await reader.read()
    const initialFrames = parseSseFrames(new TextDecoder().decode(firstChunk.value))
    const requestId = initialFrames[0].data.request_id as string

    // Starting a second stream for the same feature while running returns 409
    const duplicateRes = await app.request('/kavi/lesson_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        lesson_id: COURSE_ID,
        extra_context: 'Duplicate call',
      }),
    })
    expect(duplicateRes.status).toBe(409)
    expect(await duplicateRes.json()).toMatchObject({ code: 'KAVI_STREAM_IN_PROGRESS' })

    // Reload recovery during an active stream reports in_progress + active_request_id
    const midLatest = await app.request(
      `/kavi/drafts/latest?feature=lesson_plan&related_type=lesson&related_id=${COURSE_ID}`,
    )
    expect(midLatest.status).toBe(200)
    expect((await midLatest.json()).data).toMatchObject({
      in_progress: true,
      active_request_id: requestId,
    })

    // Explicit Stop cancels the running stream immediately
    const cancelRes = await app.request(`/kavi/requests/${requestId}/cancel`, {
      method: 'POST',
    })
    expect(cancelRes.status).toBe(200)
    expect((await cancelRes.json()).data).toEqual({ id: requestId, status: 'cancelled' })

    await reader.cancel().catch(() => {})
    const savedReq = await store.getRequest(authState.account.id, requestId)
    expect(savedReq?.status).toBe('cancelled')
  })

  it('blocks unassigned tutors on drafts/latest, drafts/:id/status, feedback, and another user’s stored request cancel with 403 FORBIDDEN', async () => {
    const ASSIGNED_TUTOR_ID = '55555555-5555-4555-8555-555555555555'
    const UNASSIGNED_TUTOR_ID = '66666666-6666-4666-8666-666666666666'
    const OTHER_COURSE_ID = '77777777-7777-4777-8777-777777777777'

    const authStore = new InMemoryKaviStore()
    const authService = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test', KAVI_FAKE_TICK_MS: '2' }),
      store: authStore,
      writingProvider: new FakeWritingProvider({ tickMs: 2 }),
      authorizeRelatedResource: async ({ actor, relatedType, relatedId }) => {
        if (
          actor.role === 'tutor' &&
          actor.personId !== ASSIGNED_TUTOR_ID &&
          relatedType === 'course' &&
          relatedId === OTHER_COURSE_ID
        ) {
          throw new KaviAccessError(403, 'FORBIDDEN', 'You can only access courses you teach.')
        }
      },
    })

    const authApp = new Hono()
    authApp.use('/*', requestIdMiddleware)
    authApp.onError(mapApiError)
    authApp.route('/kavi', createKaviRouter(authService))

    const req = await authStore.createRequest({
      school_id: authState.account.id,
      requested_by: ASSIGNED_TUTOR_ID,
      feature: 'course_plan',
      route_kind: 'stream',
      read_lesson_notes: false,
      template_id: 'course_plan',
      template_version: 1,
      provider: 'fake',
      model: 'claude-haiku-5-5',
      related_type: 'course',
      related_id: OTHER_COURSE_ID,
      status: 'running',
      price_table_date: '2026-11-29',
    })

    const draft = await authStore.createDraft({
      school_id: authState.account.id,
      request_id: req.id,
      feature: 'course_plan',
      related_type: 'course',
      related_id: OTHER_COURSE_ID,
      output: { modules: [] },
      status: 'ready',
    })

    // Unassigned tutor is blocked on all three draft/feedback endpoints + stored cancel
    authState.user = { id: UNASSIGNED_TUTOR_ID, role: 'tutor' }
    authState.account = { ...authState.account, role: 'tutor' }

    const latestDenied = await authApp.request(
      `/kavi/drafts/latest?feature=course_plan&related_type=course&related_id=${OTHER_COURSE_ID}`,
    )
    expect(latestDenied.status).toBe(403)
    expect(await latestDenied.json()).toMatchObject({ code: 'FORBIDDEN' })

    const patchDenied = await authApp.request(`/kavi/drafts/${draft.id}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'discarded' }),
    })
    expect(patchDenied.status).toBe(403)
    expect((await authStore.getDraft(authState.account.id, draft.id))?.status).toBe('ready')

    const feedbackDenied = await authApp.request('/kavi/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        draft_id: draft.id,
        feature: 'course_plan',
        rating: 'down',
        reason_chip: 'wrong_level',
      }),
    })
    expect(feedbackDenied.status).toBe(403)
    expect(await authStore.listFeedback(authState.account.id)).toHaveLength(0)

    const cancelDenied = await authApp.request(`/kavi/requests/${req.id}/cancel`, {
      method: 'POST',
    })
    expect(cancelDenied.status).toBe(403)
    expect((await authStore.getRequest(authState.account.id, req.id))?.status).toBe('running')

    // Assigned tutor (and owner of the stored request) succeeds
    authState.user = { id: ASSIGNED_TUTOR_ID, role: 'tutor' }

    const latestAllowed = await authApp.request(
      `/kavi/drafts/latest?feature=course_plan&related_type=course&related_id=${OTHER_COURSE_ID}`,
    )
    expect(latestAllowed.status).toBe(200)
    expect((await latestAllowed.json()).data.draft.id).toBe(draft.id)

    const feedbackAllowed = await authApp.request('/kavi/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        draft_id: draft.id,
        feature: 'course_plan',
        rating: 'up',
      }),
    })
    expect(feedbackAllowed.status).toBe(201)

    const patchAllowed = await authApp.request(`/kavi/drafts/${draft.id}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'used' }),
    })
    expect(patchAllowed.status).toBe(200)
    expect((await authStore.getDraft(authState.account.id, draft.id))?.status).toBe('used')

    const cancelAllowed = await authApp.request(`/kavi/requests/${req.id}/cancel`, {
      method: 'POST',
    })
    expect(cancelAllowed.status).toBe(200)
    expect((await authStore.getRequest(authState.account.id, req.id))?.status).toBe('cancelled')
  })
})
