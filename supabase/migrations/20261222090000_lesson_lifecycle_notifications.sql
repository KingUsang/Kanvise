-- NTF-201..206: lesson scheduling and roster lifecycle notifications.
-- The application keeps distinct event keys for per-channel idempotency while
-- the durable job/held-message workers resolve current account-scoped state.

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'payment_confirmed', 'enrolment_confirmed',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind',
  'starting_check_sent', 'starting_check_reminder', 'starting_check_finished', 'lesson_start_reminder',
  'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed',
  'student_added_to_lesson', 'student_removed_from_lesson'
));

ALTER TABLE public.push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_event_type_check;
ALTER TABLE public.push_deliveries ADD CONSTRAINT push_deliveries_event_type_check CHECK (event_type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind',
  'starting_check_sent', 'starting_check_reminder', 'starting_check_finished', 'lesson_start_reminder',
  'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed',
  'student_added_to_lesson', 'student_removed_from_lesson'
));
