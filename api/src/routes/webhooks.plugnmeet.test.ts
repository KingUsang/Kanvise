import { createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), hasAccess: vi.fn(), active: vi.fn(async () => true) }))
vi.mock('../lib/student-course-access', () => ({ studentHasCourseAccess: mocks.hasAccess, hasActiveLearnerMembership: mocks.active, listCourseLearnerIds: vi.fn(async () => []) }))
vi.mock('../lib/supabase', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }))
vi.mock('../plugnmeet/client', () => ({ verifyPlugNmeetWebhook: () => true, lessonIdOfRoom: (roomId: string) => roomId.replace(/-g\d+$/, '') }))
vi.mock('../storage/r2', () => ({ createPresignedUpload: vi.fn(async () => ({ fileKey: 'key-1', presignedUrl: 'https://r2.example/put', expiresInSeconds: 900 })), verifyPrivateUpload: vi.fn() }))
vi.mock('./supabase-email-hook', () => ({ handleSupabaseEmailHook: vi.fn() }))

import { webhooksRouter } from './webhooks'

const STUDENT = '11111111-1111-4111-8111-111111111111'

type Call = { table: string; op: string; payload?: any; options?: any; eq?: Record<string, unknown> }

// Minimal chainable query fake. `respond` decides each awaited result.
function install(respond: (call: Call) => { data?: any; error?: any }) {
  const calls: Call[] = []
  mocks.from.mockImplementation((table: string) => {
    let call: Call = { table, op: 'select' }
    const builder: any = new Proxy({}, {
      get(_target, prop: string) {
        if (prop === 'then') {
          return (resolve: any, reject: any) => {
            calls.push(call)
            return Promise.resolve({ data: null, error: null, ...respond(call) }).then(resolve, reject)
          }
        }
        return (...args: any[]) => {
          if (['insert', 'update', 'upsert'].includes(prop)) call = { ...call, op: prop, payload: args[0], options: args[1] }
          if (prop === 'eq') call = { ...call, eq: { ...call.eq, [args[0]]: args[1] } }
          return builder
        }
      },
    })
    return builder
  })
  return calls
}

const event = (name: string, extra: Record<string, unknown> = {}) => JSON.stringify({ id: 'evt-1', event: name, room: { room_id: 'room-1' }, ...extra })
const post = (body: string) => webhooksRouter.request('/plugnmeet', { method: 'POST', body, headers: { 'Content-Type': 'application/json', Authorization: 'jwt' } })
const liveClass = { id: 'class-1', school_id: 's1', status: 'live', course_id: 'c1', tutor_id: 't1', classroom_provider: 'plugnmeet', provider_room_id: 'room-1' }

describe('PlugNmeet webhook inbox', () => {
  beforeEach(() => { mocks.from.mockReset(); mocks.rpc.mockReset(); mocks.hasAccess.mockReset(); mocks.hasAccess.mockResolvedValue(true) })

  it('does not mark the inbox row processed when a state write fails', async () => {
    const calls = install((call) => {
      if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 0 } }
      if (call.table === 'live_classes' && call.op === 'select') return { data: liveClass }
      if (call.table === 'enrolments') return { data: { student_id: STUDENT } }
      if (call.table === 'live_classes' && call.op === 'update') return {}
      if (call.table === 'lesson_presence' && call.op === 'insert') return { error: { message: 'insert failed' } }
      return {}
    })
    const response = await post(event('participant_joined', { participant: { user_id: STUDENT } }))
    expect(response.status).toBe(500)
    const inboxUpdates = calls.filter((call) => call.table === 'plugnmeet_webhook_inbox' && call.op === 'update')
    expect(inboxUpdates).toHaveLength(1)
    expect(inboxUpdates[0].payload.processed_at).toBeUndefined()
    expect(inboxUpdates[0].payload.last_error).toBe('insert failed')
  })

  it('records no attendance when the participant has no canonical course access', async () => {
    mocks.hasAccess.mockResolvedValue(false)
    const calls = install((call) => {
      if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 0 } }
      if (call.table === 'live_classes' && call.op === 'select') return { data: liveClass }
      return {}
    })
    const response = await post(event('participant_joined', { participant: { user_id: STUDENT } }))
    expect(response.status).toBe(200)
    expect(mocks.hasAccess).toHaveBeenCalledWith(STUDENT, 's1', 'c1')
    expect(calls.filter((call) => call.table === 'lesson_presence' && call.op === 'insert' && call.payload?.role === 'student')).toHaveLength(0)
  })

  it('records attendance for a student seated on a one-off lesson, which has no course', async () => {
    const oneOff = { ...liveClass, course_id: null, students_managed: true }
    for (const [seated, expected] of [[true, 1], [false, 0]] as const) {
      const calls = install((call) => {
        if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 0 } }
        if (call.table === 'live_classes' && call.op === 'select') return { data: oneOff }
        if (call.table === 'lesson_students') return { data: seated ? [{ student_id: STUDENT }] : [] }
        return {}
      })
      const response = await post(event('participant_joined', { participant: { user_id: STUDENT } }))
      expect(response.status).toBe(200)
      expect(calls.filter((call) => call.table === 'lesson_presence' && call.op === 'insert' && call.payload?.role === 'student'), `seated ${seated}`).toHaveLength(expected)
    }
    expect(mocks.hasAccess).not.toHaveBeenCalled()
  })

  it('never sets an uploaded recording segment back to pending when recording_proceeded arrives after the upload', async () => {
    const calls = install((call) => {
      if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 0 } }
      if (call.table === 'live_classes' && call.op === 'select') return { data: liveClass }
      return {}
    })
    const response = await post(event('recording_proceeded', { recording_info: { record_id: 'rec-1' } }))
    expect(response.status).toBe(200)
    const segment = calls.find((call) => call.table === 'live_class_recording_segments' && call.op === 'upsert')
    expect(segment?.options).toMatchObject({ onConflict: 'provider_recording_id', ignoreDuplicates: true })
  })

  it('marks the inbox row processed after every write succeeds', async () => {
    const calls = install((call) => {
      if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 0 } }
      if (call.table === 'live_classes' && call.op === 'select') return { data: liveClass }
      if (call.table === 'enrolments') return { data: { student_id: STUDENT } }
      return {}
    })
    const response = await post(event('participant_joined', { participant: { user_id: STUDENT } }))
    expect(response.status).toBe(200)
    expect(calls.filter((call) => call.table === 'lesson_presence' && call.op === 'insert' && call.payload?.role === 'student')).toHaveLength(1)
    const done = calls.filter((call) => call.table === 'plugnmeet_webhook_inbox' && call.op === 'update')
    expect(done[0].payload).toMatchObject({ outcome: 'processed', last_error: null })
    expect(done[0].payload.processed_at).toBeTruthy()
  })

  it('does not add a second open attendance row on a retried join', async () => {
    const calls = install((call) => {
      if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 1 } }
      if (call.table === 'live_classes' && call.op === 'select') return { data: liveClass }
      if (call.table === 'enrolments') return { data: { student_id: STUDENT } }
      if (call.table === 'lesson_presence' && call.op === 'select') return { data: { id: 'open-row' } }
      return {}
    })
    expect((await post(event('participant_joined', { participant: { user_id: STUDENT } }))).status).toBe(200)
    expect(calls.filter((call) => call.table === 'lesson_presence' && call.op === 'insert' && call.payload?.role === 'student')).toHaveLength(0)
  })

  it('treats a unique-violation on the open attendance row as already open', async () => {
    const calls = install((call) => {
      if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 0 } }
      if (call.table === 'live_classes' && call.op === 'select') return { data: liveClass }
      if (call.table === 'enrolments') return { data: { student_id: STUDENT } }
      if (call.table === 'lesson_presence' && call.op === 'insert') return { error: { code: '23505', message: 'duplicate key' } }
      return {}
    })
    expect((await post(event('participant_joined', { participant: { user_id: STUDENT } }))).status).toBe(200)
    const done = calls.filter((call) => call.table === 'plugnmeet_webhook_inbox' && call.op === 'update')
    expect(done[0].payload).toMatchObject({ outcome: 'processed', last_error: null })
  })

  // The fake answers like Postgres: a room name compared with the uuid `id` column is an error.
  const roomLookup = (current: string | null, rejoined = false) => {
    const writes: string[] = []
    const filters: string[] = []
    const inboxUpdates: any[] = []
    mocks.from.mockImplementation((table: string) => {
      let op = 'select'
      let payload: any
      let found = false
      let error: any = null
      const builder: any = new Proxy({}, {
        get(_target, prop: string) {
          if (prop === 'then') {
            return (resolve: any, reject: any) => {
              if (table === 'plugnmeet_webhook_inbox' && op === 'update') inboxUpdates.push(payload)
              if (op !== 'select' && table !== 'plugnmeet_webhook_inbox') writes.push(`${table}.${op}`)
              const data = table === 'plugnmeet_webhook_inbox' && op === 'upsert' ? { id: 'i1', processed_at: null, attempts: 0 }
                : table === 'plugnmeet_webhook_inbox' && op === 'select' && rejoined ? { id: 'i2' }
                : table === 'lesson_presence' && op === 'select' ? { id: 'a1', joined_at: new Date().toISOString() }
                : table === 'live_classes' && found ? { ...liveClass, provider_room_id: current } : null
              return Promise.resolve({ data, error }).then(resolve, reject)
            }
          }
          return (...args: any[]) => {
            if (['insert', 'update', 'upsert'].includes(prop)) { op = prop; payload = args[0] }
            if (table === 'live_classes' && prop === 'or') {
              filters.push(args[0])
              const id = /,id\.eq\.(.*)$/.exec(args[0])?.[1] || ''
              if (!/^[0-9a-f-]{36}$/i.test(id)) error = { message: `invalid input syntax for type uuid: "${id}"` }
              else found = true
            }
            if (table === 'live_classes' && prop === 'eq' && args[0] === 'id' && op === 'select') {
              filters.push(`id.eq.${args[1]}`)
              found = true
            }
            if (table === 'live_classes' && prop === 'eq' && args[0] === 'provider_room_id') {
              filters.push(`provider_room_id.eq.${args[1]}`)
              found = args[1] === current
            }
            return builder
          }
        },
      })
      return builder
    })
    return { filters, inboxUpdates, writes }
  }
  const LESSON = '22222222-2222-4222-8222-222222222222'
  const roomStarted = (roomId: string) => post(JSON.stringify({ id: 'evt-1', event: 'room_started', room: { room_id: roomId } }))

  it('finds the lesson for a suffixed room without comparing it with the uuid id', async () => {
    const { filters, inboxUpdates } = roomLookup(`${LESSON}-g1`)
    expect((await roomStarted(`${LESSON}-g1`)).status).toBe(200)
    expect(filters).toEqual([`provider_room_id.eq.${LESSON}-g1`])
    expect(inboxUpdates[0]).toMatchObject({ outcome: 'processed', last_error: null })
  })

  it('ignores a late event from an earlier room of the same lesson', async () => {
    const { inboxUpdates } = roomLookup(`${LESSON}-g2`)
    expect((await roomStarted(`${LESSON}-g1`)).status).toBe(200)
    expect(inboxUpdates[0]).toMatchObject({ outcome: 'ignored_unknown_room' })
  })

  it('keeps a recording from an earlier room with its lesson', async () => {
    const { filters } = roomLookup(`${LESSON}-g2`)
    const response = await post(JSON.stringify({ id: 'evt-1', event: 'recording_proceeded', room: { room_id: `${LESSON}-g1` }, recording_info: { record_id: 'rec-1' } }))
    expect(response.status).toBe(200)
    expect(filters).toEqual([`provider_room_id.eq.${LESSON}-g1`, `id.eq.${LESSON}`])
  })

  const leftEarlierRoom = () => post(JSON.stringify({ id: 'evt-1', event: 'participant_left', room: { room_id: `${LESSON}-g1` }, participant: { user_id: STUDENT } }))

  it.each([null, `${LESSON}-g2`])('closes attendance when someone leaves an earlier room (current room %s)', async (current) => {
    const { writes, inboxUpdates } = roomLookup(current)
    expect((await leftEarlierRoom()).status).toBe(200)
    expect(writes).toContain('lesson_presence.update')
    expect(inboxUpdates[0]).toMatchObject({ outcome: 'processed' })
  })

  it('keeps attendance open when they have already joined the newer room', async () => {
    const { writes, inboxUpdates } = roomLookup(`${LESSON}-g2`, true)
    expect((await leftEarlierRoom()).status).toBe(200)
    expect(writes).toEqual([])
    expect(inboxUpdates[0]).toMatchObject({ outcome: 'ignored_unknown_room' })
  })

  it('accepts a recording upload for an earlier room', async () => {
    process.env.RECORDER_CALLBACK_SECRET = 'recorder-secret'
    roomLookup(`${LESSON}-g2`)
    const body = JSON.stringify({ room_id: `${LESSON}-g1`, recording_id: 'rec-1', file_size_bytes: 10 })
    const signature = createHmac('sha256', 'recorder-secret').update(body).digest('hex')
    const response = await webhooksRouter.request('/plugnmeet-recording-upload/prepare', { method: 'POST', body, headers: { 'X-Kanvise-Recorder-Signature': signature } })
    expect(response.status).toBe(200)
    delete process.env.RECORDER_CALLBACK_SECRET
  })

  it('still matches a room named with the bare lesson id', async () => {
    const { filters } = roomLookup(LESSON)
    expect((await roomStarted(LESSON)).status).toBe(200)
    expect(filters).toEqual([`provider_room_id.eq.${LESSON},id.eq.${LESSON}`])
  })

  it('records an explicit ignored outcome for events without a known room', async () => {
    const calls = install((call) => {
      if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 0 } }
      return {}
    })
    const body = JSON.stringify({ id: 'evt-2', event: 'room_started' })
    expect((await post(body)).status).toBe(200)
    const done = calls.filter((call) => call.table === 'plugnmeet_webhook_inbox' && call.op === 'update')
    expect(done[0].payload).toMatchObject({ outcome: 'ignored_no_room' })
    expect(done[0].payload.processed_at).toBeTruthy()
  })
})

describe('PlugNmeet room closing (items 8 and 9)', () => {
  beforeEach(() => { mocks.from.mockReset(); mocks.rpc.mockReset(); mocks.hasAccess.mockReset(); mocks.rpc.mockResolvedValue({ data: null, error: null }) })

  const ROOM = 'room-1'
  const started = { ...liveClass, lesson_started_at: '2026-12-12T09:37:00Z' }
  const finished = () => post(JSON.stringify({ id: 'evt-9', event: 'room_finished', room: { room_id: ROOM } }))
  const left = (identity: string) => ({ payload: { participant: { user_id: identity } } })
  const respond = (lesson: any, inbox: { left?: any[]; joined?: any[] }) => install((call) => {
    if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'upsert') return { data: { id: 'i1', processed_at: null, attempts: 0, received_at: '2026-12-12T10:14:40.811Z' } }
    if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'select' && call.eq?.event_name === 'participant_left') return { data: inbox.left || [] }
    if (call.table === 'plugnmeet_webhook_inbox' && call.op === 'select' && call.eq?.event_name === 'participant_joined') return { data: inbox.joined || [] }
    if (call.table === 'live_classes' && call.op === 'select') return { data: lesson }
    return {}
  })

  it('ends a started lesson when End meeting closes the room with people in it', async () => {
    const calls = respond(started, { left: [left('RECORDER_BOT'), left('t1-0000'), left(STUDENT)] })
    expect((await finished()).status).toBe(200)
    expect(mocks.rpc).toHaveBeenCalledWith('end_lesson', { p_school_id: 's1', p_actor_id: null, p_lesson_id: 'class-1', p_automatic: true })
    expect(mocks.rpc).not.toHaveBeenCalledWith('prepare_live_class_provider_recovery', expect.anything())
    const completed = calls.filter((call) => call.table === 'live_classes' && call.op === 'update' && call.payload?.status === 'completed')
    expect(completed).toHaveLength(1)
  })

  it('still reopens the room when it closed after standing empty', async () => {
    const calls = respond(started, { left: [left('RECORDER_BOT')], joined: [left(STUDENT)] })
    expect((await finished()).status).toBe(200)
    expect(mocks.rpc).not.toHaveBeenCalledWith('end_lesson', expect.anything())
    expect(mocks.rpc).toHaveBeenCalledWith('prepare_live_class_provider_recovery', { p_live_class_id: 'class-1', p_provider_room_id: ROOM })
    // Someone was taught, so the real start is kept.
    expect(calls.filter((call) => call.table === 'live_classes' && call.op === 'update' && 'lesson_started_at' in (call.payload || {}))).toHaveLength(0)
  })

  it('does not end a lesson that was never started when its room closes', async () => {
    respond({ ...liveClass, lesson_started_at: null }, { left: [left(STUDENT)] })
    expect((await finished()).status).toBe(200)
    expect(mocks.rpc).not.toHaveBeenCalledWith('end_lesson', expect.anything())
    expect(mocks.rpc).toHaveBeenCalledWith('prepare_live_class_provider_recovery', expect.anything())
  })

  it('forgets a start when nobody ever got into any room of the lesson', async () => {
    const calls = respond({ ...started, status: 'ready' }, { left: [], joined: [left('RECORDER_BOT')] })
    expect((await finished()).status).toBe(200)
    const cleared = calls.filter((call) => call.table === 'live_classes' && call.op === 'update' && 'lesson_started_at' in (call.payload || {}))
    expect(cleared).toHaveLength(1)
    expect(cleared[0].payload).toEqual({ lesson_started_at: null, lesson_started_by: null, started_at: null })
    expect(cleared[0].eq).toMatchObject({ id: 'class-1', status: 'scheduled' })
  })
})
