import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), isRoomActive: vi.fn(), endRoom: vi.fn() }))

vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }))
vi.mock('./client', () => ({ plugNmeet: { isRoomActive: mocks.isRoomActive, endRoom: mocks.endRoom } }))

import { reconcileInactivePlugNmeetClasses } from './room-lifecycle'

function selection(result: unknown) {
  const value: any = {
    select: () => value, eq: () => value, in: () => value, order: () => value,
    not: () => value, limit: () => value, then: (resolve: (data: unknown) => unknown) => Promise.resolve(result).then(resolve),
  }
  return value
}

function updateSink(writes: Array<Record<string, unknown>>) {
  const value: any = {
    update: (payload: Record<string, unknown>) => { writes.push(payload); return value },
    eq: () => value, in: () => value,
    // The sweep for started lessons whose room closed reads after the loop; nothing to find by default.
    select: () => selection({ data: [], error: null }), then: (resolve: (data: unknown) => unknown) => Promise.resolve({ error: null }).then(resolve),
  }
  return value
}

describe('PlugNmeet room lifecycle reconciliation', () => {
  const now = new Date('2026-10-09T12:00:00.000Z')
  let writes: Array<Record<string, unknown>>

  beforeEach(() => {
    writes = []
    vi.clearAllMocks()
    mocks.rpc.mockResolvedValue({ data: 2, error: null })
    mocks.from.mockImplementation(() => updateSink(writes))
  })

  it('leaves a fresh starting claim alone and resets a stale one', async () => {
    mocks.isRoomActive.mockResolvedValue(false)
    mocks.from.mockImplementationOnce(() => selection({
      data: [
        { id: 'fresh', provider_room_id: null, status: 'starting', scheduled_at: now.toISOString(), duration_minutes: 60, start_requested_at: new Date(now.getTime() - 5_000).toISOString() },
        { id: 'stale', provider_room_id: null, status: 'starting', scheduled_at: now.toISOString(), duration_minutes: 60, start_requested_at: new Date(now.getTime() - 120_000).toISOString() },
      ], error: null,
    }))
    await reconcileInactivePlugNmeetClasses(now)
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
    expect(mocks.rpc).toHaveBeenCalledWith('prepare_live_class_provider_recovery', expect.objectContaining({ p_live_class_id: 'stale' }))
  })

  it('keeps a provider-created empty room ready instead of falsely making it live', async () => {
    mocks.from.mockImplementationOnce(() => selection({
      data: [{ id: 'class-1', provider_room_id: 'room-1', status: 'ready', scheduled_at: now.toISOString(), duration_minutes: 60 }], error: null,
    }))
    mocks.isRoomActive.mockResolvedValue(true)

    await reconcileInactivePlugNmeetClasses(now)

    expect(writes).toContainEqual(expect.objectContaining({ provider_room_status: 'ready' }))
    expect(writes.some((payload) => payload.status === 'live')).toBe(false)
  })

  it('retries the provider end for an ending class whose room is still active (DEV-LVC-005)', async () => {
    mocks.from.mockImplementationOnce(() => selection({
      data: [{ id: 'class-1', provider_room_id: 'room-1', status: 'ending', scheduled_at: now.toISOString(), duration_minutes: 60 }], error: null,
    }))
    mocks.isRoomActive.mockResolvedValue(true)
    mocks.endRoom.mockResolvedValue({})

    const result = await reconcileInactivePlugNmeetClasses(now)

    expect(mocks.endRoom).toHaveBeenCalledWith('room-1')
    expect(result.endRetried).toBe(1)
    expect(writes.some((payload) => payload.status === 'completed')).toBe(false)
  })

  it('completes an ending class only once the provider room is gone', async () => {
    mocks.from.mockImplementationOnce(() => selection({
      data: [{ id: 'class-1', provider_room_id: 'room-1', status: 'ending', scheduled_at: now.toISOString(), duration_minutes: 60 }], error: null,
    }))
    mocks.isRoomActive.mockResolvedValue(false)

    await reconcileInactivePlugNmeetClasses(now)

    expect(mocks.endRoom).not.toHaveBeenCalled()
    expect(writes).toContainEqual(expect.objectContaining({ status: 'completed' }))
  })

  it('prepares a new provider generation when a live room disappears mid-class', async () => {
    mocks.from.mockImplementationOnce(() => selection({
      data: [{ id: 'class-1', provider_room_id: 'room-1', status: 'live', scheduled_at: now.toISOString(), duration_minutes: 60 }], error: null,
    }))
    mocks.isRoomActive.mockResolvedValue(false)

    await reconcileInactivePlugNmeetClasses(now)

    expect(mocks.rpc).toHaveBeenCalledWith('prepare_live_class_provider_recovery', {
      p_live_class_id: 'class-1', p_provider_room_id: 'room-1',
    })
    expect(writes.some((payload) => payload.status === 'completed')).toBe(false)
  })

  it('marks an old unverified class interrupted rather than leaving it live forever', async () => {
    mocks.from.mockImplementationOnce(() => selection({
      data: [{ id: 'class-1', provider_room_id: 'room-1', status: 'live', scheduled_at: '2026-10-01T12:00:00.000Z', duration_minutes: 60 }], error: null,
    }))
    mocks.isRoomActive.mockRejectedValue(new Error('provider unavailable'))

    await reconcileInactivePlugNmeetClasses(now)

    expect(writes).toContainEqual(expect.objectContaining({ status: 'interrupted', provider_room_status: 'unavailable' }))
  })

  it('stops retrying the end request and marks the class interrupted after its deadline', async () => {
    mocks.from.mockImplementationOnce(() => selection({
      data: [{ id: 'class-1', provider_room_id: 'room-1', status: 'ending', scheduled_at: new Date(now.getTime() - 6 * 3600_000).toISOString(), duration_minutes: 60 }], error: null,
    }))
    mocks.isRoomActive.mockResolvedValue(true)

    const result = await reconcileInactivePlugNmeetClasses(now)

    expect(mocks.endRoom).not.toHaveBeenCalled()
    expect(result.interrupted).toBe(1)
    expect(writes).toContainEqual(expect.objectContaining({ status: 'interrupted' }))
  })

  it('completes a started lesson that was reset and never reopened, but not one still within its time', async () => {
    const hours = (value: number) => new Date(now.getTime() + value * 3_600_000).toISOString()
    const lesson = (id: string, scheduledAt: string, checkedAt: string) => ({ id, duration_minutes: 60, scheduled_at: scheduledAt, lesson_started_at: scheduledAt, started_at: scheduledAt, provider_room_checked_at: checkedAt })
    mocks.from
      .mockImplementationOnce(() => selection({ data: [], error: null }))
      .mockImplementationOnce(() => selection({ data: [
        lesson('over', hours(-3), hours(-2)),
        lesson('in-time', hours(-1), hours(-1)),
        lesson('just-restarted', hours(-3), hours(-0.1)),
      ], error: null }))

    const result = await reconcileInactivePlugNmeetClasses(now)

    expect(result.completed).toBe(1)
    expect(writes).toEqual([{ status: 'completed', ended_at: hours(-2) }])
  })
})
