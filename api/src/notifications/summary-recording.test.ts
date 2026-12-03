import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildLessonSummaryCompletedRequest,
  notifyLessonMissed,
  notifyLessonSummaryCompleted,
  notifyLessonSummaryEdited,
  notifyRecordingFailed,
  notifyRecordingReadyStudentBatch,
  notifyRecordingReadyTutor,
  notifySummaryToWrite,
} from './summary-recording'
import type { HeldMessageRow } from './held-messages'

beforeEach(() => { process.env.FRONTEND_URL = 'https://kanvise.test/' })

const result = {
  event: 'lesson_summary_completed' as const, recipients: 1, inAppCreated: 1, emailsSent: 0,
  emailsAlreadySent: 0, skippedNoEmail: 0, pushSent: 1, pushAlreadySent: 0, pushSkipped: 0,
  switchedOff: 0, failures: [],
}

describe('Step 9 summary and recording triggers', () => {
  it('sends completed summaries to the current included Students with Bell and Push', async () => {
    const deliver = vi.fn(async () => result)
    await notifyLessonSummaryCompleted({ id: 'lesson-1', schoolId: 'school-1', studentIds: ['student-1'], tutorName: 'Michael', lessonDay: 'Monday' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'lesson_summary_completed', recipients: { recipientIds: ['student-1'] },
      body: "Michael added a summary of Monday's lesson.",
      title: "Michael added a summary of Monday's lesson.",
      push: { title: 'Lesson summary ready', url: '/dashboard/student/lessons/lesson-1' },
    }))
  })

  it('builds completed summaries from current state for the held-message releaser', async () => {
    const row: HeldMessageRow = {
      id: 'held-1', school_id: 'school-1', actor_id: 'tutor-1', subject_key: 'lesson:1',
      event: 'lesson_summary_completed', params: { lessonId: 'lesson-1' }, status: 'released',
      release_at: '2026-12-01T10:05:00.000Z', attempts: 1,
    }
    const load = vi.fn(async () => ({
      id: 'lesson-1', schoolId: 'school-1', studentIds: ['student-1'], tutorName: 'Michael',
      lessonDay: 'Monday', kind: 'completed' as const,
    }))
    await expect(buildLessonSummaryCompletedRequest(row, load as any)).resolves.toMatchObject({
      event: 'lesson_summary_completed', recipients: { recipientIds: ['student-1'] },
    })
    expect(load).toHaveBeenCalledWith({ schoolId: 'school-1', lessonId: 'lesson-1', kind: 'completed' })
  })

  it('keeps edited summaries Bell-only and misses optional notices unless requested', async () => {
    const deliver = vi.fn(async () => result)
    await notifyLessonSummaryEdited({ id: 'lesson-1', schoolId: 'school-1', studentIds: ['student-1'], tutorName: 'Michael', lessonDay: 'Monday' }, deliver as any)
    await notifyLessonMissed({ id: 'lesson-2', schoolId: 'school-1', studentIds: ['student-1'], tutorName: 'Michael' }, deliver as any)
    expect(deliver.mock.calls[0][0]).toMatchObject({ event: 'lesson_summary_edited', channels: { push: false } })
    expect(deliver.mock.calls[0][0]).toMatchObject({ push: { url: '/dashboard/student/lessons/lesson-1' } })
    expect(deliver.mock.calls[1][0]).toMatchObject({ event: 'lesson_missed', channels: { push: false } })
  })

  it('uses the Tutor summary row and authenticated summary destination', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'summary_to_write' as const }))
    await notifySummaryToWrite({ id: 'lesson-1', schoolId: 'school-1', tutorId: 'tutor-1', title: 'Algebra', courseName: 'Maths', endedAt: '2026-12-01T10:00:00Z' }, deliver as any)
    const request = deliver.mock.calls[0][0] as any
    expect(request).toMatchObject({ event: 'summary_to_write', recipients: { staffIds: ['tutor-1'] }, channelRules: { push: 'summary_to_write', email: 'summary_to_write' } })
    expect(request.emailInput({ id: 'tutor-1', firstName: 'Casey' })).toEqual(expect.objectContaining({ summaryUrl: 'https://kanvise.test/dashboard/lessons/lesson-1/summary' }))
  })

  it('keeps recording-ready delivery separate for Tutor and eligible Students', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'recording_ready' as const }))
    await notifyRecordingReadyTutor({ id: 'recording-1', schoolId: 'school-1', tutorId: 'tutor-1', title: 'Algebra' }, deliver as any)
    await notifyRecordingReadyStudentBatch({ id: 'recording-1', lessonId: 'lesson-1', schoolId: 'school-1', studentIds: ['student-1'], lessonDay: 'Monday' }, deliver as any)
    expect(deliver.mock.calls[0][0]).toMatchObject({ event: 'recording_ready', recipients: { staffIds: ['tutor-1'] }, channels: { push: false, email: false } })
    expect(deliver.mock.calls[1][0]).toMatchObject({ event: 'recording_ready', recipients: { recipientIds: ['student-1'] }, channels: { push: false, email: false } })
  })

  it('sends recording failure only to the Tutor with the CFG-N push switch', async () => {
    const deliver = vi.fn(async () => ({ ...result, event: 'recording_failed' as const }))
    await notifyRecordingFailed({ id: 'recording-1', schoolId: 'school-1', tutorId: 'tutor-1', title: '4:00 PM' }, deliver as any)
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({
      event: 'recording_failed', recipients: { staffIds: ['tutor-1'] }, channels: { email: false },
      channelRules: { push: 'recording_failed', email: 'always' },
    }))
  })
})
