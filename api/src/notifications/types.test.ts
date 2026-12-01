import { describe, expect, it } from 'vitest'
import { notificationEmailEvents } from './types'

describe('notification type contract', () => {
  it('maps every shared notification event to its email template', () => {
    expect(notificationEmailEvents).toEqual({
      live_class_reminder: 'live_class_reminder',
      assignment_deadline: 'assignment_deadline',
      mock_published: 'mock_published',
      submission_graded: 'submission_graded',
      mock_fully_graded: 'mock_fully_graded',
      class_cancelled: 'class_cancellation',
      class_recap_ready: null,
      kavi_draft_ready: null,
      lesson_reminder: 'live_class_reminder',
      lesson_reminder_day: 'live_class_reminder',
      lesson_start_reminder: null,
      lesson_started: null,
      lesson_scheduled: 'lesson_lifecycle',
      lesson_rescheduled: 'lesson_lifecycle',
      lesson_series_changed: 'lesson_lifecycle',
      student_added_to_lesson: 'lesson_lifecycle',
      student_removed_from_lesson: 'lesson_lifecycle',
      lesson_remind: null,
      student_waiting: null,
      lesson_not_started: null,
      starting_check_sent: 'starting_check_sent',
      starting_check_reminder: 'starting_check_reminder',
      starting_check_finished: 'starting_check_finished',
      lesson_summary_completed: null,
      lesson_summary_edited: null,
      lesson_missed: null,
      summary_to_write: 'summary_to_write',
      recording_ready: null,
      recording_failed: null,
      homework_set: 'homework_set',
      homework_due_changed: null,
      homework_reminded: null,
      homework_handed_in: null,
      homework_marked: null,
      homework_redo: null,
      quiz_set: null,
      quiz_finished: null,
    })
  })
})
