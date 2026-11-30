import { describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const mocks = vi.hoisted(() => ({ db: null as any }))
vi.mock('./supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table), rpc: () => ({ data: null }) } }))

import { countLiveLessons, loadLinksToSend } from './dashboard-lessons'

const A = 'account-1'
const TUTOR = '00000000-0000-4000-8000-000000000002'
const ALEX = '00000000-0000-4000-8000-000000000021'
const CASEY = '00000000-0000-4000-8000-000000000022'
const NOW = new Date('2026-12-01T10:00:00Z')
const soon = (days: number) => new Date(NOW.getTime() + days * 86_400_000).toISOString()
const lesson = (id: string, days: number, over: Record<string, unknown> = {}) => ({ id, school_id: A, course_id: 'c1', tutor_id: TUTOR, status: 'scheduled', scheduled_at: soon(days), students_managed: true, ...over })

function seed(extra: Record<string, any[]> = {}) {
  mocks.db = createMemoryDb({
    user_profiles: [{ id: ALEX, first_name: 'Alex', email: null }, { id: CASEY, first_name: 'Casey', email: 'casey@example.com' }],
    account_memberships: [
      { school_id: A, person_id: ALEX, role: 'learner', status: 'active' },
      { school_id: A, person_id: CASEY, role: 'learner', status: 'active' },
    ],
    live_classes: [lesson('l1', 1), lesson('l2', 3), lesson('l3', 10), lesson('l4', 2, { status: 'cancelled' })],
    lesson_students: ['l1', 'l2', 'l3', 'l4'].flatMap((id) => [{ lesson_id: id, student_id: ALEX, removed_at: null }, { lesson_id: id, student_id: CASEY, removed_at: null }]),
    lesson_join_links: [],
    ...extra,
  })
}

describe('Links to send', () => {
  it('counts only students without an email, for lessons in the next 7 days that are still scheduled', async () => {
    seed()
    expect(await loadLinksToSend(A, TUTOR, NOW)).toEqual({ count: 2, lesson_id: 'l1', students: [{ first_name: 'Alex', lessons: 2 }] })
  })
  it('drops a link once Copy, WhatsApp or Email was pressed, and a replaced link does not count as sent', async () => {
    seed({ lesson_join_links: [
      { lesson_id: 'l1', person_id: ALEX, role: 'student', revoked_at: null, shared_at: NOW.toISOString() },
      { lesson_id: 'l2', person_id: ALEX, role: 'student', revoked_at: NOW.toISOString(), shared_at: NOW.toISOString() },
    ] })
    expect(await loadLinksToSend(A, TUTOR, NOW)).toEqual({ count: 1, lesson_id: 'l2', students: [{ first_name: 'Alex', lessons: 1 }] })
  })
  it('is null when there is nothing to send, and for another tutor', async () => {
    seed({ lesson_join_links: [
      { lesson_id: 'l1', person_id: ALEX, role: 'student', revoked_at: null, shared_at: NOW.toISOString() },
      { lesson_id: 'l2', person_id: ALEX, role: 'student', revoked_at: null, shared_at: NOW.toISOString() },
    ] })
    expect(await loadLinksToSend(A, TUTOR, NOW)).toBeNull()
    seed()
    expect(await loadLinksToSend(A, 'someone-else', NOW)).toBeNull()
  })
})

describe('Live now count', () => {
  it('counts lessons running in the account', async () => {
    seed({ live_classes: [lesson('a', 0, { status: 'live' }), lesson('b', 0, { status: 'ending' }), lesson('c', 0)] })
    expect(await countLiveLessons(A)).toBe(2)
  })
})
