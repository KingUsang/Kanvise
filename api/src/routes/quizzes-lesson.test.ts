import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const state = vi.hoisted(() => ({ db: null as any, manageable: new Set<string>() }))

vi.mock('../lib/supabase', () => ({
  supabase: { from: (table: string) => state.db.from(table), rpc: (name: string, args: unknown) => state.db.rpc(name, args) },
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', { id: 'tutor-1' }); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', { id: 'school-1', membershipId: 'm-1', role: 'tutor' }); await next() },
}))
vi.mock('../lib/course-management-access', () => ({
  tutorCanManageCourse: async (_user: any, id: string) => ({ allowed: state.manageable.has(id) }),
}))

import { quizzesRouter } from './quizzes'

const COURSE = '11111111-1111-4111-8111-000000000001'
const OTHER = '11111111-1111-4111-8111-000000000002'
const LESSON = '22222222-2222-4222-8222-000000000001'
const ELSEWHERE = '22222222-2222-4222-8222-000000000002'
const QUIZ = '33333333-3333-4333-8333-000000000001'

const post = (body: unknown) => quizzesRouter.request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

beforeEach(() => {
  state.manageable = new Set([COURSE])
  state.db = createMemoryDb({
    live_classes: [{ id: LESSON, school_id: 'school-1', course_id: COURSE }, { id: ELSEWHERE, school_id: 'school-1', course_id: OTHER }],
    quizzes: [],
  })
  state.db.rpcHandlers.save_quiz_draft = (args: any) => {
    state.db.tables.quizzes.push({ id: QUIZ, school_id: args.p_school_id, course_id: args.p_course_id, lesson_id: null })
    return { data: QUIZ }
  }
})

describe('a quiz set from a lesson', () => {
  it('keeps the lesson on the new quiz', async () => {
    const res = await post({ course_id: COURSE, lesson_id: LESSON, title: '' })
    expect(res.status).toBe(201)
    expect(state.db.tables.quizzes[0].lesson_id).toBe(LESSON)
  })
  it('refuses a lesson on another course, and saves nothing', async () => {
    const res = await post({ course_id: COURSE, lesson_id: ELSEWHERE, title: '' })
    expect(res.status).toBe(400)
    expect(((await res.json()) as any).code).toBe('LESSON_NOT_ON_COURSE')
    expect(state.db.tables.quizzes).toHaveLength(0)
  })
  it('still saves a quiz with no lesson', async () => {
    expect((await post({ course_id: COURSE, title: '' })).status).toBe(201)
    expect(state.db.tables.quizzes[0].lesson_id).toBeNull()
  })
})
