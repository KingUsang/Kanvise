-- Step 9 summary and recording notifications (NTF-301--304, NTF-306--308).
--
-- The source mutations already run in database functions. These transition
-- triggers make the notification intent part of the same transaction, while
-- the durable workers re-read the current lesson, audience, membership and
-- recording state before delivery. NTF-305 (Kavi) and NTF-501 (daily Admin
-- summary) are deliberately not implemented here.

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'payment_confirmed', 'enrolment_confirmed',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind',
  'starting_check_sent', 'starting_check_reminder', 'starting_check_finished', 'lesson_start_reminder',
  'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed',
  'student_added_to_lesson', 'student_removed_from_lesson',
  'lesson_summary_completed', 'lesson_summary_edited', 'lesson_missed', 'summary_to_write',
  'recording_ready', 'recording_failed'
));

ALTER TABLE public.push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_event_type_check;
ALTER TABLE public.push_deliveries ADD CONSTRAINT push_deliveries_event_type_check CHECK (event_type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind',
  'starting_check_sent', 'starting_check_reminder', 'starting_check_finished', 'lesson_start_reminder',
  'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed',
  'student_added_to_lesson', 'student_removed_from_lesson',
  'lesson_summary_completed', 'lesson_summary_edited', 'lesson_missed', 'summary_to_write',
  'recording_ready', 'recording_failed'
));

CREATE OR REPLACE FUNCTION public.enqueue_step9_notification(
  p_job_type text,
  p_dedupe_key text,
  p_payload jsonb,
  p_run_at timestamptz DEFAULT now()
) RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload, run_at)
  VALUES (p_job_type, p_dedupe_key, COALESCE(p_payload, '{}'::jsonb), p_run_at)
  ON CONFLICT (dedupe_key) DO NOTHING;
$$;

-- A completed summary is held for the existing five-minute undo window. The
-- worker checks the summary again, so reopening it prevents delivery. An edit
-- is deduped once per account-local day as required by NTF-302.
CREATE OR REPLACE FUNCTION public.queue_lesson_summary_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_kind text;
  v_day text;
  v_zone text;
BEGIN
  IF NEW.status = 'complete' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'complete') THEN
    PERFORM public.enqueue_step9_notification(
      'notify_lesson_summary',
      'notify_lesson_summary:completed:' || NEW.school_id::text || ':' || NEW.lesson_id::text,
      jsonb_build_object('schoolId', NEW.school_id, 'lessonId', NEW.lesson_id, 'kind', 'completed'),
      now() + interval '5 minutes'
    );
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'complete' AND OLD.status = 'complete'
    AND NEW.edited_at IS DISTINCT FROM OLD.edited_at AND NEW.edited_at IS NOT NULL THEN
    SELECT COALESCE(timezone, 'UTC') INTO v_zone FROM public.schools WHERE id = NEW.school_id;
    v_day := to_char(now() AT TIME ZONE COALESCE(v_zone, 'UTC'), 'YYYY-MM-DD');
    PERFORM public.enqueue_step9_notification(
      'notify_lesson_summary',
      'notify_lesson_summary:edited:' || NEW.school_id::text || ':' || NEW.lesson_id::text || ':' || v_day,
      jsonb_build_object('schoolId', NEW.school_id, 'lessonId', NEW.lesson_id, 'kind', 'edited')
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_lesson_missed_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.missed_at IS NOT NULL AND NEW.missed_let_know AND (TG_OP = 'INSERT' OR OLD.missed_at IS NULL) THEN
    PERFORM public.enqueue_step9_notification(
      'notify_lesson_summary',
      'notify_lesson_missed:' || NEW.school_id::text || ':' || NEW.live_class_id::text,
      jsonb_build_object('schoolId', NEW.school_id, 'lessonId', NEW.live_class_id, 'kind', 'missed')
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_recording_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_school_id uuid;
BEGIN
  IF NEW.status IN ('ready', 'failed') AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    SELECT school_id INTO v_school_id FROM public.live_classes WHERE id = NEW.live_class_id;
    IF v_school_id IS NOT NULL THEN
      PERFORM public.enqueue_step9_notification(
        'notify_recording_lifecycle',
        'notify_recording_lifecycle:' || NEW.id::text || ':' || NEW.status,
        jsonb_build_object('schoolId', v_school_id, 'recordingId', NEW.id, 'status', NEW.status)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lesson_summary_notification_outbox ON public.lesson_summaries;
CREATE TRIGGER lesson_summary_notification_outbox
AFTER INSERT OR UPDATE OF status, edited_at ON public.lesson_summaries
FOR EACH ROW EXECUTE FUNCTION public.queue_lesson_summary_notification();

DROP TRIGGER IF EXISTS lesson_missed_notification_outbox ON public.live_class_recaps;
CREATE TRIGGER lesson_missed_notification_outbox
AFTER INSERT OR UPDATE OF missed_at, missed_let_know ON public.live_class_recaps
FOR EACH ROW EXECUTE FUNCTION public.queue_lesson_missed_notification();

DROP TRIGGER IF EXISTS recording_notification_outbox ON public.live_class_recordings;
CREATE TRIGGER recording_notification_outbox
AFTER INSERT OR UPDATE OF status ON public.live_class_recordings
FOR EACH ROW EXECUTE FUNCTION public.queue_recording_notification();

REVOKE ALL ON FUNCTION public.enqueue_step9_notification(text, text, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
