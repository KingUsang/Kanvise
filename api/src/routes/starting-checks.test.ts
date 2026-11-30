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

const mocks = vi.hoisted(() => ({ db: null as any }))

vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => mocks.db.from(table), rpc: (name: string, args: unknown) => mocks.db.rpc(name, args) },
}))

import { publicStartingChecksRouter } from './starting-checks'

function seed(over: Record<string, any[]> = {}) {
  return createMemoryDb({
    starting_checks: [{ id: CHECK, school_id: ACCOUNT, course_id: '50000000-0000-4000-8000-000000000001', status: 'sent', length: 'quick' }],
    starting_check_attempts: [{ id: ATTEMPT, school_id: ACCOUNT, check_id: CHECK, student_id: STUDENT, token_hash: tokenHash, token_expires_at: '2099-01-01T00:00:00.000Z', revoked_at: null, finished_at: null, current_position: 0, open_count: 0 }],
    starting_check_questions: [{ id: QUESTION, school_id: ACCOUNT, check_id: CHECK, topic_id: '60000000-0000-4000-8000-000000000001', position: 1, body: 'Which feels familiar?', options: ['A', 'B', 'C', 'D'], correct_option: 1 }],
    starting_check_answers: [],
    ...over,
  })
}

async function request(path: string, init?: { method?: string; body?: unknown }) {
  const response = await publicStartingChecksRouter.request(path, {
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
    const result = await request(`/${token}`)
    expect(result.status).toBe(200)
    expect(result.body.data.questions[0]).toEqual(expect.objectContaining({ id: QUESTION, options: ['A', 'B', 'C', 'D', 'Not sure'] }))
    expect(result.body.data.questions[0]).not.toHaveProperty('correct_option')
    expect(result.body.data.attempt_id).toBe(ATTEMPT)
  })

  it('rejects expired or revoked personal links without disclosing the check', async () => {
    mocks.db = seed({ starting_check_attempts: [{ id: ATTEMPT, school_id: ACCOUNT, check_id: CHECK, student_id: STUDENT, token_hash: tokenHash, token_expires_at: '2020-01-01T00:00:00.000Z', revoked_at: null, finished_at: null }] })
    const result = await request(`/${token}`)
    expect(result.status).toBe(410)
    expect(result.body).toEqual(expect.objectContaining({ code: 'LINK_EXPIRED' }))
    expect(result.body.error).not.toContain(CHECK)
  })

  it('uses the attempt token as the only public credential for answer and finish RPCs', async () => {
    mocks.db.rpcHandlers.save_starting_check_answer = () => ({ data: { saved: true, position: 1 } })
    mocks.db.rpcHandlers.finish_starting_check = () => ({ data: { finished: true } })
    expect((await request(`/${token}/answers`, { method: 'POST', body: { question_id: QUESTION, option_index: 4 } })).status).toBe(200)
    expect((await request(`/${token}/finish`, { method: 'POST' })).status).toBe(200)
    expect(mocks.db.rpcCalls.map((call: any) => call.name)).toEqual(['save_starting_check_answer', 'finish_starting_check'])
    expect(mocks.db.rpcCalls[0].args).toMatchObject({ p_school_id: ACCOUNT, p_attempt_id: ATTEMPT, p_question_id: QUESTION, p_option_index: 4 })
  })
})
