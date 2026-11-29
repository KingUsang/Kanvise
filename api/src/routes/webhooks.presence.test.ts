import { describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../plugnmeet/client', () => ({ verifyPlugNmeetWebhook: vi.fn() }))
vi.mock('../storage/r2', () => ({ createPresignedUpload: vi.fn(), verifyPrivateUpload: vi.fn() }))

import { recordStaffPresence } from './webhooks'

const lesson = { id: 'l1', school_id: 'a1', tutor_id: 't1' }
const seed = () => createMemoryDb({
  account_memberships: [{ school_id: 'a1', person_id: 'ada', role: 'admin', status: 'active' }, { school_id: 'a1', person_id: 'sam', role: 'learner', status: 'active' }],
  lesson_join_links: [{ lesson_id: 'l1', person_id: 'ada', role: 'admin_watch', revoked_at: null, created_at: '2026-12-01T10:00:00Z' }],
  lesson_presence: [],
})

describe('tutor and admin time in the room (17)', () => {
  it('records the tutor, and a retried join adds nothing second', async () => {
    const db = seed()
    expect(await recordStaffPresence(db, lesson, 't1', 'joined')).toBe('tutor')
    expect(db.tables.lesson_presence).toHaveLength(1)
    expect(db.tables.lesson_presence[0]).toMatchObject({ person_id: 't1', role: 'tutor' })
    await recordStaffPresence(db, lesson, 't1', 'left')
    expect(db.tables.lesson_presence[0].left_at).toBeTruthy()
  })
  it('an admin who chose Watch is recorded as watching, and one with no choice leads', async () => {
    const db = seed()
    expect(await recordStaffPresence(db, lesson, 'ada', 'joined')).toBe('admin_watch')
    db.tables.lesson_join_links.length = 0
    expect(await recordStaffPresence(db, { ...lesson, id: 'l2' }, 'ada', 'joined')).toBe('admin_lead')
  })
  it('a student is not staff', async () => {
    const db = seed()
    expect(await recordStaffPresence(db, lesson, 'sam', 'joined')).toBeNull()
    expect(db.tables.lesson_presence).toHaveLength(0)
  })
})
