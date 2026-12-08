-- Two-way Calendly sync (22 payments and booking, Calendly).
--
-- calendly_blocks:      the Calendly booking that stands for a Kanvise lesson, whichever side it started on.
--                       No foreign key to the lesson: a deleted lesson must still be cancelled in Calendly.
-- book_calendly_lesson: a booking made on the tutor's own Calendly becomes a lesson. Calendly already agreed
--                       the time, so Kanvise hours and clashes do not refuse it.
--
-- Rollback: DROP the function, then the table.

CREATE TABLE public.calendly_blocks (
  lesson_id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  tutor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  -- Null while the booking is being made.
  event_uri text UNIQUE,
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL,
  source text NOT NULL CHECK (source IN ('kanvise', 'calendly')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX calendly_blocks_tutor_idx ON public.calendly_blocks (school_id, tutor_id, starts_at);
ALTER TABLE public.calendly_blocks ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.book_calendly_lesson(
  p_school_id uuid, p_tutor_id uuid, p_student_id uuid, p_title text, p_start timestamptz, p_duration integer, p_event_uri text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_zone text;
  v_course_id uuid;
  v_lesson_id uuid;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('book:' || p_tutor_id::text, 0));
  SELECT lesson_id INTO v_lesson_id FROM public.calendly_blocks WHERE event_uri = p_event_uri;
  IF FOUND THEN RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id, 'already', true); END IF;
  IF p_start < pg_catalog.now() - interval '5 minutes' THEN RAISE EXCEPTION 'TOO_SOON'; END IF;

  SELECT COALESCE((SELECT timezone FROM public.booking_settings WHERE school_id = p_school_id AND tutor_id = p_tutor_id), 'Africa/Lagos') INTO v_zone;

  INSERT INTO public.courses (school_id, kind, name, slug, is_published, price, created_by)
  VALUES (p_school_id, 'lesson_only', p_title, 'one-off-' || pg_catalog.replace(gen_random_uuid()::text, '-', ''), false, 0, p_tutor_id)
  RETURNING id INTO v_course_id;
  INSERT INTO public.tutor_course_assignments (school_id, tutor_id, course_id, assigned_by)
  VALUES (p_school_id, p_tutor_id, v_course_id, p_tutor_id);

  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (p_school_id, v_course_id, p_tutor_id, p_title, p_start, p_duration, 'scheduled', p_tutor_id,
     'enrolled_learners', v_zone, (p_start AT TIME ZONE v_zone)::date, true, true)
  RETURNING id INTO v_lesson_id;

  INSERT INTO public.calendly_blocks (lesson_id, school_id, tutor_id, event_uri, starts_at, duration_minutes, source)
  VALUES (v_lesson_id, p_school_id, p_tutor_id, p_event_uri, p_start, p_duration, 'calendly');
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (p_school_id, v_lesson_id, 'created', NULL, p_student_id,
          pg_catalog.jsonb_build_object('one_off', true, 'reason', 'payer_picked', 'source', 'calendly'));

  IF p_student_id IS NOT NULL THEN
    INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source, granted_by, imported_at)
    VALUES (p_school_id, p_student_id, v_course_id, NULL, 'admin_import', p_tutor_id, pg_catalog.now());
    INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
    VALUES (p_school_id, v_lesson_id, p_student_id, p_tutor_id);
    PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', p_school_id, v_lesson_id, p_student_id, NULL);
  END IF;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id);
END;
$$;
REVOKE ALL ON FUNCTION public.book_calendly_lesson(uuid, uuid, uuid, text, timestamptz, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_calendly_lesson(uuid, uuid, uuid, text, timestamptz, integer, text) TO service_role;
