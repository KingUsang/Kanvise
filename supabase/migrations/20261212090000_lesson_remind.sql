-- Remind in Lesson tools (07 CR-03, 18 NTF-210): one more notification event, `lesson_remind`.
--
-- Additive only. It widens two CHECK lists so the notification ledgers accept the new event. No rows change, no table
-- is added, and nothing calls update_modified_column() or any helper that only some databases have (DEV-DB-018).
--
-- Rollback (run after no row uses the event):
--   DELETE FROM public.notifications WHERE type = 'lesson_remind';
--   DELETE FROM public.push_deliveries WHERE event_type = 'lesson_remind';
--   then re-add notifications_type_check and push_deliveries_event_type_check as in 20261211090000_classroom_model.sql.

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'payment_confirmed', 'enrolment_confirmed',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind'
));
ALTER TABLE public.push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_event_type_check;
ALTER TABLE public.push_deliveries ADD CONSTRAINT push_deliveries_event_type_check CHECK (event_type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind'
));
