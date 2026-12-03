-- Step 9 lesson/classroom exception and assistance notifications (NTF-213--218).
--
-- This is an append-only forward migration. NTF-501 daily Admin summaries and
-- NTF-115 background export email remain explicitly deferred. NTF-218 already
-- uses the account-scoped concern email path; this migration only adds the
-- shared ledger event names used by the other exception workers.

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
  'account_access_removed', 'course_assigned', 'course_tutor_changed'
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
  'course_assigned', 'course_tutor_changed'
));

-- NTF-213 uses the existing five-minute Undo window, but only for a lesson
-- that was already past its end when cancellation was recorded. Future lesson
-- cancellation remains the existing NTF-204 path.
CREATE OR REPLACE FUNCTION public.cancel_lessons_with_exception_outbox(
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid,
  p_scope text,
  p_reason text,
  p_let_students_know boolean
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
  v_lesson_id uuid;
  v_held_id uuid;
  v_release_at timestamptz := pg_catalog.now() + interval '5 minutes';
BEGIN
  v_result := public.cancel_lessons(p_school_id, p_actor_id, p_lesson_id, p_scope, p_reason);
  IF COALESCE(p_let_students_know, false) THEN
    FOR v_lesson_id IN
      SELECT item::uuid
      FROM pg_catalog.jsonb_array_elements_text(COALESCE(v_result -> 'lesson_ids', '[]'::jsonb)) item
      WHERE COALESCE((
        SELECT (activity.details ->> 'not_held')::boolean
        FROM public.lesson_activity activity
        WHERE activity.school_id = p_school_id AND activity.lesson_id = item::uuid
          AND activity.event = 'cancelled'
        ORDER BY activity.created_at DESC
        LIMIT 1
      ), false)
    LOOP
      INSERT INTO public.held_messages (school_id, actor_id, subject_key, event, params, release_at)
      VALUES (
        p_school_id, p_actor_id, 'lesson:' || v_lesson_id::text, 'lesson_cancelled_not_held',
        pg_catalog.jsonb_build_object('lessonId', v_lesson_id), v_release_at
      ) RETURNING id INTO v_held_id;

      INSERT INTO public.durable_jobs (job_type, dedupe_key, payload, run_at)
      VALUES (
        'release_held_messages', 'release_held_messages:' || v_held_id::text || ':window',
        pg_catalog.jsonb_build_object('heldMessageId', v_held_id, 'schoolId', p_school_id), v_release_at
      ) ON CONFLICT (dedupe_key) DO NOTHING;
    END LOOP;
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_lessons_with_exception_outbox(uuid, uuid, uuid, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_lessons_with_exception_outbox(uuid, uuid, uuid, text, text, boolean) TO service_role;
