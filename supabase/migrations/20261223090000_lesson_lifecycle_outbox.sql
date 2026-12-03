-- NTF-201..206: keep lesson mutations and their notification intents in one
-- transaction. The API must not acknowledge a committed mutation after losing
-- the only durable delivery enqueue.

CREATE OR REPLACE FUNCTION public.enqueue_lesson_lifecycle_outbox(
  p_event text,
  p_school_id uuid,
  p_lesson_id uuid,
  p_student_id uuid DEFAULT NULL,
  p_series_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES (
    'notify_lesson_lifecycle',
    'notify_lesson_lifecycle:' || p_event || ':' || p_lesson_id::text || ':' || COALESCE(p_student_id::text, p_series_id::text, 'lesson'),
    pg_catalog.jsonb_build_object(
      'event', p_event, 'lessonId', p_lesson_id, 'schoolId', p_school_id,
      'studentId', p_student_id, 'seriesId', p_series_id
    )
  )
  ON CONFLICT (dedupe_key) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.hold_lesson_lifecycle_outbox(
  p_event text,
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid,
  p_series_id uuid DEFAULT NULL,
  p_student_id uuid DEFAULT NULL,
  p_previous_scheduled_at timestamptz DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_release_at timestamptz := pg_catalog.now() + interval '5 minutes';
  v_subject_key text := CASE
    WHEN p_student_id IS NOT NULL THEN 'lesson:' || p_lesson_id::text || ':student:' || p_student_id::text
    WHEN p_series_id IS NOT NULL THEN 'lesson-series:' || p_series_id::text
    ELSE 'lesson:' || p_lesson_id::text
  END;
BEGIN
  INSERT INTO public.held_messages (school_id, actor_id, subject_key, event, params, release_at)
  VALUES (
    p_school_id, p_actor_id, v_subject_key, p_event,
    pg_catalog.jsonb_build_object(
      'lessonId', p_lesson_id, 'seriesId', p_series_id, 'studentId', p_student_id,
      'previousScheduledAt', p_previous_scheduled_at
    ),
    v_release_at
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

CREATE OR REPLACE FUNCTION public.schedule_lessons_with_lifecycle_outbox(
  p_school_id uuid,
  p_actor_id uuid,
  p_course_id uuid,
  p_tutor_id uuid,
  p_title text,
  p_plan_topic_id uuid,
  p_timezone text,
  p_local_start timestamp,
  p_duration_minutes integer,
  p_student_ids uuid[],
  p_weekdays smallint[],
  p_interval_weeks integer,
  p_count integer,
  p_until date
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
  v_first uuid;
  v_series uuid;
BEGIN
  v_result := public.schedule_lessons(
    p_school_id, p_actor_id, p_course_id, p_tutor_id, p_title, p_plan_topic_id,
    p_timezone, p_local_start, p_duration_minutes, p_student_ids, p_weekdays,
    p_interval_weeks, p_count, p_until
  );
  SELECT value::uuid INTO v_first
  FROM pg_catalog.jsonb_array_elements_text(v_result -> 'lesson_ids') value
  LIMIT 1;
  v_series := NULLIF(v_result ->> 'series_id', '')::uuid;
  IF v_first IS NOT NULL THEN
    PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', p_school_id, v_first, NULL, v_series);
  END IF;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_lessons_with_lifecycle_outbox(
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid,
  p_local_start timestamp,
  p_duration_minutes integer,
  p_scope text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
  v_previous timestamptz;
  v_first uuid;
  v_series uuid;
  v_event text;
  v_held uuid;
BEGIN
  SELECT scheduled_at INTO v_previous
  FROM public.live_classes
  WHERE id = p_lesson_id AND school_id = p_school_id;

  v_result := public.reschedule_lessons(
    p_school_id, p_actor_id, p_lesson_id, p_local_start, p_duration_minutes, p_scope
  );
  SELECT value::uuid INTO v_first
  FROM pg_catalog.jsonb_array_elements_text(v_result -> 'lesson_ids') value
  LIMIT 1;
  v_series := NULLIF(v_result ->> 'series_id', '')::uuid;
  IF v_first IS NOT NULL THEN
    v_event := CASE WHEN p_scope = 'following' AND v_series IS NOT NULL
      THEN 'lesson_series_changed' ELSE 'lesson_rescheduled' END;
    v_held := public.hold_lesson_lifecycle_outbox(v_event, p_school_id, p_actor_id, v_first, v_series, NULL, v_previous);
  END IF;
  RETURN v_result || pg_catalog.jsonb_build_object('held_message_id', v_held);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_lesson_students_with_lifecycle_outbox(
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid,
  p_student_ids uuid[]
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
  v_before uuid[];
  v_after uuid[];
  v_student uuid;
  v_held uuid;
  v_held_ids uuid[] := '{}';
BEGIN
  SELECT COALESCE(pg_catalog.array_agg(student_id), '{}'::uuid[]) INTO v_before
  FROM public.lesson_students
  WHERE school_id = p_school_id AND lesson_id = p_lesson_id AND removed_at IS NULL;

  v_result := public.set_lesson_students(p_school_id, p_actor_id, p_lesson_id, p_student_ids);

  SELECT COALESCE(pg_catalog.array_agg(student_id), '{}'::uuid[]) INTO v_after
  FROM public.lesson_students
  WHERE school_id = p_school_id AND lesson_id = p_lesson_id AND removed_at IS NULL;

  FOR v_student IN SELECT pg_catalog.unnest(v_after) EXCEPT SELECT pg_catalog.unnest(v_before)
  LOOP
    PERFORM public.enqueue_lesson_lifecycle_outbox('student_added_to_lesson', p_school_id, p_lesson_id, v_student, NULL);
  END LOOP;

  FOR v_student IN SELECT pg_catalog.unnest(v_before) EXCEPT SELECT pg_catalog.unnest(v_after)
  LOOP
    v_held := public.hold_lesson_lifecycle_outbox('student_removed_from_lesson', p_school_id, p_actor_id, p_lesson_id, NULL, v_student, NULL);
    v_held_ids := v_held_ids || v_held;
  END LOOP;
  RETURN v_result || pg_catalog.jsonb_build_object('held_message_ids', v_held_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_lesson_lifecycle_outbox(text, uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.hold_lesson_lifecycle_outbox(text, uuid, uuid, uuid, uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_lessons_with_lifecycle_outbox(uuid, uuid, uuid, uuid, text, uuid, text, timestamp, integer, uuid[], smallint[], integer, integer, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reschedule_lessons_with_lifecycle_outbox(uuid, uuid, uuid, timestamp, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_lesson_students_with_lifecycle_outbox(uuid, uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_lessons_with_lifecycle_outbox(uuid, uuid, uuid, uuid, text, uuid, text, timestamp, integer, uuid[], smallint[], integer, integer, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.reschedule_lessons_with_lifecycle_outbox(uuid, uuid, uuid, timestamp, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_lesson_students_with_lifecycle_outbox(uuid, uuid, uuid, uuid[]) TO service_role;
