import { describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../storage/r2', () => ({ createPresignedDownload: vi.fn(), deletePrivateObject: vi.fn(), privateObjectExists: vi.fn() }))

import { runLessonAutoEnd } from './lesson-auto-end'

const NOW = new Date('2026-12-01T17:30:00.000Z')
const at = (time: string) => `2026-12-01T${time}:00.000Z`

function setup(options: { school?: Record<string, unknown>; attendance?: any[]; presence?: any[] } = {}) {
  const db = createMemoryDb({
    live_classes: [{ id: 'l1', school_id: 'a1', tutor_id: 't1', status: 'live', lesson_started_at: at('16:00'), provider_room_id: 'room-1' }],
    schools: [{ id: 'a1', end_lessons_automatically: true, auto_end_minutes: 10, ...options.school }],
    // One attendance record: the tutor's stays and the students' (role 'student').
    lesson_presence: [
      ...(options.presence ?? [{ lesson_id: 'l1', person_id: 't1', role: 'tutor', joined_at: at('15:58'), left_at: at('17:05') }]),
      ...(options.attendance ?? [{ lesson_id: 'l1', person_id: 's1', role: 'student', joined_at: at('16:00'), left_at: at('17:00') }]),
    ],
  })
  db.rpcHandlers.end_lesson = () => ({ data: { ending: true } })
  const endRoom = vi.fn(async () => undefined)
  return { db, endRoom, deps: { db, endRoom, logger: { info: vi.fn(), error: vi.fn() } } }
}

describe('end lessons automatically (CR-06)', () => {
  it('ends a started lesson once everyone has been gone for the account wait', async () => {
    const { db, endRoom, deps } = setup()
    expect(await runLessonAutoEnd(NOW, deps)).toEqual({ ended: 1, failures: 0 })
    expect(db.rpcCalls[0]).toEqual({ name: 'end_lesson', args: { p_school_id: 'a1', p_actor_id: 't1', p_lesson_id: 'l1', p_automatic: true } })
    expect(endRoom).toHaveBeenCalledWith('room-1')
  })
  it('does not end the lesson when the tutor has no presence row, because nobody can say they left', async () => {
    const { db, endRoom, deps } = setup({ presence: [] })
    expect(await runLessonAutoEnd(NOW, deps)).toEqual({ ended: 0, failures: 0 })
    expect(db.rpcCalls).toEqual([])
    expect(endRoom).not.toHaveBeenCalled()
  })
  it('does not end the lesson on a student-only presence row either', async () => {
    const { deps } = setup({ presence: [{ lesson_id: 'l1', person_id: 'someone-else', joined_at: at('15:58'), left_at: at('17:05') }] })
    expect((await runLessonAutoEnd(NOW, deps)).ended).toBe(0)
  })
  it('waits while a student is still in the room, though the tutor has left', async () => {
    const { deps } = setup({ attendance: [{ lesson_id: 'l1', person_id: 's1', role: 'student', joined_at: at('16:00'), left_at: null }] })
    expect((await runLessonAutoEnd(NOW, deps)).ended).toBe(0)
  })
  it('does not take a student for the tutor when the tutor has no stay of their own', async () => {
    const { deps } = setup({ presence: [], attendance: [{ lesson_id: 'l1', person_id: 't1', role: 'student', joined_at: at('16:00'), left_at: at('17:00') }] })
    expect((await runLessonAutoEnd(NOW, deps)).ended).toBe(0)
  })
  it('waits while someone is still in the room', async () => {
    const { deps } = setup({ presence: [{ lesson_id: 'l1', person_id: 't1', joined_at: at('15:58'), left_at: null }] })
    expect((await runLessonAutoEnd(NOW, deps)).ended).toBe(0)
  })
  it('waits for the full wait after the last person left', async () => {
    const { deps } = setup({ presence: [{ lesson_id: 'l1', person_id: 't1', joined_at: at('15:58'), left_at: at('17:25') }] })
    expect((await runLessonAutoEnd(NOW, deps)).ended).toBe(0)
  })
  it('does nothing when the account turned it off', async () => {
    const { deps } = setup({ school: { end_lessons_automatically: false } })
    expect((await runLessonAutoEnd(NOW, deps)).ended).toBe(0)
  })
  it('uses the account wait (30 minutes)', async () => {
    const { deps } = setup({ school: { auto_end_minutes: 30 } })
    expect((await runLessonAutoEnd(NOW, deps)).ended).toBe(0)
  })
})
