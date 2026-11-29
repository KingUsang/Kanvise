import { describe, expect, it, vi } from 'vitest'
import { createMemoryDb } from '../test/memory-db'

const mocks = vi.hoisted(() => ({ db: null as any, remove: vi.fn(async () => undefined), exists: vi.fn(async () => true), sign: vi.fn(async () => 'https://signed.example/file') }))
vi.mock('./supabase', () => ({ supabase: { from: (table: string) => mocks.db.from(table) } }))
vi.mock('../storage/r2', () => ({ deletePrivateObject: mocks.remove, privateObjectExists: mocks.exists, createPresignedDownload: mocks.sign }))

import { deleteExpiredRecordings, deleteRecording, playbackFor, type RecordingRow } from './lesson-recordings'

const recording = (over: Partial<RecordingRow> = {}): RecordingRow => ({
  id: 'r1', live_class_id: 'l1', status: 'ready', r2_file_key: 'schools/a1/rec.mp4', content_type: 'video/mp4', file_size_bytes: 1, version: 1,
  duration_seconds: 3600, delete_after: null, deleted_at: null, started_at: null, ended_at: null, ...over,
})

describe('recordings', () => {
  it('plays a ready recording through a short link, and not a deleted or unfinished one', async () => {
    expect((await playbackFor(recording(), 'a1'))?.url).toBe('https://signed.example/file')
    expect(await playbackFor(recording({ status: 'pending' }), 'a1')).toBeNull()
    expect(await playbackFor(recording({ deleted_at: '2026-12-01T00:00:00Z' }), 'a1')).toBeNull()
    mocks.exists.mockResolvedValueOnce(false)
    expect(await playbackFor(recording(), 'a1')).toBeNull()
  })

  it('delete removes the file and marks who and why', async () => {
    mocks.db = createMemoryDb({ live_class_recordings: [{ id: 'r1', deleted_at: null }] })
    expect(await deleteRecording(recording(), 'a1', 'manual', 'u1')).toBe(true)
    expect(mocks.remove).toHaveBeenCalledWith('schools/a1/rec.mp4', 'a1')
    expect(mocks.db.tables.live_class_recordings[0]).toMatchObject({ deleted_by: 'u1', deleted_reason: 'manual' })
    expect(mocks.db.tables.live_class_recordings[0].deleted_at).toBeTruthy()
    expect(await deleteRecording(recording({ deleted_at: 'x' }), 'a1', 'manual', 'u1')).toBe(false)
  })

  it('retention keeps going past one batch until nothing expired is left', async () => {
    const now = new Date('2026-12-01T12:00:00Z')
    const rows = Array.from({ length: 7 }, (_, index) => ({ ...recording({ id: `old-${index}`, delete_after: '2026-11-30T00:00:00Z' }), live_classes: { school_id: 'a1' } }))
    mocks.db = createMemoryDb({ live_class_recordings: rows })
    const removed = vi.fn(async (row: any) => { mocks.db.tables.live_class_recordings.find((r: any) => r.id === row.id).deleted_at = 'now'; return true })
    expect(await deleteExpiredRecordings(now, 3, { db: mocks.db, deleteRecording: removed as any })).toEqual({ removed: 7, failures: 0 })
  })
  it('retention tries each failing row once per run and then stops', async () => {
    const now = new Date('2026-12-01T12:00:00Z')
    const rows = Array.from({ length: 4 }, (_, index) => ({ ...recording({ id: `old-${index}`, delete_after: '2026-11-30T00:00:00Z' }), live_classes: { school_id: 'a1' } }))
    mocks.db = createMemoryDb({ live_class_recordings: rows })
    const failing = vi.fn(async () => { throw new Error('storage down') })
    expect(await deleteExpiredRecordings(now, 2, { db: mocks.db, deleteRecording: failing as any })).toEqual({ removed: 0, failures: 4 })
    expect(failing).toHaveBeenCalledTimes(4)
  })
  it('retention skips rows that failed in this run and still removes the rest', async () => {
    const now = new Date('2026-12-01T12:00:00Z')
    const rows = Array.from({ length: 6 }, (_, index) => ({ ...recording({ id: `old-${index}`, delete_after: `2026-11-30T00:0${index}:00Z` }), live_classes: { school_id: 'a1' } }))
    mocks.db = createMemoryDb({ live_class_recordings: rows })
    const work = vi.fn(async (row: any) => {
      if (row.id === 'old-0' || row.id === 'old-1') throw new Error('storage rejects this file')
      mocks.db.tables.live_class_recordings.find((r: any) => r.id === row.id).deleted_at = 'now'
      return true
    })
    expect(await deleteExpiredRecordings(now, 2, { db: mocks.db, deleteRecording: work as any })).toEqual({ removed: 4, failures: 2 })
    expect(work.mock.calls.filter((call: any[]) => call[0].id === 'old-0')).toHaveLength(1)
  })
  it('retention removes only recordings past delete_after', async () => {
    const now = new Date('2026-12-01T12:00:00Z')
    const rows = [
      { ...recording({ id: 'old', delete_after: '2026-11-30T00:00:00Z' }), live_classes: { school_id: 'a1' } },
      { ...recording({ id: 'new', delete_after: '2027-01-01T00:00:00Z' }), live_classes: { school_id: 'a1' } },
      { ...recording({ id: 'keep', delete_after: null }), live_classes: { school_id: 'a1' } },
    ]
    mocks.db = createMemoryDb({ live_class_recordings: rows })
    const removed = vi.fn(async () => true)
    const result = await deleteExpiredRecordings(now, 50, { db: mocks.db, deleteRecording: removed as any })
    expect(result).toEqual({ removed: 1, failures: 0 })
    expect((removed.mock.calls[0] as any[])[0].id).toBe('old')
    expect((removed.mock.calls[0] as any[])[3]).toBeNull()
  })
})
