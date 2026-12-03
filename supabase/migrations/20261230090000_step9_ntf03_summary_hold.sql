-- NTF-03 / NTF-301: route completed-summary notifications through the shared
-- held-message worker. The prior trigger used a five-minute durable job delay,
-- which could not be undone through the held-message route or participate in
-- same-lesson latest-state arbitration.

CREATE OR REPLACE FUNCTION public.hold_lesson_summary_outbox(
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_release_at timestamptz := pg_catalog.now() + interval '5 minutes';
BEGIN
  IF p_actor_id IS NULL THEN
    RAISE EXCEPTION 'SUMMARY_ACTOR_REQUIRED';
  END IF;

  INSERT INTO public.held_messages (school_id, actor_id, subject_key, event, params, release_at)
  VALUES (
    p_school_id,
    p_actor_id,
    'lesson:' || p_lesson_id::text,
    'lesson_summary_completed',
    pg_catalog.jsonb_build_object('lessonId', p_lesson_id),
    v_release_at
  )
  RETURNING id INTO v_id;

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload, run_at)
  VALUES (
    'release_held_messages',
    'release_held_messages:' || v_id::text || ':window',
    pg_catalog.jsonb_build_object('heldMessageId', v_id, 'schoolId', p_school_id),
    v_release_at
  )
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_lesson_summary_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_day text;
  v_zone text;
BEGIN
  IF NEW.status = 'complete' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'complete') THEN
    PERFORM public.hold_lesson_summary_outbox(NEW.school_id, NEW.completed_by, NEW.lesson_id);
  ELSIF TG_OP = 'UPDATE' AND NEW.status = 'complete' AND OLD.status = 'complete'
    AND NEW.edited_at IS DISTINCT FROM OLD.edited_at AND NEW.edited_at IS NOT NULL THEN
    SELECT COALESCE(timezone, 'UTC') INTO v_zone FROM public.schools WHERE id = NEW.school_id;
    v_day := pg_catalog.to_char(pg_catalog.now() AT TIME ZONE COALESCE(v_zone, 'UTC'), 'YYYY-MM-DD');
    PERFORM public.enqueue_step9_notification(
      'notify_lesson_summary',
      'notify_lesson_summary:edited:' || NEW.school_id::text || ':' || NEW.lesson_id::text || ':' || v_day,
      pg_catalog.jsonb_build_object('schoolId', NEW.school_id, 'lessonId', NEW.lesson_id, 'kind', 'edited')
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lesson_summary_notification_outbox ON public.lesson_summaries;
CREATE TRIGGER lesson_summary_notification_outbox
AFTER INSERT OR UPDATE OF status, edited_at ON public.lesson_summaries
FOR EACH ROW EXECUTE FUNCTION public.queue_lesson_summary_notification();

REVOKE ALL ON FUNCTION public.hold_lesson_summary_outbox(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_lesson_summary_outbox(uuid, uuid, uuid) TO service_role;

-- Canonical lesson cancellation (the lesson-hub path) uses the same held
-- message arbitration. Restoring a lesson cancels its pending cancellation
-- hold without changing the established restore RPC contract.
CREATE OR REPLACE FUNCTION public.hold_lesson_cancellation_outbox(
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_release_at timestamptz := pg_catalog.now() + interval '5 minutes';
BEGIN
  INSERT INTO public.held_messages (school_id, actor_id, subject_key, event, params, release_at)
  VALUES (
    p_school_id, p_actor_id, 'lesson:' || p_lesson_id::text, 'lesson_cancelled',
    pg_catalog.jsonb_build_object('lessonId', p_lesson_id), v_release_at
  )
  RETURNING id INTO v_id;

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload, run_at)
  VALUES (
    'release_held_messages', 'release_held_messages:' || v_id::text || ':window',
    pg_catalog.jsonb_build_object('heldMessageId', v_id, 'schoolId', p_school_id), v_release_at
  )
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_lessons_by_ids(p_school_id uuid, p_actor_id uuid, p_ids uuid[], p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_row public.live_classes%ROWTYPE;
  v_ids uuid[] := '{}';
  v_students uuid[];
BEGIN
  FOR v_row IN
    SELECT * FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id AND lesson.id = ANY (p_ids) AND lesson.status = 'scheduled'
      AND lesson.scheduled_at + lesson.duration_minutes * interval '1 minute' > v_now
    ORDER BY lesson.scheduled_at
    FOR UPDATE
  LOOP
    UPDATE public.live_classes
    SET status = 'cancelled', cancelled_at = v_now, cancelled_by = p_actor_id
    WHERE id = v_row.id;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
    VALUES (p_school_id, v_row.id, 'cancelled', p_actor_id,
      pg_catalog.jsonb_build_object('reason', NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '')));

    v_students := ARRAY(
      SELECT member.student_id FROM public.lesson_students member
      WHERE member.lesson_id = v_row.id AND member.removed_at IS NULL
    );
    IF v_row.course_id IS NOT NULL AND (NOT v_row.students_managed OR pg_catalog.cardinality(v_students) > 0) THEN
      PERFORM public.hold_lesson_cancellation_outbox(p_school_id, p_actor_id, v_row.id);
    END IF;
    v_ids := v_ids || v_row.id;
  END LOOP;
  RETURN pg_catalog.jsonb_build_object('lesson_ids', v_ids, 'cancelled_at', v_now);
END;
$$;

-- The existing restore_lessons RPC changes cancelled -> scheduled. This trigger
-- is deliberately limited to the canonical cancellation event and is therefore
-- the only additional state transition needed to make Restore cancel delivery.
CREATE OR REPLACE FUNCTION public.cancel_lesson_hold_on_restore()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'cancelled' AND NEW.status = 'scheduled' THEN
    UPDATE public.held_messages
    SET status = 'cancelled', updated_at = pg_catalog.now()
    WHERE school_id = NEW.school_id
      AND subject_key = 'lesson:' || NEW.id::text
      AND event = 'lesson_cancelled'
      AND status = 'held';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cancel_lesson_hold_on_restore ON public.live_classes;
CREATE TRIGGER cancel_lesson_hold_on_restore
AFTER UPDATE OF status ON public.live_classes
FOR EACH ROW EXECUTE FUNCTION public.cancel_lesson_hold_on_restore();

REVOKE ALL ON FUNCTION public.hold_lesson_cancellation_outbox(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_lesson_cancellation_outbox(uuid, uuid, uuid) TO service_role;
