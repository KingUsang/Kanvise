-- One-off lessons stop living on hidden courses.
--
-- Until now a one-off lesson sat on a hidden course (courses.kind = 'lesson_only'), with a tutor assignment and an
-- enrolment for each student, as well as the lesson's own student list (lesson_students). That made a single lesson
-- look like a course in many places. From here a one-off lesson is a lesson with no course whose students are
-- listed on it: live_classes.course_id IS NULL AND live_classes.students_managed. Its tutor is live_classes.tutor_id
-- and its students are its lesson_students rows. An old live class (course_id IS NULL AND NOT students_managed)
-- stays as it was.
--
-- 1. Homework and quizzes may belong to a lesson alone.
-- 2. The functions that made hidden courses make lessons with no course; the ones that refused a lesson with no
--    course now refuse only an old live class.
-- 3. Every existing one-off moves off its hidden course: students missing from its list are added from the
--    course's enrolments, homework and quizzes are tied to the lesson, rows that may point at no course are
--    cleared, and the hidden courses, their tutor assignments and enrolments are removed. Any row the move cannot
--    clear stops the migration.
-- 4. 'lesson_only' is no longer a kind of course.
--
-- Rollback: not automatic. The hidden courses are deleted; restore from backup if this must be undone. The
-- function bodies before this migration are in 20270103090100, 20270103090600, 20270103091000, 20270103091200,
-- 20270103091300 and 20261209090000.

-- 1. Homework and quizzes may belong to a lesson alone.
ALTER TABLE public.assignments ALTER COLUMN course_id DROP NOT NULL;
ALTER TABLE public.quizzes ALTER COLUMN course_id DROP NOT NULL;

-- A lesson set to "enrolled learners" needed a course; a one-off lists its students instead.
ALTER TABLE public.live_classes DROP CONSTRAINT IF EXISTS live_classes_enrolled_requires_course;
ALTER TABLE public.live_classes ADD CONSTRAINT live_classes_enrolled_requires_course
  CHECK (access_mode <> 'enrolled_learners' OR course_id IS NOT NULL OR students_managed);

-- 2. Functions. Homework and quizzes for a one-off lesson go to the people in it.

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




  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (p_school_id, NULL, p_tutor_id, v_title, v_at, p_duration_minutes, 'scheduled', p_actor_id,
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

  -- The tutor hears about a lesson someone else gave them.
  IF p_tutor_id IS DISTINCT FROM p_actor_id THEN
    PERFORM public.enqueue_step9_notification('notify_account_lifecycle',
      'one_off_assigned:' || v_lesson_id::text || ':' || p_tutor_id::text,
      pg_catalog.jsonb_build_object('schoolId', p_school_id, 'kind', 'course_assigned', 'tutorId', p_tutor_id, 'lessonId', v_lesson_id));
  END IF;

  RETURN pg_catalog.jsonb_build_object('lesson_ids', pg_catalog.jsonb_build_array(v_lesson_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.create_booked_lesson(
  p_school_id uuid, p_tutor_id uuid, p_title text, p_duration integer, p_start timestamptz,
  p_student_id uuid, p_actor_id uuid, p_payment_id uuid, p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_settings public.booking_settings;
  v_zone text;
  v_local_start timestamp;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_settings FROM public.booking_settings WHERE school_id = p_school_id AND tutor_id = p_tutor_id;
  v_zone := COALESCE(v_settings.timezone, 'Africa/Lagos');

  -- One booking at a time per tutor, so two people cannot take the same time.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('book:' || p_tutor_id::text, 0));

  PERFORM public.assert_bookable_time(p_school_id, p_tutor_id, p_duration, p_start, 0);
  v_local_start := p_start AT TIME ZONE v_zone;


  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (p_school_id, NULL, p_tutor_id, p_title, p_start, p_duration, 'scheduled', p_actor_id,
     'enrolled_learners', v_zone, v_local_start::date, false, true)
  RETURNING id INTO v_lesson_id;

  -- The student belongs to the account before they take a seat (an enrolment used to do this).
  INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
  VALUES (p_student_id, p_school_id, 'active', 'enrolment')
  ON CONFLICT (student_id, school_id) DO UPDATE SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now();
  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  VALUES (p_school_id, v_lesson_id, p_student_id, p_actor_id);
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (p_school_id, v_lesson_id, 'created', NULL, p_student_id,
          pg_catalog.jsonb_build_object('one_off', true, 'reason', p_reason));
  PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', p_school_id, v_lesson_id, p_student_id, NULL);

  RETURN v_lesson_id;
EXCEPTION WHEN exclusion_violation THEN
  RAISE EXCEPTION 'SLOT_TAKEN';
END;
$$;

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
  v_lesson_id uuid;
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('book:' || p_tutor_id::text, 0));
  SELECT lesson_id INTO v_lesson_id FROM public.calendly_blocks WHERE event_uri = p_event_uri;
  IF FOUND THEN RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id, 'already', true); END IF;
  IF p_start < pg_catalog.now() - interval '5 minutes' THEN RAISE EXCEPTION 'TOO_SOON'; END IF;

  SELECT COALESCE((SELECT timezone FROM public.booking_settings WHERE school_id = p_school_id AND tutor_id = p_tutor_id), 'Africa/Lagos') INTO v_zone;


  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (p_school_id, NULL, p_tutor_id, p_title, p_start, p_duration, 'scheduled', p_tutor_id,
     'enrolled_learners', v_zone, (p_start AT TIME ZONE v_zone)::date, true, true)
  RETURNING id INTO v_lesson_id;

  INSERT INTO public.calendly_blocks (lesson_id, school_id, tutor_id, event_uri, starts_at, duration_minutes, source)
  VALUES (v_lesson_id, p_school_id, p_tutor_id, p_event_uri, p_start, p_duration, 'calendly');
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (p_school_id, v_lesson_id, 'created', NULL, p_student_id,
          pg_catalog.jsonb_build_object('one_off', true, 'reason', 'payer_picked', 'source', 'calendly'));

  IF p_student_id IS NOT NULL THEN
    -- The student belongs to the account before they take a seat (an enrolment used to do this).
    INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
    VALUES (p_student_id, p_school_id, 'active', 'enrolment')
    ON CONFLICT (student_id, school_id) DO UPDATE SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now();
    INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
    VALUES (p_school_id, v_lesson_id, p_student_id, p_tutor_id);
    PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', p_school_id, v_lesson_id, p_student_id, NULL);
  END IF;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.book_paid_lesson_external(p_order_id uuid, p_start timestamptz, p_event_uri text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.payment_orders;
  v_offer public.payment_offers;
  v_zone text;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'successful' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  -- The same Calendly event arriving twice (page and webhook) is one booking.
  IF v_order.calendly_event_uri = p_event_uri AND v_order.lesson_id IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('lesson_id', v_order.lesson_id, 'starts_at', p_start, 'already', true);
  END IF;
  IF v_order.booking_status <> 'awaiting' THEN RAISE EXCEPTION 'ALREADY_BOOKED'; END IF;
  SELECT * INTO v_offer FROM public.payment_offers WHERE id = v_order.offer_id;
  IF NOT FOUND OR v_offer.booking <> 'payer_picks' OR v_offer.booking_source <> 'calendly' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  IF p_start < pg_catalog.now() - interval '5 minutes' THEN RAISE EXCEPTION 'TOO_SOON'; END IF;

  SELECT COALESCE((SELECT timezone FROM public.booking_settings WHERE school_id = v_order.school_id AND tutor_id = v_offer.tutor_id), 'Africa/Lagos') INTO v_zone;


  -- Calendly already agreed this time with the payer, so a clash with a Kanvise lesson is allowed rather than refused.
  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (v_order.school_id, NULL, v_offer.tutor_id, v_offer.title, p_start, v_offer.duration_minutes, 'scheduled', v_offer.created_by,
     'enrolled_learners', v_zone, (p_start AT TIME ZONE v_zone)::date, true, true)
  RETURNING id INTO v_lesson_id;

  -- The student belongs to the account before they take a seat (an enrolment used to do this).
  INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
  VALUES (v_order.student_id, v_order.school_id, 'active', 'enrolment')
  ON CONFLICT (student_id, school_id) DO UPDATE SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now();
  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  VALUES (v_order.school_id, v_lesson_id, v_order.student_id, v_offer.created_by);
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (v_order.school_id, v_lesson_id, 'created', NULL, v_order.student_id,
          pg_catalog.jsonb_build_object('one_off', true, 'reason', 'payer_picked', 'source', 'calendly'));
  PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', v_order.school_id, v_lesson_id, v_order.student_id, NULL);

  UPDATE public.payment_orders
  SET lesson_id = v_lesson_id, booking_status = 'booked', calendly_event_uri = p_event_uri, updated_at = pg_catalog.now()
  WHERE id = v_order.id;

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('payment_booking_confirmed', 'payment_booking_confirmed:' || v_order.id::text || ':' || v_lesson_id::text,
          pg_catalog.jsonb_build_object('orderId', v_order.id, 'lessonId', v_lesson_id))
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id, 'starts_at', p_start);
END;
$$;

CREATE OR REPLACE FUNCTION public.join_lesson_by_open_link(
  p_token_hash text, p_first_name text, p_last_name text, p_link_id uuid, p_link_token_hash text, p_consent boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_link public.lesson_open_links%ROWTYPE;
  v_lesson public.live_classes%ROWTYPE;
  v_reason text;
  v_first text := pg_catalog.btrim(COALESCE(p_first_name, ''));
  v_student uuid;
  v_next integer;
  v_record boolean;
BEGIN
  IF v_first = '' THEN RAISE EXCEPTION 'NAME_REQUIRED'; END IF;
  SELECT * INTO v_link FROM public.lesson_open_links WHERE token_hash = p_token_hash;
  IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('ok', false, 'reason', 'unknown'); END IF;
  -- One joiner at a time, so the room limit holds.
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = v_link.lesson_id FOR UPDATE;
  SELECT * INTO v_link FROM public.lesson_open_links WHERE id = v_link.id;
  v_reason := CASE WHEN v_link.revoked_at IS NOT NULL THEN 'replaced' ELSE public.lesson_open_link_block(v_lesson.id) END;
  IF v_reason IS NOT NULL THEN RETURN pg_catalog.jsonb_build_object('ok', false, 'reason', v_reason); END IF;
  IF (SELECT pg_catalog.count(*) FROM public.lesson_students WHERE lesson_id = v_lesson.id AND removed_at IS NULL) >= 50 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'reason', 'full');
  END IF;

  v_record := v_link.record AND COALESCE((SELECT school.record_lessons FROM public.schools school WHERE school.id = v_lesson.school_id), true);
  IF v_record AND p_consent IS NOT TRUE THEN RETURN pg_catalog.jsonb_build_object('ok', false, 'reason', 'consent_needed'); END IF;

  v_next := public.increment_user_sequence('student');
  IF v_next IS NULL THEN RAISE EXCEPTION 'ID_ALLOCATION_UNAVAILABLE'; END IF;
  INSERT INTO public.user_profiles
    (supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, onboarding_status, onboarding_source, added_by)
  VALUES
    (NULL, v_lesson.school_id, 'student', 'KNV-STU-' || pg_catalog.lpad(v_next::text, 5, '0'),
     pg_catalog.left(v_first, 80), pg_catalog.left(pg_catalog.btrim(COALESCE(p_last_name, '')), 80), NULL,
     'not_invited', 'admin_import', v_lesson.tutor_id)
  RETURNING id INTO v_student;

  INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
  VALUES (v_student, v_lesson.school_id, 'active', 'admin_import')
  ON CONFLICT (student_id, school_id) DO UPDATE SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now();
  IF v_record THEN
    -- Ticked on the name screen by the student or their parent; the consent history trigger keeps the date.
    INSERT INTO public.student_details (school_id, student_id, recording_consent, recording_consent_by, recording_consent_at)
    VALUES (v_lesson.school_id, v_student, true, v_student, pg_catalog.now());
  END IF;
  UPDATE public.live_classes SET students_managed = true WHERE id = v_lesson.id AND NOT students_managed;
  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  VALUES (v_lesson.school_id, v_lesson.id, v_student, v_lesson.tutor_id);
  INSERT INTO public.lesson_join_links (id, school_id, lesson_id, person_id, role, token_hash, created_by)
  VALUES (p_link_id, v_lesson.school_id, v_lesson.id, v_student, 'student', p_link_token_hash, v_lesson.tutor_id);
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, student_id, details)
  VALUES (v_lesson.school_id, v_lesson.id, 'students_changed', v_student,
          pg_catalog.jsonb_build_object('added', 1, 'removed', 0, 'joined_by_link', true));
  RETURN pg_catalog.jsonb_build_object('ok', true, 'lesson_id', v_lesson.id, 'student_id', v_student);
END;
$$;

CREATE OR REPLACE FUNCTION public.lesson_open_link_block(p_lesson_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lesson public.live_classes%ROWTYPE;
BEGIN
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF v_lesson.status = 'cancelled' THEN RETURN 'cancelled'; END IF;
  IF v_lesson.course_id IS NOT NULL OR NOT v_lesson.students_managed THEN
    RETURN 'not_open';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payment_offers offer WHERE offer.lesson_id = p_lesson_id AND offer.status <> 'revoked') THEN
    RETURN 'paid';
  END IF;
  IF NOT (v_lesson.status IN ('starting', 'ready', 'live', 'ending') OR (v_lesson.lesson_started_at IS NOT NULL AND v_lesson.ended_at IS NULL))
     AND pg_catalog.now() > COALESCE(v_lesson.ended_at, v_lesson.scheduled_at + v_lesson.duration_minutes * interval '1 minute') + interval '2 hours' THEN
    RETURN 'expired';
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_lesson_students(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_student_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_students uuid[] := ARRAY(SELECT DISTINCT student FROM pg_catalog.unnest(COALESCE(p_student_ids, '{}'::uuid[])) AS student);
  v_student uuid;
  v_one_off boolean;
  v_added integer;
  v_removed integer;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  -- A one-off lesson has no course and lists its own students; an old live class has neither.
  v_one_off := v_lesson.course_id IS NULL AND v_lesson.students_managed;
  IF (v_lesson.course_id IS NULL AND NOT v_one_off) OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;

  IF v_one_off AND v_role = 'admin' THEN
    FOREACH v_student IN ARRAY v_students LOOP
      CONTINUE WHEN EXISTS (SELECT 1 FROM public.lesson_students WHERE lesson_id = p_lesson_id AND student_id = v_student);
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
  END IF;

  IF pg_catalog.cardinality(v_students) = 0 AND NOT v_one_off THEN RAISE EXCEPTION 'STUDENT_REQUIRED'; END IF;
  IF v_one_off THEN
    -- An admin may add any student of the account (checked above); a tutor may only keep or bring back students the lesson already had.
    IF v_role <> 'admin' AND (SELECT pg_catalog.count(DISTINCT seat.student_id) FROM public.lesson_students seat
        WHERE seat.lesson_id = p_lesson_id AND seat.student_id = ANY (v_students))
       <> pg_catalog.cardinality(v_students) THEN
      RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE';
    END IF;
  ELSIF (SELECT pg_catalog.count(DISTINCT enrolment.student_id) FROM public.enrolments enrolment
      WHERE enrolment.school_id = p_school_id AND enrolment.course_id = v_lesson.course_id AND enrolment.student_id = ANY (v_students))
     <> pg_catalog.cardinality(v_students) THEN
    RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE';
  END IF;

  UPDATE public.lesson_students SET removed_at = pg_catalog.now()
  WHERE lesson_id = p_lesson_id AND school_id = p_school_id AND removed_at IS NULL AND NOT (student_id = ANY (v_students));
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  UPDATE public.live_classes SET students_managed = true WHERE id = p_lesson_id AND NOT students_managed;

  WITH put AS (
    INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
    SELECT p_school_id, p_lesson_id, student, p_actor_id FROM pg_catalog.unnest(v_students) AS student
    ON CONFLICT (lesson_id, student_id) DO UPDATE SET removed_at = NULL, added_at = pg_catalog.now(), added_by = p_actor_id
      WHERE public.lesson_students.removed_at IS NOT NULL
    RETURNING 1
  )
  SELECT pg_catalog.count(*) INTO v_added FROM put;

  IF v_added > 0 OR v_removed > 0 THEN
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
    VALUES (p_school_id, p_lesson_id, 'students_changed', p_actor_id, pg_catalog.jsonb_build_object('added', v_added, 'removed', v_removed));
  END IF;
  RETURN pg_catalog.jsonb_build_object('added', v_added, 'removed', v_removed);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_lesson_tutor(p_school_id uuid, p_actor_id uuid, p_lesson_ids uuid[], p_tutor_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row public.live_classes%ROWTYPE;
  v_ids uuid[] := '{}';
BEGIN
  IF public.lesson_actor_role(p_school_id, p_actor_id) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_lesson_ids IS NULL OR pg_catalog.cardinality(p_lesson_ids) = 0 THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF p_tutor_id IS NULL OR NOT public.course_tutor_is_eligible(p_school_id, p_tutor_id) THEN RAISE EXCEPTION 'TUTOR_NOT_ON_COURSE'; END IF;
  FOR v_row IN
    SELECT * FROM public.live_classes lesson WHERE lesson.school_id = p_school_id AND lesson.id = ANY (p_lesson_ids) ORDER BY lesson.scheduled_at FOR UPDATE
  LOOP
    IF (v_row.course_id IS NULL AND NOT v_row.students_managed) OR v_row.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;
    -- A one-off lesson has no course: any tutor who can teach here may take it (checked above).
    IF v_row.course_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tutor_course_assignments WHERE school_id = p_school_id AND course_id = v_row.course_id AND tutor_id = p_tutor_id) THEN
      RAISE EXCEPTION 'TUTOR_NOT_ON_COURSE';
    END IF;
    UPDATE public.live_classes SET tutor_id = p_tutor_id, tutor_overlap_allowed = true WHERE id = v_row.id;
    -- A one-off lesson has no course assignment to announce it, so its new tutor is told here.
    IF v_row.course_id IS NULL AND v_row.tutor_id IS DISTINCT FROM p_tutor_id AND p_tutor_id IS DISTINCT FROM p_actor_id THEN
      PERFORM public.enqueue_step9_notification('notify_account_lifecycle',
        'one_off_assigned:' || v_row.id::text || ':' || p_tutor_id::text || ':' || pg_catalog.date_part('epoch', pg_catalog.clock_timestamp())::text,
        pg_catalog.jsonb_build_object('schoolId', p_school_id, 'kind', 'course_assigned', 'tutorId', p_tutor_id, 'lessonId', v_row.id));
    END IF;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
    VALUES (p_school_id, v_row.id, 'tutor_changed', p_actor_id, pg_catalog.jsonb_build_object('from', v_row.tutor_id, 'to', p_tutor_id));
    v_ids := v_ids || v_row.id;
  END LOOP;
  IF pg_catalog.cardinality(v_ids) <> pg_catalog.cardinality(ARRAY(SELECT DISTINCT id FROM pg_catalog.unnest(p_lesson_ids) AS id)) THEN
    RAISE EXCEPTION 'LESSON_NOT_FOUND';
  END IF;
  RETURN pg_catalog.jsonb_build_object('lesson_ids', v_ids);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_lessons(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_scope text, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_now timestamptz := pg_catalog.now();
  v_result jsonb;
  v_ids uuid[] := '{}';
  v_skipped integer := 0;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_scope NOT IN ('this', 'following') THEN RAISE EXCEPTION 'INVALID_REPEAT'; END IF;
  IF p_reason IS NOT NULL AND pg_catalog.char_length(p_reason) > 500 THEN RAISE EXCEPTION 'INVALID_REPEAT'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF (v_lesson.course_id IS NULL AND NOT v_lesson.students_managed) OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;

  -- Not held: the end has passed and the lesson never started.
  IF v_lesson.scheduled_at + v_lesson.duration_minutes * interval '1 minute' <= v_now THEN
    UPDATE public.live_classes SET status = 'cancelled', cancelled_at = v_now, cancelled_by = p_actor_id WHERE id = v_lesson.id;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
    VALUES (p_school_id, v_lesson.id, 'cancelled', p_actor_id,
            pg_catalog.jsonb_build_object('reason', NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), ''), 'not_held', true));
    v_ids := ARRAY[v_lesson.id];
  END IF;

  IF v_role = 'tutor' AND p_scope = 'following' AND v_lesson.series_id IS NOT NULL THEN
    SELECT pg_catalog.count(*) INTO v_skipped FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id AND lesson.series_id = v_lesson.series_id AND lesson.status = 'scheduled'
      AND lesson.occurrence_date > v_lesson.occurrence_date AND lesson.tutor_id IS DISTINCT FROM p_actor_id
      AND lesson.scheduled_at + lesson.duration_minutes * interval '1 minute' > v_now;
  END IF;

  -- The shared part cancels only lessons that have not ended, with the notice and the Undo window.
  v_result := public.cancel_lessons_by_ids(
    p_school_id, p_actor_id,
    ARRAY(
      SELECT lesson.id FROM public.live_classes lesson
      WHERE lesson.school_id = p_school_id
        AND (lesson.id = p_lesson_id
             OR (p_scope = 'following' AND v_lesson.series_id IS NOT NULL AND lesson.series_id = v_lesson.series_id
                 AND lesson.occurrence_date > v_lesson.occurrence_date
                 AND (v_role = 'admin' OR lesson.tutor_id IS NOT DISTINCT FROM p_actor_id)))
    ),
    p_reason
  );
  RETURN pg_catalog.jsonb_build_object(
    'lesson_ids', pg_catalog.to_jsonb(v_ids || ARRAY(SELECT pg_catalog.jsonb_array_elements_text(v_result -> 'lesson_ids')::uuid)),
    'cancelled_at', v_now,
    'skipped', v_skipped
  );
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
    IF (v_row.course_id IS NOT NULL OR v_row.students_managed) AND (NOT v_row.students_managed OR pg_catalog.cardinality(v_students) > 0) THEN
      PERFORM public.hold_lesson_cancellation_outbox(p_school_id, p_actor_id, v_row.id);
    END IF;
    v_ids := v_ids || v_row.id;
  END LOOP;
  RETURN pg_catalog.jsonb_build_object('lesson_ids', v_ids, 'cancelled_at', v_now);
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_lessons(
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid,
  p_local_start timestamp,
  p_duration_minutes integer,
  p_scope text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_zone text;
  v_new timestamptz;
  v_delta interval;
  v_row public.live_classes%ROWTYPE;
  v_local timestamp;
  v_ids uuid[] := '{}';
  v_skipped integer := 0;
  v_shift integer;
  v_others integer;
  v_series uuid;
  v_split boolean := false;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_scope NOT IN ('this', 'following') THEN RAISE EXCEPTION 'INVALID_REPEAT'; END IF;
  IF p_duration_minutes IS NOT NULL AND (p_duration_minutes < 15 OR p_duration_minutes > 240) THEN RAISE EXCEPTION 'INVALID_DURATION'; END IF;

  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF (v_lesson.course_id IS NULL AND NOT v_lesson.students_managed) OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;
  IF v_lesson.course_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.courses WHERE id = v_lesson.course_id AND school_id = p_school_id AND status = 'active' AND NOT is_sample) THEN
    RAISE EXCEPTION 'COURSE_NOT_AVAILABLE';
  END IF;

  v_zone := COALESCE(
    v_lesson.timezone,
    (SELECT school.timezone FROM public.schools school WHERE school.id = p_school_id AND EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = school.timezone)),
    'Africa/Lagos'
  );
  IF p_local_start IS NULL THEN RAISE EXCEPTION 'NOT_IN_FUTURE'; END IF;
  v_new := p_local_start AT TIME ZONE v_zone;
  IF v_new <= pg_catalog.now() THEN RAISE EXCEPTION 'NOT_IN_FUTURE'; END IF;
  v_delta := p_local_start - (v_lesson.scheduled_at AT TIME ZONE v_zone);

  IF v_role = 'tutor' AND p_scope = 'following' AND v_lesson.series_id IS NOT NULL THEN
    SELECT pg_catalog.count(*) INTO v_skipped FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id AND lesson.series_id = v_lesson.series_id AND lesson.status = 'scheduled'
      AND lesson.occurrence_date > v_lesson.occurrence_date AND lesson.tutor_id IS DISTINCT FROM p_actor_id;
  END IF;

  FOR v_row IN
    SELECT * FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id
      AND (lesson.id = p_lesson_id
           OR (p_scope = 'following' AND v_lesson.series_id IS NOT NULL AND lesson.series_id = v_lesson.series_id
               AND lesson.status = 'scheduled' AND lesson.occurrence_date > v_lesson.occurrence_date
               AND (v_role = 'admin' OR lesson.tutor_id IS NOT DISTINCT FROM p_actor_id)))
    ORDER BY lesson.scheduled_at
    FOR UPDATE
  LOOP
    IF v_row.id = p_lesson_id THEN
      v_local := p_local_start;
    ELSE
      v_local := (v_row.scheduled_at AT TIME ZONE v_zone) + v_delta;
    END IF;
    UPDATE public.live_classes
    SET scheduled_at = v_local AT TIME ZONE v_zone,
        occurrence_date = CASE WHEN v_row.series_id IS NOT NULL THEN v_local::date ELSE v_row.occurrence_date END,
        duration_minutes = COALESCE(p_duration_minutes, v_row.duration_minutes),
        timezone = v_zone,
        tutor_overlap_allowed = true
    WHERE id = v_row.id;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
    VALUES (p_school_id, v_row.id, 'rescheduled', p_actor_id,
            pg_catalog.jsonb_build_object('from', v_row.scheduled_at, 'to', v_local AT TIME ZONE v_zone, 'timezone', v_zone));
    v_ids := v_ids || v_row.id;
  END LOOP;

  v_series := v_lesson.series_id;
  IF p_scope = 'following' AND v_lesson.series_id IS NOT NULL THEN
    v_shift := p_local_start::date - (v_lesson.scheduled_at AT TIME ZONE v_zone)::date;
    -- Lessons of the series that did not move and still count (a cancelled one does not).
    SELECT pg_catalog.count(*) INTO v_others FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id AND lesson.series_id = v_lesson.series_id
      AND lesson.status <> 'cancelled' AND NOT (lesson.id = ANY (v_ids));
    IF v_others = 0 THEN
      UPDATE public.lesson_series series
      SET start_time = p_local_start::time,
          timezone = v_zone,
          duration_minutes = COALESCE(p_duration_minutes, series.duration_minutes),
          weekdays = ARRAY(
            SELECT DISTINCT (((day - 1 + v_shift) % 7 + 7) % 7 + 1)::smallint AS moved
            FROM pg_catalog.unnest(series.weekdays) AS day ORDER BY moved
          )
      WHERE series.id = v_lesson.series_id AND series.school_id = p_school_id;
    ELSE
      INSERT INTO public.lesson_series
        (school_id, course_id, tutor_id, timezone, start_time, duration_minutes, weekdays, interval_weeks, ends_after, ends_on, created_by)
      SELECT series.school_id, series.course_id, series.tutor_id, v_zone, p_local_start::time,
             COALESCE(p_duration_minutes, series.duration_minutes),
             ARRAY(
               SELECT DISTINCT (((day - 1 + v_shift) % 7 + 7) % 7 + 1)::smallint AS moved
               FROM pg_catalog.unnest(series.weekdays) AS day ORDER BY moved
             ),
             series.interval_weeks, pg_catalog.cardinality(v_ids), NULL, p_actor_id
      FROM public.lesson_series series
      WHERE series.id = v_lesson.series_id AND series.school_id = p_school_id
      RETURNING id INTO v_series;
      UPDATE public.live_classes SET series_id = v_series WHERE school_id = p_school_id AND id = ANY (v_ids);
      v_split := true;
    END IF;
  END IF;

  RETURN pg_catalog.jsonb_build_object('lesson_ids', v_ids, 'timezone', v_zone, 'skipped', v_skipped, 'series_id', v_series, 'series_split', v_split);
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_lessons(p_school_id uuid, p_actor_id uuid, p_lesson_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_row public.live_classes%ROWTYPE;
  v_ids uuid[] := '{}';
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_lesson_ids IS NULL OR pg_catalog.cardinality(p_lesson_ids) = 0 THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  FOR v_row IN
    SELECT * FROM public.live_classes lesson WHERE lesson.school_id = p_school_id AND lesson.id = ANY (p_lesson_ids) ORDER BY lesson.scheduled_at FOR UPDATE
  LOOP
    IF v_role = 'tutor' AND v_row.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
    IF v_row.status <> 'cancelled' OR v_row.cancelled_at IS NULL OR v_row.cancelled_at < pg_catalog.now() - interval '5 minutes'
       OR v_row.scheduled_at + v_row.duration_minutes * interval '1 minute' <= pg_catalog.now()
       OR (v_row.course_id IS NULL AND NOT v_row.students_managed)
       OR (v_row.course_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.courses WHERE id = v_row.course_id AND school_id = p_school_id AND status = 'active')) THEN
      RAISE EXCEPTION 'UNDO_EXPIRED';
    END IF;
    UPDATE public.live_classes SET status = 'scheduled', cancelled_at = NULL, cancelled_by = NULL, tutor_overlap_allowed = true WHERE id = v_row.id;
    UPDATE public.durable_jobs SET status = 'cancelled', updated_at = pg_catalog.now()
    WHERE job_type = 'notify_class_cancelled' AND status = 'pending'
      AND dedupe_key = 'notify_class_cancelled:' || v_row.id::text || ':' || extract(epoch FROM v_row.cancelled_at)::text;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id) VALUES (p_school_id, v_row.id, 'restored', p_actor_id);
    v_ids := v_ids || v_row.id;
  END LOOP;
  IF pg_catalog.cardinality(v_ids) <> pg_catalog.cardinality(ARRAY(SELECT DISTINCT id FROM pg_catalog.unnest(p_lesson_ids) AS id)) THEN
    RAISE EXCEPTION 'LESSON_NOT_FOUND';
  END IF;
  RETURN pg_catalog.jsonb_build_object('lesson_ids', v_ids);
END;
$$;

CREATE OR REPLACE FUNCTION public.close_lesson_without_summary(
  p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_reason text, p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_note text := NULLIF(pg_catalog.btrim(COALESCE(p_note, '')), '');
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_reason IS NOT NULL AND p_reason NOT IN ('trial', 'cut_short', 'covered', 'other') THEN RAISE EXCEPTION 'INVALID_REASON'; END IF;
  IF v_note IS NOT NULL AND (p_reason IS DISTINCT FROM 'other' OR pg_catalog.char_length(v_note) > 200) THEN RAISE EXCEPTION 'INVALID_REASON'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.status NOT IN ('completed', 'interrupted') THEN RAISE EXCEPTION 'LESSON_NOT_RUNNING'; END IF;
  IF (v_lesson.course_id IS NULL AND NOT v_lesson.students_managed) THEN RAISE EXCEPTION 'LESSON_NOT_RUNNING'; END IF;

  INSERT INTO public.live_class_recaps
    (live_class_id, school_id, course_id, tutor_id, status, published_at, closed_without_summary, closed_reason, closed_note, closed_by)
  VALUES
    (p_lesson_id, p_school_id, v_lesson.course_id, v_lesson.tutor_id, 'published', pg_catalog.now(), true, p_reason, v_note, p_actor_id)
  ON CONFLICT (live_class_id) DO UPDATE
    SET status = 'published', published_at = COALESCE(public.live_class_recaps.published_at, pg_catalog.now()),
        closed_without_summary = true, closed_reason = EXCLUDED.closed_reason, closed_note = EXCLUDED.closed_note,
        closed_by = EXCLUDED.closed_by, updated_at = pg_catalog.now()
    WHERE NOT public.live_class_recaps.closed_without_summary AND public.live_class_recaps.published_at IS NULL;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.live_class_recaps WHERE live_class_id = p_lesson_id AND closed_without_summary) THEN
    -- A summary is already published: nothing to close.
    RAISE EXCEPTION 'LESSON_NOT_RUNNING';
  END IF;
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, 'summary_closed', p_actor_id, pg_catalog.jsonb_build_object('reason', p_reason));
  RETURN pg_catalog.jsonb_build_object('closed', true, 'reason', p_reason);
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_lesson_summary(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_summary public.lesson_summaries%ROWTYPE;
  v_proposed integer;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.status NOT IN ('completed', 'interrupted') OR (v_lesson.course_id IS NULL AND NOT v_lesson.students_managed)
     OR EXISTS (SELECT 1 FROM public.live_class_recaps recap WHERE recap.live_class_id = p_lesson_id AND (recap.missed_at IS NOT NULL OR recap.closed_without_summary)) THEN
    RAISE EXCEPTION 'SUMMARY_NOT_AVAILABLE';
  END IF;
  SELECT * INTO v_summary FROM public.lesson_summaries WHERE lesson_id = p_lesson_id FOR UPDATE;
  IF NOT FOUND OR NOT public.lesson_summary_ready(p_lesson_id) THEN RAISE EXCEPTION 'SUMMARY_INCOMPLETE'; END IF;
  IF v_summary.status = 'complete' THEN
    RETURN pg_catalog.jsonb_build_object('completed_at', v_summary.completed_at, 'already', true, 'proposals_added', 0);
  END IF;
  UPDATE public.lesson_summaries
  SET status = 'complete', completed_by = p_actor_id, completed_at = pg_catalog.now(), edited_at = NULL, updated_at = pg_catalog.now()
  WHERE lesson_id = p_lesson_id
  RETURNING * INTO v_summary;
  INSERT INTO public.live_class_recaps (live_class_id, school_id, course_id, tutor_id, status, published_at)
  VALUES (p_lesson_id, p_school_id, v_lesson.course_id, v_lesson.tutor_id, 'published', v_summary.completed_at)
  ON CONFLICT (live_class_id) DO UPDATE
    SET status = 'published', published_at = EXCLUDED.published_at, updated_at = pg_catalog.now();
  v_proposed := public.lesson_summary_propose(p_school_id, p_actor_id, p_lesson_id);
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, 'summary_completed', p_actor_id, '{}'::jsonb);
  RETURN pg_catalog.jsonb_build_object('completed_at', v_summary.completed_at, 'already', false, 'proposals_added', v_proposed);
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_lesson_missed(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_let_know boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.status NOT IN ('completed', 'interrupted') OR (v_lesson.course_id IS NULL AND NOT v_lesson.students_managed) OR v_lesson.lesson_started_at IS NULL
     OR EXISTS (SELECT 1 FROM public.live_class_recaps recap WHERE recap.live_class_id = p_lesson_id
                AND (recap.published_at IS NOT NULL OR recap.closed_without_summary OR recap.missed_at IS NOT NULL))
     OR EXISTS (SELECT 1 FROM public.lesson_summaries summary WHERE summary.lesson_id = p_lesson_id AND summary.status = 'complete') THEN
    RAISE EXCEPTION 'SUMMARY_NOT_AVAILABLE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.attendance_records record WHERE record.live_class_id = p_lesson_id) THEN RAISE EXCEPTION 'NOBODY_CAME_REQUIRED'; END IF;
  INSERT INTO public.live_class_recaps (live_class_id, school_id, course_id, tutor_id, status, missed_at, missed_by, missed_let_know)
  VALUES (p_lesson_id, p_school_id, v_lesson.course_id, v_lesson.tutor_id, 'draft', pg_catalog.now(), p_actor_id, COALESCE(p_let_know, false))
  ON CONFLICT (live_class_id) DO UPDATE
    SET missed_at = pg_catalog.now(), missed_by = p_actor_id, missed_let_know = COALESCE(p_let_know, false), updated_at = pg_catalog.now();
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, 'marked_missed', p_actor_id, pg_catalog.jsonb_build_object('let_know', COALESCE(p_let_know, false)));
  RETURN pg_catalog.jsonb_build_object('missed', true, 'let_know', COALESCE(p_let_know, false));
END;
$$;

CREATE OR REPLACE FUNCTION public.save_lesson_summary(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_body jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_recap public.live_class_recaps%ROWTYPE;
  v_went text := COALESCE(p_body ->> 'went_well', '');
  v_work text := COALESCE(p_body ->> 'work_on', '');
  v_topics uuid[] := ARRAY(SELECT DISTINCT (value)::uuid FROM pg_catalog.jsonb_array_elements_text(COALESCE(p_body -> 'topic_ids', '[]'::jsonb)) AS value);
  v_extra text[] := ARRAY(SELECT pg_catalog.btrim(value) FROM pg_catalog.jsonb_array_elements_text(COALESCE(p_body -> 'extra_covered', '[]'::jsonb)) AS value
                          WHERE pg_catalog.btrim(value) <> '');
  v_status text;
  v_proposed integer := 0;
  v_item jsonb;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.status NOT IN ('completed', 'interrupted') OR (v_lesson.course_id IS NULL AND NOT v_lesson.students_managed) THEN RAISE EXCEPTION 'SUMMARY_NOT_AVAILABLE'; END IF;
  SELECT * INTO v_recap FROM public.live_class_recaps WHERE live_class_id = p_lesson_id;
  IF FOUND AND v_recap.missed_at IS NOT NULL THEN RAISE EXCEPTION 'SUMMARY_NOT_AVAILABLE'; END IF;
  IF pg_catalog.char_length(v_went) > 5000 OR pg_catalog.char_length(v_work) > 5000 OR pg_catalog.cardinality(v_extra) > 20 THEN
    RAISE EXCEPTION 'SUMMARY_TOO_LONG';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.unnest(v_extra) AS line WHERE pg_catalog.char_length(line) > 200) THEN RAISE EXCEPTION 'SUMMARY_TOO_LONG'; END IF;
  IF (SELECT pg_catalog.count(*) FROM public.plan_topics topic
      WHERE topic.id = ANY (v_topics) AND topic.course_id = v_lesson.course_id AND topic.school_id = p_school_id)
     <> pg_catalog.cardinality(v_topics) THEN
    RAISE EXCEPTION 'TOPIC_NOT_FOUND';
  END IF;
  FOR v_item IN
    SELECT item FROM pg_catalog.jsonb_array_elements(COALESCE(p_body -> 'students', '[]'::jsonb)) AS item
    UNION ALL
    SELECT item FROM pg_catalog.jsonb_array_elements(COALESCE(p_body -> 'marks', '[]'::jsonb)) AS item
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.lesson_summary_audience(p_school_id, p_lesson_id) audience WHERE audience.student_id = (v_item ->> 'student_id')::uuid) THEN
      RAISE EXCEPTION 'STUDENT_NOT_ON_LESSON';
    END IF;
  END LOOP;

  -- Write a summary anyway: a lesson closed without one goes back to Awaiting summary.
  IF v_recap.closed_without_summary THEN
    UPDATE public.live_class_recaps
    SET closed_without_summary = false, closed_reason = NULL, closed_note = NULL, closed_by = NULL,
        published_at = NULL, status = 'draft', updated_at = pg_catalog.now()
    WHERE live_class_id = p_lesson_id;
  END IF;

  INSERT INTO public.lesson_summaries (lesson_id, school_id, course_id, went_well, work_on, extra_covered, per_student, no_homework, updated_by)
  VALUES (p_lesson_id, p_school_id, v_lesson.course_id, v_went, v_work, v_extra,
          COALESCE((p_body ->> 'per_student')::boolean, false), COALESCE((p_body ->> 'no_homework')::boolean, false), p_actor_id)
  ON CONFLICT (lesson_id) DO UPDATE
    SET went_well = EXCLUDED.went_well, work_on = EXCLUDED.work_on, extra_covered = EXCLUDED.extra_covered,
        per_student = EXCLUDED.per_student, no_homework = EXCLUDED.no_homework, updated_by = EXCLUDED.updated_by,
        updated_at = pg_catalog.now(),
        edited_at = CASE WHEN public.lesson_summaries.status = 'complete' THEN pg_catalog.now() ELSE NULL END;

  DELETE FROM public.lesson_summary_marks WHERE lesson_id = p_lesson_id;
  DELETE FROM public.lesson_summary_topics WHERE lesson_id = p_lesson_id;
  DELETE FROM public.lesson_summary_students WHERE lesson_id = p_lesson_id;
  INSERT INTO public.lesson_summary_topics (lesson_id, topic_id, school_id)
  SELECT p_lesson_id, topic_id, p_school_id FROM pg_catalog.unnest(v_topics) AS topic_id;
  INSERT INTO public.lesson_summary_marks (school_id, lesson_id, topic_id, student_id, mark)
  SELECT DISTINCT ON (item ->> 'topic_id', item ->> 'student_id') p_school_id, p_lesson_id, (item ->> 'topic_id')::uuid, (item ->> 'student_id')::uuid, item ->> 'mark'
  FROM pg_catalog.jsonb_array_elements(COALESCE(p_body -> 'marks', '[]'::jsonb)) AS item
  WHERE (item ->> 'topic_id')::uuid = ANY (v_topics) AND item ->> 'mark' IN ('got_it', 'needs_more_work');
  INSERT INTO public.lesson_summary_students (school_id, lesson_id, student_id, went_well, work_on, include_anyway)
  SELECT DISTINCT ON (item ->> 'student_id') p_school_id, p_lesson_id, (item ->> 'student_id')::uuid,
         NULLIF(pg_catalog.btrim(COALESCE(item ->> 'went_well', '')), ''), NULLIF(pg_catalog.btrim(COALESCE(item ->> 'work_on', '')), ''),
         COALESCE((item ->> 'include_anyway')::boolean, false)
  FROM pg_catalog.jsonb_array_elements(COALESCE(p_body -> 'students', '[]'::jsonb)) AS item
  WHERE NULLIF(pg_catalog.btrim(COALESCE(item ->> 'went_well', '')), '') IS NOT NULL
     OR NULLIF(pg_catalog.btrim(COALESCE(item ->> 'work_on', '')), '') IS NOT NULL
     OR COALESCE((item ->> 'include_anyway')::boolean, false);

  SELECT status INTO v_status FROM public.lesson_summaries WHERE lesson_id = p_lesson_id;
  IF v_status = 'complete' THEN
    IF NOT public.lesson_summary_ready(p_lesson_id) THEN RAISE EXCEPTION 'SUMMARY_INCOMPLETE'; END IF;
    v_proposed := public.lesson_summary_propose(p_school_id, p_actor_id, p_lesson_id);
  END IF;
  RETURN pg_catalog.jsonb_build_object('status', v_status, 'proposals_added', v_proposed);
END;
$$;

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
  IF NOT FOUND OR v_course.kind <> 'course' OR v_course.is_sample OR v_course.status <> 'active' THEN RAISE EXCEPTION 'COURSE_NOT_AVAILABLE'; END IF;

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

CREATE OR REPLACE FUNCTION public.cancel_course_lessons(p_school_id uuid, p_actor_id uuid, p_course_id uuid, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF public.lesson_actor_role(p_school_id, p_actor_id) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  PERFORM 1 FROM public.courses WHERE id = p_course_id AND school_id = p_school_id AND kind = 'course' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COURSE_NOT_AVAILABLE'; END IF;
  RETURN public.cancel_lessons_by_ids(
    p_school_id, p_actor_id,
    ARRAY(SELECT lesson.id FROM public.live_classes lesson WHERE lesson.school_id = p_school_id AND lesson.course_id = p_course_id AND lesson.status = 'scheduled'),
    p_reason
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.record_telegram_attendance_checkin(
  p_window_id UUID,
  p_telegram_user_id BIGINT,
  p_chat_id BIGINT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_window public.telegram_attendance_windows%ROWTYPE;
  v_identity public.telegram_identities%ROWTYPE;
  v_class public.live_classes%ROWTYPE;
  v_course public.courses%ROWTYPE;
  v_checkin_id UUID;
BEGIN
  SELECT * INTO v_window FROM public.telegram_attendance_windows WHERE id = p_window_id FOR UPDATE;
  IF NOT FOUND OR v_window.status <> 'open' OR v_window.closes_at < now() OR v_window.telegram_chat_id <> p_chat_id THEN
    RAISE EXCEPTION 'ATTENDANCE_WINDOW_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_identity FROM public.telegram_identities
  WHERE school_id = v_window.school_id
    AND telegram_user_id = p_telegram_user_id
    AND reminders_enabled = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TELEGRAM_IDENTITY_NOT_LINKED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_class FROM public.live_classes WHERE id = v_window.live_class_id AND school_id = v_window.school_id;
  SELECT * INTO v_course FROM public.courses WHERE id = v_class.course_id AND school_id = v_window.school_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.lesson_students seat
    WHERE seat.lesson_id = v_class.id AND seat.student_id = v_identity.user_id AND seat.removed_at IS NULL
  ) AND NOT EXISTS (
    SELECT 1 FROM public.enrolments e
    WHERE e.school_id = v_window.school_id
      AND e.student_id = v_identity.user_id
      AND (e.course_id = v_course.id OR e.sub_programme_id = v_course.sub_programme_id OR e.programme_id = v_course.programme_id)
  ) THEN
    RAISE EXCEPTION 'STUDENT_NOT_ENROLLED' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.telegram_attendance_checkins (attendance_window_id, student_id, telegram_user_id)
  VALUES (v_window.id, v_identity.user_id, p_telegram_user_id)
  ON CONFLICT (attendance_window_id, student_id) DO NOTHING
  RETURNING id INTO v_checkin_id;

  IF v_checkin_id IS NOT NULL THEN
    INSERT INTO public.attendance_records (school_id, live_class_id, student_id, joined_at, source)
    VALUES (v_window.school_id, v_window.live_class_id, v_identity.user_id, now(), 'telegram');
  END IF;

  UPDATE public.telegram_identities SET last_interaction_at = now(), updated_at = now() WHERE id = v_identity.id;
  RETURN jsonb_build_object('checked_in', v_checkin_id IS NOT NULL, 'student_id', v_identity.user_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.hand_in_homework(p_school_id uuid, p_student_id uuid, p_assignment_id uuid, p_answer text, p_files jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_hw public.assignments%ROWTYPE;
  v_sub public.submissions%ROWTYPE;
  v_answer text := NULLIF(pg_catalog.btrim(COALESCE(p_answer, '')), '');
  v_files jsonb := COALESCE(p_files, '[]'::jsonb);
  v_count integer;
  v_file jsonb;
  v_pos integer := 0;
BEGIN
  SELECT * INTO v_hw FROM public.assignments
  WHERE id = p_assignment_id AND school_id = p_school_id AND is_published FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.account_memberships
    WHERE school_id = p_school_id AND person_id = p_student_id
      AND role = 'learner' AND status = 'active'
  ) THEN RAISE EXCEPTION 'NOT_ON_HOMEWORK'; END IF;
  IF v_hw.for_student_ids IS NOT NULL AND NOT (p_student_id = ANY (v_hw.for_student_ids)) THEN RAISE EXCEPTION 'NOT_ON_HOMEWORK'; END IF;
  -- Course homework goes to the course's students; homework for a one-off lesson goes to the people in that lesson.
  IF NOT (CASE WHEN v_hw.course_id IS NOT NULL
    THEN EXISTS (SELECT 1 FROM public.enrolments WHERE school_id = p_school_id AND student_id = p_student_id AND course_id = v_hw.course_id)
    ELSE EXISTS (SELECT 1 FROM public.lesson_students seat WHERE seat.school_id = p_school_id AND seat.lesson_id = v_hw.lesson_id
                   AND seat.student_id = p_student_id AND seat.removed_at IS NULL)
  END) THEN
    RAISE EXCEPTION 'NOT_ON_HOMEWORK';
  END IF;
  IF pg_catalog.jsonb_typeof(v_files) <> 'array' THEN RAISE EXCEPTION 'NOTHING_TO_HAND_IN'; END IF;
  v_count := pg_catalog.jsonb_array_length(v_files);
  IF v_count > 10 THEN RAISE EXCEPTION 'TOO_MANY_FILES'; END IF;
  IF v_hw.hand_in_mode = 'files' AND v_answer IS NOT NULL THEN RAISE EXCEPTION 'WRONG_HAND_IN_MODE'; END IF;
  IF v_hw.hand_in_mode = 'text' AND v_count > 0 THEN RAISE EXCEPTION 'WRONG_HAND_IN_MODE'; END IF;
  IF v_count = 0 AND v_answer IS NULL THEN RAISE EXCEPTION 'NOTHING_TO_HAND_IN'; END IF;

  SELECT * INTO v_sub FROM public.submissions WHERE assignment_id = p_assignment_id AND student_id = p_student_id FOR UPDATE;
  IF FOUND THEN
    -- Closed stops new hand-ins; a student who already handed in may still open their own work but not change it.
    IF v_hw.closed_at IS NOT NULL THEN RAISE EXCEPTION 'HOMEWORK_CLOSED'; END IF;
    IF v_sub.reviewed_at IS NOT NULL AND v_sub.redo_asked_at IS NULL THEN RAISE EXCEPTION 'ALREADY_MARKED'; END IF;
    DELETE FROM public.submission_files WHERE submission_id = v_sub.id;
    UPDATE public.submissions
    SET answer_text = v_answer, version = v_sub.version + 1, changed_at = pg_catalog.now(),
        file_key = v_files -> 0 ->> 'file_key', file_name = v_files -> 0 ->> 'file_name',
        redo_asked_at = NULL, redo_note = NULL, reviewed_at = NULL, reviewed_by = NULL, score = NULL, feedback = NULL
    WHERE id = v_sub.id;
  ELSE
    IF v_hw.closed_at IS NOT NULL THEN RAISE EXCEPTION 'HOMEWORK_CLOSED'; END IF;
    INSERT INTO public.submissions (school_id, assignment_id, student_id, answer_text, file_key, file_name, is_late)
    VALUES (p_school_id, p_assignment_id, p_student_id, v_answer, v_files -> 0 ->> 'file_key', v_files -> 0 ->> 'file_name',
      pg_catalog.now() > v_hw.deadline_at)
    RETURNING * INTO v_sub;
  END IF;

  FOR v_file IN SELECT pg_catalog.jsonb_array_elements(v_files) LOOP
    v_pos := v_pos + 1;
    INSERT INTO public.submission_files (school_id, submission_id, position, file_key, file_name, content_type, size_bytes)
    VALUES (p_school_id, v_sub.id, v_pos, v_file ->> 'file_key', v_file ->> 'file_name', v_file ->> 'content_type',
      NULLIF(v_file ->> 'size_bytes', '')::bigint);
  END LOOP;
  SELECT version INTO v_sub.version FROM public.submissions WHERE id = v_sub.id;
  RETURN pg_catalog.jsonb_build_object('status', 'ok', 'submission_id', v_sub.id, 'version', v_sub.version, 'is_late', v_sub.is_late);
END;
$function$

;

CREATE OR REPLACE FUNCTION public.send_quiz(p_school_id uuid, p_quiz_id uuid, p_student_ids uuid[], p_due_at timestamp with time zone, p_show_answers boolean, p_shuffle boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_ids uuid[];
  v_count integer;
BEGIN
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
  IF v_quiz.status <> 'draft' THEN RAISE EXCEPTION 'QUIZ_LOCKED'; END IF;
  IF char_length(pg_catalog.btrim(v_quiz.title)) = 0 THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.quiz_questions WHERE quiz_id = p_quiz_id) THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.quiz_questions q
    WHERE q.quiz_id = p_quiz_id AND (
      -- A one-off lesson has no plan, so its questions have no topic.
      char_length(pg_catalog.btrim(q.body)) = 0 OR (q.topic_id IS NULL AND v_quiz.course_id IS NOT NULL)
      OR (SELECT pg_catalog.count(*) FROM public.quiz_options o WHERE o.question_id = q.id AND char_length(pg_catalog.btrim(o.body)) > 0) < 2
      OR EXISTS (SELECT 1 FROM public.quiz_options o WHERE o.question_id = q.id AND char_length(pg_catalog.btrim(o.body)) = 0)
      OR (SELECT pg_catalog.count(*) FROM public.quiz_options o WHERE o.question_id = q.id AND o.is_correct) <> 1)
  ) THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;

  SELECT pg_catalog.array_agg(DISTINCT e.student_id) INTO v_ids
  FROM (
    SELECT enrolment.student_id FROM public.enrolments enrolment
    WHERE v_quiz.course_id IS NOT NULL AND enrolment.school_id = p_school_id AND enrolment.course_id = v_quiz.course_id
    UNION
    -- A quiz for a one-off lesson goes to the people in that lesson.
    SELECT seat.student_id FROM public.lesson_students seat
    WHERE v_quiz.course_id IS NULL AND seat.school_id = p_school_id AND seat.lesson_id = v_quiz.lesson_id AND seat.removed_at IS NULL
  ) e
  WHERE e.student_id = ANY (COALESCE(p_student_ids, '{}'::uuid[]))
    AND EXISTS (
      SELECT 1 FROM public.account_memberships m
      WHERE m.school_id = p_school_id AND m.person_id = e.student_id
        AND m.role = 'learner' AND m.status = 'active'
    );
  v_count := COALESCE(pg_catalog.cardinality(v_ids), 0);
  IF v_count = 0 THEN RAISE EXCEPTION 'NO_STUDENTS'; END IF;
  IF v_count <> pg_catalog.cardinality(ARRAY(SELECT DISTINCT unnest(p_student_ids))) THEN RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE'; END IF;

  INSERT INTO public.quiz_students (quiz_id, student_id, school_id)
  SELECT p_quiz_id, unnest(v_ids), p_school_id;
  UPDATE public.quizzes
  SET status = 'sent', sent_at = pg_catalog.now(), due_at = p_due_at, show_answers = COALESCE(p_show_answers, true),
      shuffle_options = COALESCE(p_shuffle, true), updated_at = pg_catalog.now()
  WHERE id = p_quiz_id;
  RETURN v_count;
END;
$function$

;

DROP FUNCTION IF EXISTS public.save_quiz_draft(uuid, uuid, uuid, uuid, jsonb);
CREATE OR REPLACE FUNCTION public.save_quiz_draft(p_school_id uuid, p_actor_id uuid, p_course_id uuid, p_quiz_id uuid, p_body jsonb, p_lesson_id uuid DEFAULT NULL)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_id uuid;
  v_q jsonb;
  v_o jsonb;
  v_qid uuid;
  v_qpos integer := 0;
  v_opos integer;
  v_topic uuid;
  v_course_id uuid;
BEGIN
  IF p_quiz_id IS NULL THEN
    IF p_course_id IS NOT NULL THEN
      IF NOT EXISTS (SELECT 1 FROM public.courses WHERE id = p_course_id AND school_id = p_school_id) THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
    -- Without a course, a quiz belongs to a one-off lesson: one with no course that lists its students.
    ELSIF p_lesson_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id
                                             AND course_id IS NULL AND students_managed) THEN
      RAISE EXCEPTION 'QUIZ_NOT_FOUND';
    END IF;
    v_course_id := p_course_id;
    INSERT INTO public.quizzes (school_id, course_id, lesson_id, created_by, title)
    VALUES (p_school_id, p_course_id, p_lesson_id, p_actor_id, pg_catalog.left(COALESCE(pg_catalog.btrim(p_body ->> 'title'), ''), 120))
    RETURNING id INTO v_id;
  ELSE
    SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id AND school_id = p_school_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
    IF v_quiz.status = 'closed' OR EXISTS (SELECT 1 FROM public.quiz_attempts WHERE quiz_id = p_quiz_id) THEN RAISE EXCEPTION 'QUIZ_LOCKED'; END IF;
    v_id := p_quiz_id;
    v_course_id := v_quiz.course_id;
    UPDATE public.quizzes SET title = pg_catalog.left(COALESCE(pg_catalog.btrim(p_body ->> 'title'), ''), 120), updated_at = pg_catalog.now() WHERE id = v_id;
    DELETE FROM public.quiz_questions WHERE quiz_id = v_id;
  END IF;

  IF p_body ? 'questions' AND pg_catalog.jsonb_typeof(p_body -> 'questions') = 'array' THEN
    IF pg_catalog.jsonb_array_length(p_body -> 'questions') > 100 THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
    FOR v_q IN SELECT pg_catalog.jsonb_array_elements(p_body -> 'questions') LOOP
      v_qpos := v_qpos + 1;
      v_topic := NULLIF(v_q ->> 'topic_id', '')::uuid;
      IF v_topic IS NOT NULL AND (v_course_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.plan_topics WHERE id = v_topic AND course_id = v_course_id AND school_id = p_school_id)) THEN
        RAISE EXCEPTION 'TOPIC_NOT_FOUND';
      END IF;
      INSERT INTO public.quiz_questions (quiz_id, school_id, position, body, topic_id, explanation, kavi_drafted, checked)
      VALUES (v_id, p_school_id, v_qpos, pg_catalog.left(COALESCE(v_q ->> 'body', ''), 3000), v_topic,
        pg_catalog.left(COALESCE(v_q ->> 'explanation', ''), 2000),
        COALESCE((v_q ->> 'kavi_drafted')::boolean, false), COALESCE((v_q ->> 'checked')::boolean, false))
      RETURNING id INTO v_qid;
      v_opos := 0;
      IF v_q ? 'options' AND pg_catalog.jsonb_typeof(v_q -> 'options') = 'array' THEN
        IF pg_catalog.jsonb_array_length(v_q -> 'options') > 6 THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
        FOR v_o IN SELECT pg_catalog.jsonb_array_elements(v_q -> 'options') LOOP
          v_opos := v_opos + 1;
          INSERT INTO public.quiz_options (school_id, question_id, position, body, is_correct)
          VALUES (p_school_id, v_qid, v_opos, pg_catalog.left(COALESCE(v_o ->> 'body', ''), 500), COALESCE((v_o ->> 'is_correct')::boolean, false));
        END LOOP;
      END IF;
    END LOOP;
  END IF;
  RETURN v_id;
END;
$function$

;

REVOKE ALL ON FUNCTION public.save_quiz_draft(uuid, uuid, uuid, uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_quiz_draft(uuid, uuid, uuid, uuid, jsonb, uuid) TO service_role;

-- 3. Move every existing one-off off its hidden course.
DO $$
DECLARE
  v_lessons_before bigint := (SELECT pg_catalog.count(*) FROM public.live_classes);
  v_fk record;
  v_nullable boolean;
  v_left bigint;
BEGIN
  CREATE TEMP TABLE hidden_course ON COMMIT DROP AS
  SELECT course.id AS course_id, course.school_id, lesson.id AS lesson_id, lesson.students_managed
  FROM public.courses course
  LEFT JOIN public.live_classes lesson ON lesson.course_id = course.id AND lesson.school_id = course.school_id
  WHERE course.kind = 'lesson_only';

  IF EXISTS (SELECT 1 FROM hidden_course GROUP BY course_id HAVING pg_catalog.count(lesson_id) > 1) THEN
    RAISE EXCEPTION 'A hidden one-off course has more than one lesson';
  END IF;
  IF EXISTS (SELECT 1 FROM hidden_course WHERE lesson_id IS NOT NULL AND NOT students_managed) THEN
    RAISE EXCEPTION 'A one-off lesson does not list its students';
  END IF;

  -- Students enrolled on the hidden course but missing from the lesson's list join it (a removed student stays removed).
  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  SELECT DISTINCT hidden.school_id, hidden.lesson_id, enrolment.student_id, enrolment.granted_by
  FROM hidden_course hidden
  JOIN public.enrolments enrolment ON enrolment.course_id = hidden.course_id AND enrolment.school_id = hidden.school_id
  WHERE hidden.lesson_id IS NOT NULL AND enrolment.student_id IS NOT NULL
  ON CONFLICT (lesson_id, student_id) DO NOTHING;

  -- Homework and quizzes set on a one-off keep it as their lesson.
  UPDATE public.assignments item SET lesson_id = hidden.lesson_id
  FROM hidden_course hidden
  WHERE item.course_id = hidden.course_id AND item.lesson_id IS NULL AND hidden.lesson_id IS NOT NULL;
  UPDATE public.quizzes item SET lesson_id = hidden.lesson_id
  FROM hidden_course hidden
  WHERE item.course_id = hidden.course_id AND item.lesson_id IS NULL AND hidden.lesson_id IS NOT NULL;

  -- Every other row that points at a hidden course: cleared where it may point at no course, otherwise it must not exist.
  FOR v_fk IN
    SELECT DISTINCT constraint_.conrelid::regclass AS tbl, attribute.attname AS col
    FROM pg_catalog.pg_constraint constraint_
    JOIN pg_catalog.pg_attribute attribute
      ON attribute.attrelid = constraint_.conrelid
     AND attribute.attnum = constraint_.conkey[pg_catalog.array_length(constraint_.conkey, 1)]
    WHERE constraint_.contype = 'f' AND constraint_.confrelid = 'public.courses'::regclass
      AND constraint_.conrelid NOT IN ('public.enrolments'::regclass, 'public.tutor_course_assignments'::regclass)
  LOOP
    SELECT NOT attnotnull INTO v_nullable FROM pg_catalog.pg_attribute
    WHERE attrelid = v_fk.tbl AND attname = v_fk.col;
    IF v_nullable THEN
      EXECUTE pg_catalog.format('UPDATE %s SET %I = NULL WHERE %I IN (SELECT course_id FROM hidden_course)', v_fk.tbl, v_fk.col, v_fk.col);
    ELSE
      EXECUTE pg_catalog.format('SELECT pg_catalog.count(*) FROM %s WHERE %I IN (SELECT course_id FROM hidden_course)', v_fk.tbl, v_fk.col)
        INTO v_left;
      IF v_left > 0 THEN
        RAISE EXCEPTION '% rows of %.% still belong to a hidden one-off course', v_left, v_fk.tbl, v_fk.col;
      END IF;
    END IF;
  END LOOP;
  -- Kept without a foreign key, so cleared by name.
  UPDATE public.lesson_summaries SET course_id = NULL WHERE course_id IN (SELECT course_id FROM hidden_course);

  IF EXISTS (SELECT 1 FROM public.live_classes WHERE course_id IN (SELECT course_id FROM hidden_course)) THEN
    RAISE EXCEPTION 'A lesson still belongs to a hidden one-off course';
  END IF;

  DELETE FROM public.enrolments WHERE course_id IN (SELECT course_id FROM hidden_course);
  DELETE FROM public.tutor_course_assignments WHERE course_id IN (SELECT course_id FROM hidden_course);
  DELETE FROM public.courses WHERE id IN (SELECT course_id FROM hidden_course);

  IF (SELECT pg_catalog.count(*) FROM public.live_classes) <> v_lessons_before THEN
    RAISE EXCEPTION 'Moving one-off lessons changed the number of lessons';
  END IF;
  IF EXISTS (SELECT 1 FROM public.courses WHERE kind = 'lesson_only') THEN
    RAISE EXCEPTION 'A hidden one-off course is left';
  END IF;
END;
$$;

-- 4. 'lesson_only' is no longer a kind of course.
ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_kind_values;
ALTER TABLE public.courses ADD CONSTRAINT courses_kind_values CHECK (kind IN ('subject', 'course'));
