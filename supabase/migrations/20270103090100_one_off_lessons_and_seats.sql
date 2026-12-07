-- One-off lessons and course seats (owner decisions of 6 Dec 2026; amends
-- 00-decisions section 2 "no one-off lessons" and 04 CW-2 "at least one student").
--
-- A one-off lesson is a normal lesson that sits on a hidden courses row of kind
-- 'lesson_only'. Every list, search, plan and resource query already filters on
-- kind = 'course', so the hidden row never shows up there, and the lesson reads
-- (which join courses by id) keep working.
--
--   public.courses
--     kind          now also allows 'lesson_only'
--     seat_limit    optional cap on students for a paid course (null = no cap)
--   schedule_lessons            accepts lesson_only courses (rest unchanged)
--   cancel_course_lessons       accepts lesson_only courses (rest unchanged)
--   schedule_one_off_lesson     creates the hidden course, its tutor, the students
--                               and one lesson in a single transaction. Admins only
--                               (an independent tutor is the admin of their account).
--                               A paid lesson may start with no student: the payer is
--                               added when the payment is confirmed.
--
-- Rollback (deploy the previous API and web first):
--   DROP FUNCTION IF EXISTS public.schedule_one_off_lesson(uuid, uuid, uuid, text, text, timestamp, integer, uuid[], boolean);
--   DELETE FROM public.courses WHERE kind = 'lesson_only';  -- removes their lessons too (foreign keys)
--   ALTER TABLE public.courses DROP CONSTRAINT courses_kind_values,
--     ADD CONSTRAINT courses_kind_values CHECK (kind IN ('subject', 'course'));
--   ALTER TABLE public.courses DROP COLUMN seat_limit;
--   -- then restore schedule_lessons and cancel_course_lessons from 20261209090000_lessons_model.sql

ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_kind_values;
ALTER TABLE public.courses
  ADD CONSTRAINT courses_kind_values CHECK (kind IN ('subject', 'course', 'lesson_only'));

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS seat_limit integer
    CONSTRAINT courses_seat_limit_range CHECK (seat_limit IS NULL OR seat_limit BETWEEN 1 AND 500);

-- ---------------------------------------------------------------------------
-- schedule_lessons: the same function, with lesson_only allowed.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.schedule_lessons(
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
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_course public.courses%ROWTYPE;
  v_students uuid[];
  v_title text := pg_catalog.btrim(COALESCE(p_title, ''));
  v_series uuid;
  v_ids uuid[];
  v_first timestamptz;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_title = '' OR pg_catalog.char_length(v_title) > 160 THEN RAISE EXCEPTION 'TITLE_REQUIRED'; END IF;
  IF p_duration_minutes IS NULL OR p_duration_minutes < 15 OR p_duration_minutes > 240 THEN RAISE EXCEPTION 'INVALID_DURATION'; END IF;
  IF p_timezone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_timezone) THEN RAISE EXCEPTION 'INVALID_TIMEZONE'; END IF;
  IF p_local_start IS NULL THEN RAISE EXCEPTION 'NOT_IN_FUTURE'; END IF;

  -- Share-lock the course: archiving it waits for this lesson, and the check below stays true.
  SELECT * INTO v_course FROM public.courses WHERE id = p_course_id AND school_id = p_school_id FOR SHARE;
  IF NOT FOUND OR v_course.kind NOT IN ('course', 'lesson_only') OR v_course.is_sample OR v_course.status <> 'active' THEN RAISE EXCEPTION 'COURSE_NOT_AVAILABLE'; END IF;

  -- An agency tutor schedules their own lessons; an admin may choose any tutor of the course.
  IF v_role = 'tutor' AND p_tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_tutor_id IS NULL
     OR NOT public.course_tutor_is_eligible(p_school_id, p_tutor_id)
     OR NOT EXISTS (SELECT 1 FROM public.tutor_course_assignments WHERE school_id = p_school_id AND course_id = p_course_id AND tutor_id = p_tutor_id) THEN
    RAISE EXCEPTION 'TUTOR_NOT_ON_COURSE';
  END IF;

  v_students := ARRAY(SELECT DISTINCT student FROM pg_catalog.unnest(COALESCE(p_student_ids, '{}'::uuid[])) AS student);
  IF pg_catalog.cardinality(v_students) = 0 THEN RAISE EXCEPTION 'STUDENT_REQUIRED'; END IF;
  IF (SELECT pg_catalog.count(DISTINCT enrolment.student_id) FROM public.enrolments enrolment
      WHERE enrolment.school_id = p_school_id AND enrolment.course_id = p_course_id AND enrolment.student_id = ANY (v_students))
     <> pg_catalog.cardinality(v_students) THEN
    RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE';
  END IF;

  IF p_plan_topic_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.plan_topics WHERE id = p_plan_topic_id AND school_id = p_school_id AND course_id = p_course_id
  ) THEN
    RAISE EXCEPTION 'TOPIC_NOT_ON_COURSE';
  END IF;

  SELECT pg_catalog.min(occurrence.scheduled_at) INTO v_first
  FROM public.lesson_occurrences(p_local_start, p_timezone, p_weekdays, p_interval_weeks, p_count, p_until) occurrence;
  IF v_first IS NULL OR v_first <= pg_catalog.now() THEN RAISE EXCEPTION 'NOT_IN_FUTURE'; END IF;

  IF p_weekdays IS NOT NULL AND pg_catalog.cardinality(p_weekdays) > 0 THEN
    INSERT INTO public.lesson_series
      (school_id, course_id, tutor_id, timezone, start_time, duration_minutes, weekdays, interval_weeks, ends_after, ends_on, created_by)
    VALUES
      (p_school_id, p_course_id, p_tutor_id, p_timezone, p_local_start::time, p_duration_minutes,
       ARRAY(SELECT DISTINCT day FROM pg_catalog.unnest(p_weekdays) AS day ORDER BY day), p_interval_weeks, p_count, p_until, p_actor_id)
    RETURNING id INTO v_series;
  END IF;

  WITH made AS (
    INSERT INTO public.live_classes
      (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
       timezone, plan_topic_id, series_id, occurrence_date, tutor_overlap_allowed, students_managed)
    SELECT p_school_id, p_course_id, p_tutor_id, v_title, occurrence.scheduled_at, p_duration_minutes, 'scheduled', p_actor_id,
           'enrolled_learners', p_timezone, p_plan_topic_id, v_series, occurrence.occurrence_date, true, true
    FROM public.lesson_occurrences(p_local_start, p_timezone, p_weekdays, p_interval_weeks, p_count, p_until) occurrence
    RETURNING id, scheduled_at
  )
  SELECT pg_catalog.array_agg(id ORDER BY scheduled_at) INTO v_ids FROM made;

  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  SELECT p_school_id, lesson_id, student_id, p_actor_id
  FROM pg_catalog.unnest(v_ids) AS lesson_id CROSS JOIN pg_catalog.unnest(v_students) AS student_id;

  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  SELECT p_school_id, lesson_id, 'created', p_actor_id,
         pg_catalog.jsonb_build_object('students', pg_catalog.cardinality(v_students), 'repeats', v_series IS NOT NULL)
  FROM pg_catalog.unnest(v_ids) AS lesson_id;

  RETURN pg_catalog.jsonb_build_object('lesson_ids', v_ids, 'series_id', v_series);
END;
$$;

-- ---------------------------------------------------------------------------
-- cancel_course_lessons: the same function, with lesson_only allowed.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.cancel_course_lessons(p_school_id uuid, p_actor_id uuid, p_course_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.lesson_actor_role(p_school_id, p_actor_id) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  PERFORM 1 FROM public.courses WHERE id = p_course_id AND school_id = p_school_id AND kind IN ('course', 'lesson_only') FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COURSE_NOT_AVAILABLE'; END IF;
  RETURN public.cancel_lessons_by_ids(
    p_school_id, p_actor_id,
    ARRAY(SELECT lesson.id FROM public.live_classes lesson WHERE lesson.school_id = p_school_id AND lesson.course_id = p_course_id AND lesson.status = 'scheduled'),
    p_reason
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- One lesson, no visible course.
-- ---------------------------------------------------------------------------

-- p_allow_empty lets a paid lesson be made before anyone has paid: the payer is
-- added to the lesson when the payment is confirmed.
-- Errors: NOT_ALLOWED, TITLE_REQUIRED, INVALID_DURATION, INVALID_TIMEZONE, NOT_IN_FUTURE,
-- TUTOR_NOT_ELIGIBLE, STUDENT_REQUIRED, STUDENT_NOT_FOUND.
CREATE OR REPLACE FUNCTION public.schedule_one_off_lesson(
  p_school_id uuid,
  p_actor_id uuid,
  p_tutor_id uuid,
  p_title text,
  p_timezone text,
  p_local_start timestamp,
  p_duration_minutes integer,
  p_student_ids uuid[],
  p_allow_empty boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_title text := pg_catalog.btrim(COALESCE(p_title, ''));
  v_students uuid[];
  v_student uuid;
  v_course_id uuid;
  v_lesson_id uuid;
  v_at timestamptz;
BEGIN
  IF public.lesson_actor_role(p_school_id, p_actor_id) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_title = '' OR pg_catalog.char_length(v_title) > 160 THEN RAISE EXCEPTION 'TITLE_REQUIRED'; END IF;
  IF p_duration_minutes IS NULL OR p_duration_minutes < 15 OR p_duration_minutes > 240 THEN RAISE EXCEPTION 'INVALID_DURATION'; END IF;
  IF p_timezone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_timezone) THEN RAISE EXCEPTION 'INVALID_TIMEZONE'; END IF;
  IF p_local_start IS NULL THEN RAISE EXCEPTION 'NOT_IN_FUTURE'; END IF;
  v_at := p_local_start AT TIME ZONE p_timezone;
  IF v_at <= pg_catalog.now() THEN RAISE EXCEPTION 'NOT_IN_FUTURE'; END IF;
  IF p_tutor_id IS NULL OR NOT public.course_tutor_is_eligible(p_school_id, p_tutor_id) THEN RAISE EXCEPTION 'TUTOR_NOT_ELIGIBLE'; END IF;

  v_students := ARRAY(SELECT DISTINCT student FROM pg_catalog.unnest(COALESCE(p_student_ids, '{}'::uuid[])) AS student);
  IF pg_catalog.cardinality(v_students) = 0 AND NOT COALESCE(p_allow_empty, false) THEN RAISE EXCEPTION 'STUDENT_REQUIRED'; END IF;

  -- Every student must already belong to this account (a student of the account, or an active learner here).
  FOREACH v_student IN ARRAY v_students LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.user_profiles profile
      WHERE profile.id = v_student AND profile.is_active IS TRUE
        AND (
          (profile.role = 'student' AND profile.school_id = p_school_id)
          OR EXISTS (SELECT 1 FROM public.account_memberships membership
                     WHERE membership.person_id = v_student AND membership.school_id = p_school_id
                       AND membership.role = 'learner' AND membership.status = 'active')
        )
    ) THEN
      RAISE EXCEPTION 'STUDENT_NOT_FOUND';
    END IF;
    INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
    VALUES (v_student, p_school_id, 'active', 'admin_import')
    ON CONFLICT (student_id, school_id) DO UPDATE
      SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now()
      WHERE public.student_centre_memberships.status <> 'active';
  END LOOP;

  INSERT INTO public.courses (school_id, kind, name, slug, is_published, price, created_by)
  VALUES (p_school_id, 'lesson_only', v_title, 'one-off-' || pg_catalog.replace(gen_random_uuid()::text, '-', ''), false, 0, p_actor_id)
  RETURNING id INTO v_course_id;

  INSERT INTO public.tutor_course_assignments (school_id, tutor_id, course_id, assigned_by)
  VALUES (p_school_id, p_tutor_id, v_course_id, p_actor_id);

  IF pg_catalog.cardinality(v_students) > 0 THEN
    INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source, granted_by, imported_at)
    SELECT p_school_id, student_id, v_course_id, NULL, 'admin_import', p_actor_id, pg_catalog.now()
    FROM pg_catalog.unnest(v_students) AS student_id;
  END IF;

  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (p_school_id, v_course_id, p_tutor_id, v_title, v_at, p_duration_minutes, 'scheduled', p_actor_id,
     'enrolled_learners', p_timezone, p_local_start::date, true, true)
  RETURNING id INTO v_lesson_id;

  IF pg_catalog.cardinality(v_students) > 0 THEN
    INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
    SELECT p_school_id, v_lesson_id, student_id, p_actor_id FROM pg_catalog.unnest(v_students) AS student_id;
  END IF;

  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, v_lesson_id, 'created', p_actor_id,
          pg_catalog.jsonb_build_object('students', pg_catalog.cardinality(v_students), 'repeats', false, 'one_off', true));

  IF pg_catalog.cardinality(v_students) > 0 THEN
    PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', p_school_id, v_lesson_id, NULL, NULL);
  END IF;

  RETURN pg_catalog.jsonb_build_object('lesson_ids', pg_catalog.jsonb_build_array(v_lesson_id), 'course_id', v_course_id);
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_one_off_lesson(uuid, uuid, uuid, text, text, timestamp, integer, uuid[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_one_off_lesson(uuid, uuid, uuid, text, text, timestamp, integer, uuid[], boolean) TO service_role;

-- ---------------------------------------------------------------------------
-- A paid course can be created with no students (the payers become the students)
-- and with a seat limit. The function keeps its old behaviour for every existing
-- caller: with the two new arguments left out, at least one student is required.
-- The old 11-argument version is dropped so a call by name stays unambiguous.
--
-- Rollback: DROP the 13-argument function and recreate the 11-argument one from
-- 20261218090100_fix_course_price_and_student_invite_membership.sql.
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.create_product_course(uuid, uuid, text, text, text, text, text, text, boolean, uuid[], uuid[]);

CREATE OR REPLACE FUNCTION public.create_product_course(
  p_school_id uuid,
  p_created_by uuid,
  p_name text,
  p_slug text,
  p_subject text,
  p_level text,
  p_colour text,
  p_description text,
  p_is_trial boolean,
  p_tutor_ids uuid[],
  p_student_ids uuid[],
  p_allow_empty boolean DEFAULT false,
  p_seat_limit integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_course_id uuid;
  v_tutor uuid;
  v_students jsonb := pg_catalog.jsonb_build_object('enrolled', 0, 'pending', 0, 'skipped', 0);
  v_count integer := COALESCE(pg_catalog.cardinality(p_student_ids), 0);
BEGIN
  IF p_tutor_ids IS NULL OR pg_catalog.cardinality(p_tutor_ids) = 0 THEN RAISE EXCEPTION 'TUTOR_REQUIRED'; END IF;
  IF v_count = 0 AND NOT COALESCE(p_allow_empty, false) THEN RAISE EXCEPTION 'STUDENT_REQUIRED'; END IF;
  IF p_seat_limit IS NOT NULL AND (p_seat_limit < 1 OR p_seat_limit > 500) THEN RAISE EXCEPTION 'INVALID_SEAT_LIMIT'; END IF;
  IF p_seat_limit IS NOT NULL AND v_count > p_seat_limit THEN RAISE EXCEPTION 'SEAT_LIMIT_TOO_LOW'; END IF;

  FOR v_tutor IN SELECT DISTINCT pg_catalog.unnest(p_tutor_ids) LOOP
    IF NOT public.course_tutor_is_eligible(p_school_id, v_tutor) THEN RAISE EXCEPTION 'TUTOR_NOT_ELIGIBLE'; END IF;
  END LOOP;

  INSERT INTO public.courses
    (school_id, kind, name, slug, subject, level, colour, description, is_trial, is_published, price, seat_limit, created_by)
  VALUES
    (p_school_id, 'course', pg_catalog.btrim(p_name), p_slug, p_subject, p_level, p_colour, p_description,
     COALESCE(p_is_trial, false), false, 0, p_seat_limit, p_created_by)
  RETURNING id INTO v_course_id;

  INSERT INTO public.tutor_course_assignments (school_id, tutor_id, course_id, assigned_by)
  SELECT DISTINCT p_school_id, tutor_id, v_course_id, p_created_by
  FROM pg_catalog.unnest(p_tutor_ids) AS tutor_id;

  IF v_count > 0 THEN
    v_students := public.attach_students_to_course(p_school_id, p_created_by, v_course_id, p_student_ids);
    IF (v_students ->> 'skipped')::integer > 0 THEN RAISE EXCEPTION 'STUDENT_NOT_FOUND'; END IF;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'course_id', v_course_id,
    'enrolled', (v_students ->> 'enrolled')::integer,
    'pending', (v_students ->> 'pending')::integer
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_product_course(uuid, uuid, text, text, text, text, text, text, boolean, uuid[], uuid[], boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_product_course(uuid, uuid, text, text, text, text, text, text, boolean, uuid[], uuid[], boolean, integer) TO service_role;
