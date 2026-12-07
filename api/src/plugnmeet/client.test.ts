import { createHash, createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createEnrolledRoomRequest, createGuestRoomRequest, enrolledLogoutUrl, enrolledRoomFeatures, lessonIdOfRoom, plugNmeet, verifyPlugNmeetWebhook } from './client'

describe('PlugNmeet provider contract', () => {
  it('creates an uncapped enrolled room with data-saving features', () => {
    const request = createEnrolledRoomRequest({ roomId: 'class-1', title: 'Physics', schoolId: 'school-1', courseId: 'course-1' })
    expect(request.max_participants).toBe(1000)
    expect(request.empty_timeout).toBe(900)
    expect(request.metadata.room_features.enable_analytics).toBe(true)
    expect(request.metadata.room_features.recording_features.enable_auto_cloud_recording).toBe(false)
    expect(request.metadata.room_features.recording_features.is_allow_local).toBe(true)
    expect(request.metadata.room_features.allow_screen_share).toBe(true)
    expect(request.metadata.room_features.allow_view_other_webcams).toBe(false)
    expect(request.metadata.room_features.shared_note_pad_features.is_allow).toBe(true)
    expect(request.metadata.room_features.external_media_player_features.is_allow).toBe(true)
    expect(request.metadata.room_features.chat_features.is_allow_file_upload).toBe(false)
    expect(request.metadata.room_features.insights_features.is_allow).toBe(false)
    expect(request.metadata.room_features.insights_features.transcription_features?.is_allow).toBe(false)
    expect(request.metadata.room_features.insights_features.ai_features?.is_allow).toBe(false)
    expect(request.metadata.room_features.insights_features.ai_features?.ai_text_chat_features?.is_allow).toBe(false)
    expect(request.metadata.room_features.insights_features.ai_features?.meeting_summarization_features?.is_allow).toBe(false)
  })

  it('sends people who leave, or whose room closes, to the lesson classroom page, not the dashboard', () => {
    const before = process.env.FRONTEND_URL
    process.env.FRONTEND_URL = 'https://app.example.com/'
    try {
      expect(lessonIdOfRoom('8d606905-4c20-4f06-a3bd-73c727427378-g2')).toBe('8d606905-4c20-4f06-a3bd-73c727427378')
      expect(lessonIdOfRoom('8d606905-4c20-4f06-a3bd-73c727427378')).toBe('8d606905-4c20-4f06-a3bd-73c727427378')
      expect(enrolledLogoutUrl('lesson-1-g3')).toBe('https://app.example.com/class/lesson-1?left=1')
      expect(createEnrolledRoomRequest({ roomId: 'lesson-1-g1', title: 'Biology', schoolId: 's', courseId: null }).metadata.logout_url).toBe('https://app.example.com/class/lesson-1?left=1')
    } finally {
      if (before === undefined) delete process.env.FRONTEND_URL
      else process.env.FRONTEND_URL = before
    }
  })

  it('signs and verifies the exact webhook body', () => {
    const body = JSON.stringify({ id: 'event-1', event: 'room_started' })
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
    // The encoding PlugNMeet sends: base64, not hex. Hex here once let every real webhook be rejected unnoticed.
    const payload = Buffer.from(JSON.stringify({ sha256: createHash('sha256').update(body).digest('base64') })).toString('base64url')
    const signature = createHmac('sha256', 'test-secret').update(`${header}.${payload}`).digest('base64url')
    const authorization = `Bearer ${header}.${payload}.${signature}`
    expect(verifyPlugNmeetWebhook(body, authorization, 'test-secret')).toBe(true)
    expect(verifyPlugNmeetWebhook(`${body} `, authorization, 'test-secret')).toBe(false)
    expect(verifyPlugNmeetWebhook(body, authorization, 'wrong-secret')).toBe(false)
  })

  it('keeps E2EE disabled so tutor audio can be transcribed', () => {
    expect(enrolledRoomFeatures().end_to_end_encryption_features.is_enabled).toBe(false)
  })

  it('creates a guest room with manual cloud recording on the same PlugNmeet server', () => {
    const request = createGuestRoomRequest({ roomId: 'guest-1', title: 'Try class', schoolId: 'school-1', courseId: null })
    expect(request.metadata.room_features.recording_features.is_allow).toBe(true)
    expect(request.metadata.room_features.recording_features.is_allow_cloud).toBe(true)
    expect(request.metadata.room_features.recording_features.enable_auto_cloud_recording).toBe(false)
    expect(request.metadata.room_features.enable_analytics).toBe(false)
    expect(request.metadata.room_features.insights_features.is_allow).toBe(false)
    expect(request.metadata.extra_data.course_id).toBe('')
  })
})

describe('PlugNmeet request deadline (DEV-INT-005)', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

  it('sends every control-plane call with an abort signal', async () => {
    vi.stubEnv('PLUGNMEET_SERVER_URL', 'https://pnm.example')
    vi.stubEnv('PLUGNMEET_API_KEY', 'key')
    vi.stubEnv('PLUGNMEET_API_SECRET', 'secret')
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: true, token: 't' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await plugNmeet.getJoinToken({ room_id: 'r', user_info: { name: 'n', user_id: 'u', is_admin: false } } as any)
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal)
  })
})
