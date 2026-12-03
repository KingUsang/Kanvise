-- Restore the complete notification event contract after the Step 9 forward
-- migrations. The later 20261229 constraint replacement omitted the Kavi
-- event introduced by 20261219, so a clean replay rejected valid Kavi writes.
-- This is append-only: applied migrations are never rewritten.

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'payment_confirmed', 'enrolment_confirmed',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind',
  'lesson_not_held', 'tutor_lesson_message', 'student_lesson_message', 'lesson_link_opened_elsewhere',
  'starting_check_sent', 'starting_check_reminder', 'starting_check_finished', 'lesson_start_reminder',
  'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed', 'student_added_to_lesson', 'student_removed_from_lesson',
  'lesson_summary_completed', 'lesson_summary_edited', 'lesson_missed', 'summary_to_write', 'recording_ready', 'recording_failed',
  'homework_set', 'homework_due_changed', 'homework_reminded', 'homework_handed_in', 'homework_marked', 'homework_redo',
  'quiz_set', 'quiz_finished', 'student_invitation_reminder', 'student_invitation_accepted', 'staff_invitation_accepted',
  'account_access_removed', 'course_assigned', 'course_tutor_changed', 'kavi_draft_ready'
));

ALTER TABLE public.push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_event_type_check;
ALTER TABLE public.push_deliveries ADD CONSTRAINT push_deliveries_event_type_check CHECK (event_type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'submission_graded', 'mock_fully_graded',
  'class_cancelled', 'class_recap_ready', 'lesson_reminder', 'lesson_reminder_day', 'lesson_started',
  'student_waiting', 'lesson_not_started', 'lesson_remind', 'lesson_not_held', 'tutor_lesson_message',
  'student_lesson_message', 'lesson_link_opened_elsewhere', 'starting_check_sent', 'starting_check_reminder',
  'starting_check_finished', 'lesson_start_reminder', 'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed',
  'student_added_to_lesson', 'student_removed_from_lesson', 'lesson_summary_completed', 'lesson_summary_edited',
  'lesson_missed', 'summary_to_write', 'recording_ready', 'recording_failed', 'homework_set', 'homework_due_changed',
  'homework_reminded', 'homework_handed_in', 'homework_marked', 'homework_redo', 'quiz_set', 'quiz_finished',
  'student_invitation_reminder', 'student_invitation_accepted', 'staff_invitation_accepted', 'account_access_removed',
  'course_assigned', 'course_tutor_changed', 'kavi_draft_ready'
));
