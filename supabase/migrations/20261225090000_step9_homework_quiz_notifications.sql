-- Step 9 Homework and Quiz notification intents (NTF-401..408).
--
-- Source mutations and durable notification intent are committed together. The
-- worker re-reads the current assignment/quiz, membership and enrolment before
-- delivery, so stale or revoked recipients are dropped rather than notified.

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'payment_confirmed', 'enrolment_confirmed',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind',
  'starting_check_sent', 'starting_check_reminder', 'starting_check_finished', 'lesson_start_reminder',
  'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed', 'student_added_to_lesson', 'student_removed_from_lesson',
  'lesson_summary_completed', 'lesson_summary_edited', 'lesson_missed', 'summary_to_write', 'recording_ready', 'recording_failed',
  'homework_set', 'homework_due_changed', 'homework_reminded', 'homework_handed_in', 'homework_marked', 'homework_redo',
  'quiz_set', 'quiz_finished'
));

ALTER TABLE public.push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_event_type_check;
ALTER TABLE public.push_deliveries ADD CONSTRAINT push_deliveries_event_type_check CHECK (event_type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'submission_graded', 'mock_fully_graded',
  'class_cancelled', 'class_recap_ready', 'lesson_reminder', 'lesson_reminder_day', 'lesson_started',
  'student_waiting', 'lesson_not_started', 'lesson_remind', 'starting_check_sent', 'starting_check_reminder',
  'starting_check_finished', 'lesson_start_reminder', 'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed',
  'student_added_to_lesson', 'student_removed_from_lesson', 'lesson_summary_completed', 'lesson_summary_edited',
  'lesson_missed', 'summary_to_write', 'recording_ready', 'recording_failed',
  'homework_set', 'homework_due_changed', 'homework_reminded', 'homework_handed_in', 'homework_marked', 'homework_redo',
  'quiz_set', 'quiz_finished'
));

-- The Step 7 table originally allowed one reminder ever. The product contract
-- is at most one reminder per student/homework/day.
ALTER TABLE public.homework_reminders ADD COLUMN IF NOT EXISTS reminded_on date NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE public.homework_reminders DROP CONSTRAINT IF EXISTS homework_reminders_pkey;
ALTER TABLE public.homework_reminders ADD CONSTRAINT homework_reminders_pkey PRIMARY KEY (assignment_id, student_id, reminded_on);

-- The first staff hand-in/quiz-finished event is immediate. Later events in
-- the same half-hour are durable group items and are flushed by one scheduled
-- job, so the shared notification ledger key cannot suppress valid arrivals.
CREATE TABLE IF NOT EXISTS public.homework_quiz_notification_groups (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  event_type text NOT NULL CHECK (event_type IN ('homework_handed_in', 'quiz_finished')),
  window_key text NOT NULL,
  item_key text NOT NULL,
  assignment_id uuid,
  quiz_id uuid,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  occurred_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (event_type, school_id, window_key, item_key),
  CONSTRAINT homework_quiz_notification_groups_one_resource CHECK ((assignment_id IS NOT NULL) <> (quiz_id IS NOT NULL)),
  CONSTRAINT homework_quiz_notification_groups_school_assignment_fkey FOREIGN KEY (school_id, assignment_id)
    REFERENCES public.assignments (school_id, id) ON DELETE CASCADE,
  CONSTRAINT homework_quiz_notification_groups_school_quiz_fkey FOREIGN KEY (school_id, quiz_id)
    REFERENCES public.quizzes (school_id, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS homework_quiz_notification_groups_lookup_idx
  ON public.homework_quiz_notification_groups (school_id, event_type, window_key, assignment_id, quiz_id);
ALTER TABLE public.homework_quiz_notification_groups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.homework_quiz_notification_groups FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.homework_quiz_notification_groups TO service_role;

CREATE OR REPLACE FUNCTION public.queue_homework_quiz_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_kind text;
  v_key text;
  v_payload jsonb;
  v_window_start timestamptz := pg_catalog.to_timestamp(floor(extract(epoch FROM pg_catalog.now()) / 1800) * 1800);
  v_window_end timestamptz;
  v_window text;
  v_group_key text;
  v_group_payload jsonb;
  v_group_item_key text;
  v_group_assignment_id uuid;
  v_group_quiz_id uuid;
  v_group_student_id uuid;
BEGIN
  v_window_end := v_window_start + interval '30 minutes';
  v_window := pg_catalog.to_char(v_window_start AT TIME ZONE 'UTC', 'YYYYMMDDHH24MI');
  IF TG_TABLE_NAME = 'assignments' THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.is_published THEN
        v_kind := 'homework_set';
        v_key := 'homework_set:' || NEW.school_id::text || ':' || NEW.id::text;
        v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.id);
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.is_published AND OLD.is_published IS DISTINCT FROM true THEN
        v_kind := 'homework_set';
        v_key := 'homework_set:' || NEW.school_id::text || ':' || NEW.id::text;
        v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.id);
      ELSIF NEW.is_published AND NEW.deadline_at IS DISTINCT FROM OLD.deadline_at THEN
        v_kind := 'homework_due_changed';
        v_key := 'homework_due_changed:' || NEW.school_id::text || ':' || NEW.id::text || ':' || coalesce(NEW.updated_at::text, pg_catalog.now()::text);
        v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.id);
      END IF;
    END IF;
  ELSIF TG_TABLE_NAME = 'submissions' THEN
    IF TG_OP = 'INSERT' THEN
      v_kind := 'homework_handed_in';
      v_key := 'homework_handed_in:immediate:' || NEW.school_id::text || ':' || NEW.id::text || ':' || coalesce(NEW.submitted_at::text, pg_catalog.now()::text);
      v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.assignment_id, 'submissionId', NEW.id, 'submissionVersion', NEW.version, 'windowKey', v_window);
      v_group_item_key := NEW.id::text || ':' || NEW.version::text;
      v_group_assignment_id := NEW.assignment_id;
      v_group_student_id := NEW.student_id;
    ELSIF TG_OP = 'UPDATE' AND OLD.submitted_at IS NULL AND NEW.submitted_at IS NOT NULL THEN
      v_kind := 'homework_handed_in';
      v_key := 'homework_handed_in:immediate:' || NEW.school_id::text || ':' || NEW.id::text || ':' || coalesce(NEW.submitted_at::text, pg_catalog.now()::text);
      v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.assignment_id, 'submissionId', NEW.id, 'submissionVersion', NEW.version, 'windowKey', v_window);
      v_group_item_key := NEW.id::text || ':' || NEW.version::text;
      v_group_assignment_id := NEW.assignment_id;
      v_group_student_id := NEW.student_id;
    ELSIF TG_OP = 'UPDATE' AND OLD.redo_asked_at IS NOT NULL AND NEW.redo_asked_at IS NULL AND NEW.version > OLD.version THEN
      v_kind := 'homework_handed_in';
      v_key := 'homework_handed_in:immediate:' || NEW.school_id::text || ':' || NEW.id::text || ':' || NEW.version::text;
      v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.assignment_id, 'submissionId', NEW.id, 'submissionVersion', NEW.version, 'windowKey', v_window);
      v_group_item_key := NEW.id::text || ':' || NEW.version::text;
      v_group_assignment_id := NEW.assignment_id;
      v_group_student_id := NEW.student_id;
    ELSIF TG_OP = 'UPDATE' AND OLD.reviewed_at IS NULL AND NEW.reviewed_at IS NOT NULL THEN
      v_kind := 'homework_marked';
      v_key := 'homework_marked:' || NEW.school_id::text || ':' || NEW.id::text || ':' || NEW.reviewed_at::text;
      v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.assignment_id, 'submissionId', NEW.id, 'studentId', NEW.student_id);
    ELSIF TG_OP = 'UPDATE' AND OLD.redo_asked_at IS NULL AND NEW.redo_asked_at IS NOT NULL THEN
      v_kind := 'homework_redo';
      v_key := 'homework_redo:' || NEW.school_id::text || ':' || NEW.id::text || ':' || NEW.redo_asked_at::text;
      v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.assignment_id, 'submissionId', NEW.id, 'studentId', NEW.student_id);
    END IF;
  ELSIF TG_TABLE_NAME = 'homework_reminders' THEN
    v_kind := 'homework_reminded';
    v_key := 'homework_reminded:' || NEW.school_id::text || ':' || NEW.assignment_id::text || ':' || NEW.student_id::text || ':' || NEW.reminded_on::text;
    v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'assignmentId', NEW.assignment_id, 'studentId', NEW.student_id);
  ELSIF TG_TABLE_NAME = 'quizzes' AND TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM 'sent' AND NEW.status = 'sent' THEN
    v_kind := 'quiz_set';
    v_key := 'quiz_set:' || NEW.school_id::text || ':' || NEW.id::text;
    v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'quizId', NEW.id);
  ELSIF TG_TABLE_NAME = 'quiz_attempts' AND TG_OP = 'UPDATE' AND OLD.finished_at IS NULL AND NEW.finished_at IS NOT NULL THEN
    v_kind := 'quiz_finished';
    v_key := 'quiz_finished:immediate:' || NEW.school_id::text || ':' || NEW.quiz_id::text || ':' || NEW.id::text;
    v_payload := pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'kind', v_kind, 'quizId', NEW.quiz_id, 'attemptId', NEW.id, 'windowKey', v_window);
    v_group_item_key := NEW.id::text;
    v_group_quiz_id := NEW.quiz_id;
    v_group_student_id := NEW.student_id;
  END IF;

  IF v_kind IS NOT NULL THEN
    PERFORM public.enqueue_step9_notification('notify_homework_quiz', v_key, v_payload);
    IF v_group_item_key IS NOT NULL THEN
      INSERT INTO public.homework_quiz_notification_groups (
        school_id, event_type, window_key, item_key, assignment_id, quiz_id, student_id, occurred_at
      ) VALUES (
        NEW.school_id, v_kind, v_window, v_group_item_key, v_group_assignment_id, v_group_quiz_id, v_group_student_id, pg_catalog.now()
      ) ON CONFLICT DO NOTHING;
      v_group_key := v_kind || ':group:' || NEW.school_id::text || ':' || coalesce(v_group_assignment_id, v_group_quiz_id)::text || ':' || v_window;
      v_group_payload := pg_catalog.jsonb_build_object(
        'schoolId', NEW.school_id, 'kind', v_kind, 'grouped', true, 'windowKey', v_window,
        'assignmentId', v_group_assignment_id, 'quizId', v_group_quiz_id
      );
      PERFORM public.enqueue_step9_notification('notify_homework_quiz', v_group_key, v_group_payload, v_window_end);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS homework_notification_outbox ON public.assignments;
CREATE TRIGGER homework_notification_outbox
AFTER INSERT OR UPDATE OF is_published, deadline_at ON public.assignments
FOR EACH ROW EXECUTE FUNCTION public.queue_homework_quiz_notification();

DROP TRIGGER IF EXISTS homework_submission_notification_outbox ON public.submissions;
CREATE TRIGGER homework_submission_notification_outbox
AFTER INSERT OR UPDATE OF submitted_at, reviewed_at, redo_asked_at ON public.submissions
FOR EACH ROW EXECUTE FUNCTION public.queue_homework_quiz_notification();

DROP TRIGGER IF EXISTS homework_reminder_notification_outbox ON public.homework_reminders;
CREATE TRIGGER homework_reminder_notification_outbox
AFTER INSERT ON public.homework_reminders
FOR EACH ROW EXECUTE FUNCTION public.queue_homework_quiz_notification();

DROP TRIGGER IF EXISTS quiz_notification_outbox ON public.quizzes;
CREATE TRIGGER quiz_notification_outbox
AFTER UPDATE OF status ON public.quizzes
FOR EACH ROW EXECUTE FUNCTION public.queue_homework_quiz_notification();

DROP TRIGGER IF EXISTS quiz_finished_notification_outbox ON public.quiz_attempts;
CREATE TRIGGER quiz_finished_notification_outbox
AFTER UPDATE OF finished_at ON public.quiz_attempts
FOR EACH ROW EXECUTE FUNCTION public.queue_homework_quiz_notification();

REVOKE ALL ON FUNCTION public.queue_homework_quiz_notification() FROM PUBLIC, anon, authenticated;
