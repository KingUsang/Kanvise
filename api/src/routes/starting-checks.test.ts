import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { createMemoryDb } from '../test/memory-db'

const ACCOUNT = 'account-1'
const CHECK = '10000000-0000-4000-8000-000000000001'
const ATTEMPT = '20000000-0000-4000-8000-000000000001'
const QUESTION = '30000000-0000-4000-8000-000000000001'
const STUDENT = '40000000-0000-4000-8000-000000000001'
const token = 'step-eight-test-token'
const tokenHash = createHash('sha256').update(token).digest('hex')

const mocks = vi.hoisted(() => ({
  db: null as any,
  user: { id: '50000000-0000-4000-8000-000000000001' } as any,
  account: { id: 'account-1', role: 'admin' } as any,
}))

vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) },
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => { await next() },
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', mocks.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', mocks.account); await next() },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account')?.role)) return c.json({ error: 'Insufficient role', code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
}))
vi.mock('../middleware/account-projection', () => ({
  accountUserProjection: async (c: any, next: () => Promise<void>) => {
    c.set('user', { ...mocks.user, school_id: ACCOUNT, role: mocks.account.role })
    await next()
  },
}))
vi.mock('../lib/course-management-access', () => ({ tutorCanManageCourse: async () => ({ allowed: true }) }))
vi.mock('../lib/student-course-access', () => ({ studentHasCourseAccess: async () => true }))

import { publicStartingChecksRouter, startingCheckMessage, startingCheckWhatsAppUrl, startingChecksRouter } from './starting-checks'

function seed(over: Record<string, any[]> = {}) {
  return createMemoryDb({
    starting_checks: [{ id: CHECK, school_id: ACCOUNT, course_id: '50000000-0000-4000-8000-000000000001', status: 'sent', length: 'quick' }],
    starting_check_attempts: [{ id: ATTEMPT, school_id: ACCOUNT, check_id: CHECK, student_id: STUDENT, token_hash: tokenHash, token_expires_at: '2099-01-01T00:00:00.000Z', revoked_at: null, finished_at: null, current_position: 0, open_count: 0 }],
    plan_topics: [{ id: '60000000-0000-4000-8000-000000000001', school_id: ACCOUNT, course_id: '50000000-0000-4000-8000-000000000001' }],
    starting_check_questions: [{ id: QUESTION, school_id: ACCOUNT, check_id: CHECK, topic_id: '60000000-0000-4000-8000-000000000001', position: 1, body: 'Which feels familiar?', options: ['A', 'B', 'C', 'D'], correct_option: 1 }],
    starting_check_answers: [],
    ...over,
  })
}

async function request(router: any, path: string, init?: { method?: string; body?: unknown }) {
  const response = await router.request(path, {
    method: init?.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? JSON.parse(text) as any : null }
}

beforeEach(() => { mocks.db = seed() })

describe('public Starting Check boundary', () => {
  it('returns a scoped attempt without exposing the answer key', async () => {
    const result = await request(publicStartingChecksRouter, `/${token}`)
    expect(result.status).toBe(200)
    expect(result.body.data.questions[0]).toEqual(expect.objectContaining({ id: QUESTION, options: ['A', 'B', 'C', 'D', 'Not sure'] }))
    expect(result.body.data.questions[0]).not.toHaveProperty('correct_option')
    expect(result.body.data.attempt_id).toBe(ATTEMPT)
  })

  it('rejects expired or revoked personal links without disclosing the check', async () => {
    mocks.db = seed({ starting_check_attempts: [{ id: ATTEMPT, school_id: ACCOUNT, check_id: CHECK, student_id: STUDENT, token_hash: tokenHash, token_expires_at: '2020-01-01T00:00:00.000Z', revoked_at: null, finished_at: null }] })
    const result = await request(publicStartingChecksRouter, `/${token}`)
    expect(result.status).toBe(410)
    expect(result.body).toEqual(expect.objectContaining({ code: 'LINK_EXPIRED' }))
    expect(result.body.error).not.toContain(CHECK)
  })

  it('uses the attempt token as the only public credential for answer and finish RPCs', async () => {
    mocks.db.rpcHandlers.save_starting_check_answer = () => ({ data: { saved: true, position: 1 } })
    mocks.db.rpcHandlers.finish_starting_check = () => ({ data: { finished: true } })
    expect((await request(publicStartingChecksRouter, `/${token}/answers`, { method: 'POST', body: { question_id: QUESTION, option_index: 4 } })).status).toBe(200)
    expect((await request(publicStartingChecksRouter, `/${token}/finish`, { method: 'POST' })).status).toBe(200)
    expect(mocks.db.rpcCalls.map((call: any) => call.name)).toEqual(['save_starting_check_answer', 'finish_starting_check'])
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_school_id: ACCOUNT, p_attempt_id: ATTEMPT, p_question_id: QUESTION, p_option_index: 4 })
  })

  it('rejects cancelled personal links for load and answer without touching the RPC', async () => {
    mocks.db = seed({ starting_checks: [{ id: CHECK, school_id: ACCOUNT, course_id: '50000000-0000-4000-8000-000000000001', status: 'cancelled' }] })
    const loaded = await request(publicStartingChecksRouter, `/${token}`)
    const answered = await request(publicStartingChecksRouter, `/${token}/answers`, { method: 'POST', body: { question_id: QUESTION, option_index: 0 } })
    expect(loaded.status).toBe(410)
    expect(answered.status).toBe(410)
    expect(mocks.db.rpcCalls).toHaveLength(0)
  })

  it('keeps draft replacement atomic when its transaction reports a child failure', async () => {
    mocks.db = seed({ starting_checks: [{ id: CHECK, school_id: ACCOUNT, course_id: '50000000-0000-4000-8000-000000000001', status: 'draft', length: 'quick' }] })
    mocks.db.rpcHandlers.replace_starting_check_draft = () => ({ error: { code: '23514', message: 'child insert failed' } })
    const result = await request(startingChecksRouter, `/${CHECK}`, {
      method: 'PUT',
      body: {
        topic_ids: ['60000000-0000-4000-8000-000000000001'],
        student_ids: [STUDENT],
        length: 'quick',
        questions: [
          { topic_id: '60000000-0000-4000-8000-000000000001', position: 1, body: 'One?', options: ['A', 'B', 'C', 'D'], correct_option: 0 },
          { topic_id: '60000000-0000-4000-8000-000000000001', position: 2, body: 'Two?', options: ['A', 'B', 'C', 'D'], correct_option: 1 },
        ],
      },
    })
    expect(result.status).toBe(503)
    expect(mocks.db.wrote('starting_check_topics', 'delete')).toHaveLength(0)
    expect(mocks.db.wrote('starting_check_questions', 'delete')).toHaveLength(0)
    expect(mocks.db.wrote('starting_check_recipients', 'delete')).toHaveLength(0)
    expect(mocks.db.rpcCalls[0].name).toBe('replace_starting_check_draft')
  })

  it('lists non-cancelled starting checks for a course', async () => {
    const courseId = '50000000-0000-4000-8000-000000000001'
    mocks.db = seed({
      starting_checks: [
        { id: CHECK, school_id: ACCOUNT, course_id: courseId, status: 'sent', length: 'quick', sent_at: '2026-12-01T10:00:00Z', created_at: '2026-12-01T09:00:00Z' },
        { id: '10000000-0000-4000-8000-000000000002', school_id: ACCOUNT, course_id: courseId, status: 'cancelled', length: 'quick', sent_at: null, created_at: '2026-12-01T08:00:00Z' },
      ],
    })
    const res = await request(startingChecksRouter, `/?course_id=${courseId}`)
    expect(res.status).toBe(200)
    expect(res.body.data).toHaveLength(1)
    expect(res.body.data[0].id).toBe(CHECK)
  })
})

describe('Starting Check no-email fallback', () => {
  it('builds a user-triggered WhatsApp message and rejects unusable phone values', () => {
    const message = startingCheckMessage('Casey', 'https://app.example/starting-check/token')
    expect(message).toBe('Hi Casey, here\'s your starting check: https://app.example/starting-check/token')
    expect(startingCheckWhatsAppUrl('+234 801 234 5678', message)).toBe(`https://wa.me/2348012345678?text=${encodeURIComponent(message)}`)
    expect(startingCheckWhatsAppUrl(null, message)).toBeNull()
    expect(startingCheckWhatsAppUrl('123', message)).toBeNull()
  })
})
