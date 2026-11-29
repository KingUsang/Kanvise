-- Lessons data model and commands (05 LW-1 to LW-3, LP-01 to LP-04, 20 DM-06, DM-10).
--
-- A lesson stays a live_classes row. This migration adds what the new Lessons
-- and Calendar pages need around it, and the commands that change lessons in
-- one transaction each, so a lesson is never half saved.
--
-- live_classes gains:
--   timezone                 the zone the lesson was planned in (null on older rows: the account zone)
--   plan_topic_id            the course plan topic it teaches (composite FK, SET NULL)
--   series_id                the lesson_series row when the lesson repeats
--   cancelled_at/by          so the page can say "cancelled on 25 Nov" and Undo can be checked
--   tutor_overlap_allowed    a tutor clash is a warning, not a block (05 LW-2), so lessons made
--                            by these commands are left out of live_classes_tutor_time_no_overlap.
--                            Older rows keep the false default and stay protected, so the old
--                            create routes behave as before. See "Code against docs" below.
--   students_managed         true once the lesson's students are kept in lesson_students (set by
--                            schedule_lessons and set_lesson_students). False on every older lesson,
--                            which belongs to every enrolled student of its course. The read paths
--                            use this flag, never "the lesson has no rows", so erasing the only
--                            student of a lesson cannot turn it into a lesson for the whole course.
-- New tables (service_role only, no policies, like every table since the tenancy work):
--   lesson_series, lesson_students, lesson_activity, lesson_notes
-- New functions (SECURITY DEFINER, search_path empty, service_role only):
--   lesson_actor_role, lesson_occurrences, lesson_clashes, schedule_lessons, reschedule_lessons,
--   cancel_lessons_by_ids, cancel_lessons, cancel_course_lessons, restore_lessons,
--   set_lesson_students, set_lesson_tutor, save_lesson_notes, erase_student_lesson_data
--
-- Errors are plain codes in the message (the API maps them): NOT_ALLOWED, LESSON_NOT_FOUND,
-- LESSON_NOT_EDITABLE, COURSE_NOT_AVAILABLE, TUTOR_NOT_ON_COURSE, STUDENT_REQUIRED,
-- STUDENT_NOT_ON_COURSE, TOPIC_NOT_ON_COURSE, TITLE_REQUIRED, INVALID_DURATION, INVALID_TIMEZONE,
-- INVALID_REPEAT, TOO_MANY_LESSONS, NOT_IN_FUTURE, UNDO_EXPIRED, NOTES_TOO_LONG.
--
-- Code against docs:
--   * 05 LW-2 says a tutor clash only warns. The old rule refused two overlapping scheduled or live
--     lessons for one tutor. The constraint is recreated with one more condition
--     (NOT tutor_overlap_allowed) so only lessons made by the old paths are still refused.
--   * 20 DM-06 stores planned/not_held/awaiting_summary/missed/complete. The classroom, webhooks and
--     jobs read the eight stored values, so those stay. The API works out the new words when it
--     reads (api/src/lib/lesson-status.ts). Nothing here marks a lesson not_held; a scheduled lesson
--     whose end has passed is shown as Not held.
--   * 20 DM-06 puts a series on the lesson. The old class_timetable_slots model needs a published
--     slot and one series per weekday and time, so lesson_series is used instead (one row per
--     repeat rule). class_timetable_slots and class_timetables are not touched.
--
-- Rollback (deploy the previous API and web first). Export lesson_students and lesson_notes
-- first if lessons were made with them (COPY ... TO), because the tables are dropped:
--   DROP FUNCTION IF EXISTS public.erase_student_lesson_data(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.save_lesson_notes(uuid, uuid, uuid, text);
--   DROP FUNCTION IF EXISTS public.set_lesson_tutor(uuid, uuid, uuid[], uuid);
--   DROP FUNCTION IF EXISTS public.set_lesson_students(uuid, uuid, uuid, uuid[]);
--   DROP FUNCTION IF EXISTS public.restore_lessons(uuid, uuid, uuid[]);
--   DROP FUNCTION IF EXISTS public.cancel_course_lessons(uuid, uuid, uuid, text);
--   DROP FUNCTION IF EXISTS public.cancel_lessons(uuid, uuid, uuid, text, text);
--   DROP FUNCTION IF EXISTS public.cancel_lessons_by_ids(uuid, uuid, uuid[], text);
--   DROP FUNCTION IF EXISTS public.reschedule_lessons(uuid, uuid, uuid, timestamp, integer, text);
--   DROP FUNCTION IF EXISTS public.schedule_lessons(uuid, uuid, uuid, uuid, text, uuid, text, timestamp, integer, uuid[], smallint[], integer, integer, date);
--   DROP FUNCTION IF EXISTS public.lesson_clashes(uuid, uuid, uuid[], timestamptz[], integer, uuid[]);
--   DROP FUNCTION IF EXISTS public.lesson_occurrences(timestamp, text, smallint[], integer, integer, date);
--   DROP FUNCTION IF EXISTS public.lesson_actor_role(uuid, uuid);
--   DROP TABLE IF EXISTS public.lesson_notes;
--   DROP TABLE IF EXISTS public.lesson_activity;
--   DROP TABLE IF EXISTS public.lesson_students;
--   -- Put the old tutor overlap rule back (cancel or move any lessons that overlap first, or this fails):
--   ALTER TABLE public.live_classes DROP CONSTRAINT live_classes_tutor_time_no_overlap;
--   ALTER TABLE public.live_classes ADD CONSTRAINT live_classes_tutor_time_no_overlap
--     EXCLUDE USING gist (tutor_id WITH =,
--       tsrange(scheduled_at AT TIME ZONE 'UTC', (scheduled_at AT TIME ZONE 'UTC') + duration_minutes * interval '1 minute', '[)') WITH &&)
--     WHERE (status IN ('scheduled', 'live'));
--   DROP INDEX IF EXISTS public.idx_live_classes_school_time;
--   DROP INDEX IF EXISTS public.idx_live_classes_series;
--   ALTER TABLE public.live_classes
--     DROP COLUMN students_managed, DROP COLUMN tutor_overlap_allowed, DROP COLUMN cancelled_by, DROP COLUMN cancelled_at,
--     DROP COLUMN series_id, DROP COLUMN plan_topic_id, DROP COLUMN timezone;
--   DROP TABLE IF EXISTS public.lesson_series;

-- ---------------------------------------------------------------------------
-- Series
-- ---------------------------------------------------------------------------

CREATE TABLE public.lesson_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  tutor_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  timezone text NOT NULL CHECK (char_length(timezone) BETWEEN 1 AND 64),
  start_time time NOT NULL,
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 15 AND 240),
  weekdays smallint[] NOT NULL CHECK (cardinality(weekdays) BETWEEN 1 AND 7),
  interval_weeks integer NOT NULL CHECK (interval_weeks BETWEEN 1 AND 8),
  ends_after integer CHECK (ends_after IS NULL OR ends_after BETWEEN 1 AND 52),
  ends_on date,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lesson_series_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT lesson_series_one_end CHECK (num_nonnulls(ends_after, ends_on) = 1),
  CONSTRAINT lesson_series_school_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses (school_id, id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------------
-- live_classes
-- ---------------------------------------------------------------------------

ALTER TABLE public.live_classes
  ADD COLUMN timezone text CHECK (timezone IS NULL OR char_length(timezone) BETWEEN 1 AND 64),
  ADD COLUMN plan_topic_id uuid,
  ADD COLUMN series_id uuid,
  ADD COLUMN cancelled_at timestamptz,
  ADD COLUMN cancelled_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN tutor_overlap_allowed boolean NOT NULL DEFAULT false,
  -- Existing rows get false (the default), which is right: no older lesson has lesson_students rows.
  ADD COLUMN students_managed boolean NOT NULL DEFAULT false;

ALTER TABLE public.live_classes
  ADD CONSTRAINT live_classes_school_plan_topic_fkey FOREIGN KEY (school_id, plan_topic_id)
    REFERENCES public.plan_topics (school_id, id) ON DELETE SET NULL (plan_topic_id),
  ADD CONSTRAINT live_classes_school_series_fkey FOREIGN KEY (school_id, series_id)
    REFERENCES public.lesson_series (school_id, id) ON DELETE SET NULL (series_id);

-- A tutor clash is a warning (05 LW-2). Lessons made by the lesson commands carry
-- tutor_overlap_allowed = true and are not part of this rule; older rows still are.
ALTER TABLE public.live_classes DROP CONSTRAINT live_classes_tutor_time_no_overlap;
ALTER TABLE public.live_classes
  ADD CONSTRAINT live_classes_tutor_time_no_overlap
  EXCLUDE USING gist (
    tutor_id WITH =,
    tsrange(
      scheduled_at AT TIME ZONE 'UTC',
      (scheduled_at AT TIME ZONE 'UTC') + duration_minutes * interval '1 minute',
      '[)'
    ) WITH &&
  )
  WHERE (status IN ('scheduled', 'live') AND NOT tutor_overlap_allowed);

CREATE INDEX idx_live_classes_school_time ON public.live_classes (school_id, scheduled_at);
CREATE INDEX idx_live_classes_series ON public.live_classes (series_id, occurrence_date) WHERE series_id IS NOT NULL;
CREATE INDEX idx_live_classes_tutor_time ON public.live_classes (school_id, tutor_id, scheduled_at);

-- ---------------------------------------------------------------------------
-- Students, activity, notes
-- ---------------------------------------------------------------------------

CREATE TABLE public.lesson_students (
  school_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  student_id uuid NOT NULL,
  added_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  added_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (lesson_id, student_id),
  CONSTRAINT lesson_students_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT lesson_students_membership_fkey FOREIGN KEY (student_id, school_id)
    REFERENCES public.account_memberships (person_id, school_id) ON DELETE CASCADE
);
CREATE INDEX lesson_students_student_idx ON public.lesson_students (school_id, student_id, lesson_id) WHERE removed_at IS NULL;

CREATE TABLE public.lesson_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  event text NOT NULL CHECK (event IN (
    'created', 'rescheduled', 'cancelled', 'restored', 'students_changed', 'tutor_changed',
    'started', 'joined', 'left', 'ended', 'restarted'
  )),
  actor_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  -- The student an event is about, when it is about one (joined, left). Cleared when the student is erased.
  student_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lesson_activity_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE
);
CREATE INDEX lesson_activity_lesson_idx ON public.lesson_activity (lesson_id, created_at);
CREATE INDEX lesson_activity_student_idx ON public.lesson_activity (school_id, student_id) WHERE student_id IS NOT NULL;

CREATE TABLE public.lesson_notes (
  school_id uuid NOT NULL,
  lesson_id uuid PRIMARY KEY,
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 20000),
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lesson_notes_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE
);

ALTER TABLE public.lesson_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_series, public.lesson_students, public.lesson_activity, public.lesson_notes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lesson_series, public.lesson_students, public.lesson_activity, public.lesson_notes TO service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- 'admin' or 'tutor' for an active member of the account, otherwise null.
CREATE OR REPLACE FUNCTION public.lesson_actor_role(p_school_id uuid, p_actor_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT membership.role
  FROM public.account_memberships membership
  JOIN public.user_profiles person ON person.id = membership.person_id
  WHERE membership.person_id = p_actor_id
    AND membership.school_id = p_school_id
    AND membership.status = 'active'
    AND membership.role IN ('admin', 'tutor')
    AND person.is_active IS TRUE
  LIMIT 1;
$$;

-- The start of each lesson of a repeat, as instants. The wall time in the zone is kept, so a
-- series does not drift across a clock change. p_weekdays null means one lesson. A repeat ends
-- after p_count lessons or on p_until (exactly one of them), and has at most 52 lessons.
CREATE OR REPLACE FUNCTION public.lesson_occurrences(
  p_local_start timestamp,
  p_timezone text,
  p_weekdays smallint[],
  p_interval_weeks integer,
  p_count integer,
  p_until date
)
RETURNS TABLE (n integer, occurrence_date date, scheduled_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_first date := p_local_start::date;
  v_time time := p_local_start::time;
  v_week0 date;
  v_days smallint[];
  v_day smallint;
  v_date date;
  v_n integer := 0;
  v_week integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_timezone) THEN RAISE EXCEPTION 'INVALID_TIMEZONE'; END IF;
  IF p_weekdays IS NULL OR pg_catalog.cardinality(p_weekdays) = 0 THEN
    n := 1; occurrence_date := v_first; scheduled_at := (v_first + v_time) AT TIME ZONE p_timezone;
    RETURN NEXT;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.unnest(p_weekdays) AS day WHERE day IS NULL OR day < 1 OR day > 7)
     OR p_interval_weeks IS NULL OR p_interval_weeks < 1 OR p_interval_weeks > 8
     OR (p_count IS NULL) = (p_until IS NULL)
     OR (p_count IS NOT NULL AND p_count < 1)
     OR (p_until IS NOT NULL AND p_until < v_first) THEN
    RAISE EXCEPTION 'INVALID_REPEAT';
  END IF;
  IF p_count > 52 THEN RAISE EXCEPTION 'TOO_MANY_LESSONS'; END IF;

  v_days := ARRAY(SELECT DISTINCT day FROM pg_catalog.unnest(p_weekdays) AS day ORDER BY day);
  v_week0 := v_first - (extract(isodow FROM v_first)::integer - 1);
  FOR v_week IN 0..52 LOOP
    FOREACH v_day IN ARRAY v_days LOOP
      v_date := v_week0 + (v_week * p_interval_weeks * 7) + (v_day - 1);
      CONTINUE WHEN v_date < v_first;
      IF p_until IS NOT NULL AND v_date > p_until THEN RETURN; END IF;
      v_n := v_n + 1;
      IF v_n > 52 THEN RAISE EXCEPTION 'TOO_MANY_LESSONS'; END IF;
      n := v_n; occurrence_date := v_date; scheduled_at := (v_date + v_time) AT TIME ZONE p_timezone;
      RETURN NEXT;
      IF p_count IS NOT NULL AND v_n >= p_count THEN RETURN; END IF;
    END LOOP;
  END LOOP;
  -- The end date is further away than 52 lessons can reach.
  IF p_until IS NOT NULL THEN RAISE EXCEPTION 'TOO_MANY_LESSONS'; END IF;
END;
$$;

-- Lessons of the tutor (any account lesson) and of the students that overlap the given starts.
-- A cancelled lesson never clashes. The caller decides how much of a row a person may see.
CREATE OR REPLACE FUNCTION public.lesson_clashes(
  p_school_id uuid,
  p_tutor_id uuid,
  p_student_ids uuid[],
  p_starts timestamptz[],
  p_duration_minutes integer,
  p_exclude_lesson_ids uuid[]
)
RETURNS TABLE (
  kind text, lesson_id uuid, student_id uuid, tutor_id uuid, course_id uuid, title text,
  scheduled_at timestamptz, duration_minutes integer, for_start timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT * FROM (
    SELECT 'tutor'::text AS kind, lesson.id AS lesson_id, NULL::uuid AS student_id, lesson.tutor_id, lesson.course_id,
           lesson.title, lesson.scheduled_at, lesson.duration_minutes, start.value AS for_start
    FROM pg_catalog.unnest(p_starts) AS start(value)
    JOIN public.live_classes lesson
      ON lesson.school_id = p_school_id
     AND lesson.tutor_id = p_tutor_id
     AND lesson.status <> 'cancelled'
     AND NOT (lesson.id = ANY (COALESCE(p_exclude_lesson_ids, '{}'::uuid[])))
     AND lesson.scheduled_at < start.value + p_duration_minutes * interval '1 minute'
     AND lesson.scheduled_at + lesson.duration_minutes * interval '1 minute' > start.value
    UNION ALL
    SELECT 'student'::text, lesson.id, member.student_id, lesson.tutor_id, lesson.course_id,
           lesson.title, lesson.scheduled_at, lesson.duration_minutes, start.value
    FROM pg_catalog.unnest(p_starts) AS start(value)
    JOIN public.live_classes lesson
      ON lesson.school_id = p_school_id
     AND lesson.status <> 'cancelled'
     AND NOT (lesson.id = ANY (COALESCE(p_exclude_lesson_ids, '{}'::uuid[])))
     AND lesson.scheduled_at < start.value + p_duration_minutes * interval '1 minute'
     AND lesson.scheduled_at + lesson.duration_minutes * interval '1 minute' > start.value
    JOIN public.lesson_students member
      ON member.lesson_id = lesson.id AND member.school_id = p_school_id
     AND member.removed_at IS NULL AND member.student_id = ANY (COALESCE(p_student_ids, '{}'::uuid[]))
  ) clashes
  ORDER BY for_start, kind, scheduled_at
  LIMIT 50;
$$;

-- ---------------------------------------------------------------------------
-- Schedule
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

-- ---------------------------------------------------------------------------
-- Reschedule
-- ---------------------------------------------------------------------------

-- Moves a lesson, or this lesson and the ones after it in its series (p_scope 'this' or 'following').
-- Later lessons move by the same wall-clock difference in the lesson's zone. A lesson that was
-- never held (scheduled, end passed) can be moved to a future time. The duration is optional.
-- A tutor moves only their own later lessons: lessons of the series that belong to another tutor
-- are left where they are and counted in "skipped". An admin moves them all. When every later
-- lesson moved, the series rule (start time, weekdays, length, zone) follows the new time.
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
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_scope NOT IN ('this', 'following') THEN RAISE EXCEPTION 'INVALID_REPEAT'; END IF;
  IF p_duration_minutes IS NOT NULL AND (p_duration_minutes < 15 OR p_duration_minutes > 240) THEN RAISE EXCEPTION 'INVALID_DURATION'; END IF;

  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.course_id IS NULL OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courses WHERE id = v_lesson.course_id AND school_id = p_school_id AND status = 'active' AND NOT is_sample) THEN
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

  -- The series rule follows a "following" move, so what it says is what the lessons now do.
  -- Not when another tutor's lessons were left behind: the rule would then fit only some of them.
  IF p_scope = 'following' AND v_lesson.series_id IS NOT NULL AND v_skipped = 0 THEN
    v_shift := p_local_start::date - (v_lesson.scheduled_at AT TIME ZONE v_zone)::date;
    UPDATE public.lesson_series series
    SET start_time = p_local_start::time,
        timezone = v_zone,
        duration_minutes = COALESCE(p_duration_minutes, series.duration_minutes),
        weekdays = ARRAY(
          SELECT DISTINCT (((day - 1 + v_shift) % 7 + 7) % 7 + 1)::smallint AS moved
          FROM pg_catalog.unnest(series.weekdays) AS day ORDER BY moved
        )
    WHERE series.id = v_lesson.series_id AND series.school_id = p_school_id;
  END IF;

  RETURN pg_catalog.jsonb_build_object('lesson_ids', v_ids, 'timezone', v_zone, 'skipped', v_skipped);
END;
$$;

-- ---------------------------------------------------------------------------
-- Cancel and restore
-- ---------------------------------------------------------------------------

-- The shared part: cancels the scheduled lessons among p_ids that have not ended, records activity,
-- and queues the cancellation notice for the lesson's students. The notice runs five minutes later,
-- which is the Undo window, and restore_lessons cancels it while it is still waiting.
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
  v_school text;
BEGIN
  SELECT school.name INTO v_school FROM public.schools school WHERE school.id = p_school_id;
  FOR v_row IN
    SELECT * FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id AND lesson.id = ANY (p_ids) AND lesson.status = 'scheduled'
      AND lesson.scheduled_at + lesson.duration_minutes * interval '1 minute' > v_now
    ORDER BY lesson.scheduled_at
    FOR UPDATE
  LOOP
    UPDATE public.live_classes SET status = 'cancelled', cancelled_at = v_now, cancelled_by = p_actor_id WHERE id = v_row.id;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
    VALUES (p_school_id, v_row.id, 'cancelled', p_actor_id,
            pg_catalog.jsonb_build_object('reason', NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '')));
    -- A lesson with its own student list tells those students. An older lesson (students_managed false)
    -- has no list, so its notice carries no studentIds and the runner resolves the course's enrolled
    -- students, as the old cancel route did.
    v_students := ARRAY(SELECT member.student_id FROM public.lesson_students member WHERE member.lesson_id = v_row.id AND member.removed_at IS NULL);
    IF v_row.course_id IS NOT NULL AND (NOT v_row.students_managed OR pg_catalog.cardinality(v_students) > 0) THEN
      INSERT INTO public.durable_jobs (job_type, dedupe_key, payload, run_at)
      VALUES (
        'notify_class_cancelled',
        'notify_class_cancelled:' || v_row.id::text || ':' || extract(epoch FROM v_now)::text,
        pg_catalog.jsonb_build_object(
          'id', v_row.id, 'schoolId', p_school_id, 'schoolName', COALESCE(v_school, 'Your school'),
          'courseId', v_row.course_id, 'title', v_row.title, 'scheduledAt', v_row.scheduled_at,
          'reason', NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), '')
        ) || CASE WHEN v_row.students_managed THEN pg_catalog.jsonb_build_object('studentIds', pg_catalog.to_jsonb(v_students)) ELSE '{}'::jsonb END,
        v_now + interval '5 minutes'
      )
      ON CONFLICT (dedupe_key) DO NOTHING;
    END IF;
    v_ids := v_ids || v_row.id;
  END LOOP;
  RETURN pg_catalog.jsonb_build_object('lesson_ids', v_ids, 'cancelled_at', v_now);
END;
$$;

-- Cancels this lesson, or this lesson and the later ones of its series (p_scope 'this' or 'following').
-- A tutor cancels only their own later lessons; the later lessons of another tutor stay and are
-- counted in "skipped" (a lesson that has ended or is not scheduled is not counted). An admin cancels them all.
CREATE OR REPLACE FUNCTION public.cancel_lessons(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_scope text, p_reason text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_result jsonb;
  v_skipped integer := 0;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_scope NOT IN ('this', 'following') THEN RAISE EXCEPTION 'INVALID_REPEAT'; END IF;
  IF p_reason IS NOT NULL AND pg_catalog.char_length(p_reason) > 500 THEN RAISE EXCEPTION 'INVALID_REPEAT'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.course_id IS NULL OR v_lesson.status <> 'scheduled'
     OR v_lesson.scheduled_at + v_lesson.duration_minutes * interval '1 minute' <= pg_catalog.now() THEN
    RAISE EXCEPTION 'LESSON_NOT_EDITABLE';
  END IF;

  IF v_role = 'tutor' AND p_scope = 'following' AND v_lesson.series_id IS NOT NULL THEN
    SELECT pg_catalog.count(*) INTO v_skipped FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id AND lesson.series_id = v_lesson.series_id AND lesson.status = 'scheduled'
      AND lesson.occurrence_date > v_lesson.occurrence_date AND lesson.tutor_id IS DISTINCT FROM p_actor_id
      AND lesson.scheduled_at + lesson.duration_minutes * interval '1 minute' > pg_catalog.now();
  END IF;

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
  RETURN v_result || pg_catalog.jsonb_build_object('skipped', v_skipped);
END;
$$;

-- Every lesson of a course that has not ended, for "Cancel them and archive". Admins only.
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

-- Undo: puts back lessons cancelled in the last five minutes, if they have not ended. Raises
-- UNDO_EXPIRED when any of them cannot be put back, and then none is.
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
       OR NOT EXISTS (SELECT 1 FROM public.courses WHERE id = v_row.course_id AND school_id = p_school_id AND status = 'active') THEN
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

-- ---------------------------------------------------------------------------
-- Students, tutor, notes
-- ---------------------------------------------------------------------------

-- The students of one scheduled lesson. That includes a lesson that was never held (scheduled, its end
-- passed), the same as reschedule, so it can be put right before it is moved. A live, completed or
-- cancelled lesson is refused. They must be students of its course. A student who is taken off keeps
-- their row with removed_at set; adding them again clears it. An older lesson (students_managed false)
-- becomes a managed one here: the list given is then the lesson's students.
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
  v_added integer;
  v_removed integer;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.course_id IS NULL OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;
  IF pg_catalog.cardinality(v_students) = 0 THEN RAISE EXCEPTION 'STUDENT_REQUIRED'; END IF;
  IF (SELECT pg_catalog.count(DISTINCT enrolment.student_id) FROM public.enrolments enrolment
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

-- Hands lessons to another tutor of their course. Admins only. Used when a tutor leaves a course.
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
    IF v_row.course_id IS NULL OR v_row.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.tutor_course_assignments WHERE school_id = p_school_id AND course_id = v_row.course_id AND tutor_id = p_tutor_id) THEN
      RAISE EXCEPTION 'TUTOR_NOT_ON_COURSE';
    END IF;
    UPDATE public.live_classes SET tutor_id = p_tutor_id, tutor_overlap_allowed = true WHERE id = v_row.id;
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

-- One note per lesson, for the lesson's tutor and the account's admins. Students never read it.
CREATE OR REPLACE FUNCTION public.save_lesson_notes(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_body text)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_at timestamptz := pg_catalog.now();
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF pg_catalog.char_length(COALESCE(p_body, '')) > 20000 THEN RAISE EXCEPTION 'NOTES_TOO_LONG'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  INSERT INTO public.lesson_notes (school_id, lesson_id, body, updated_by, updated_at)
  VALUES (p_school_id, p_lesson_id, COALESCE(p_body, ''), p_actor_id, v_at)
  ON CONFLICT (lesson_id) DO UPDATE SET body = EXCLUDED.body, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at;
  RETURN v_at;
END;
$$;

-- ---------------------------------------------------------------------------
-- Erase
-- ---------------------------------------------------------------------------

-- Removes a student from this account's lessons. The student erase updates the profile instead of
-- deleting it, so no foreign key cascade runs and these rows need this call (api settings.ts calls it
-- next to erase_student_course_data). Idempotent; the same person in another account is left alone.
-- A lesson left with no student rows stays a managed lesson (students_managed is not touched), so it
-- does not fall back to the whole course.
CREATE OR REPLACE FUNCTION public.erase_student_lesson_data(p_school_id uuid, p_student_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_students integer;
  v_activity integer;
BEGIN
  DELETE FROM public.lesson_students WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_students = ROW_COUNT;
  UPDATE public.lesson_activity SET student_id = NULL WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_activity = ROW_COUNT;
  RETURN pg_catalog.jsonb_build_object('lesson_students', v_students, 'lesson_activity', v_activity);
END;
$$;

REVOKE ALL ON FUNCTION public.lesson_actor_role(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_occurrences(timestamp, text, smallint[], integer, integer, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_clashes(uuid, uuid, uuid[], timestamptz[], integer, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_lessons(uuid, uuid, uuid, uuid, text, uuid, text, timestamp, integer, uuid[], smallint[], integer, integer, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reschedule_lessons(uuid, uuid, uuid, timestamp, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_lessons_by_ids(uuid, uuid, uuid[], text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_lessons(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cancel_course_lessons(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restore_lessons(uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_lesson_students(uuid, uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_lesson_tutor(uuid, uuid, uuid[], uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_lesson_notes(uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erase_student_lesson_data(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_actor_role(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_occurrences(timestamp, text, smallint[], integer, integer, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_clashes(uuid, uuid, uuid[], timestamptz[], integer, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.schedule_lessons(uuid, uuid, uuid, uuid, text, uuid, text, timestamp, integer, uuid[], smallint[], integer, integer, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.reschedule_lessons(uuid, uuid, uuid, timestamp, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_lessons_by_ids(uuid, uuid, uuid[], text) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_lessons(uuid, uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_course_lessons(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_lessons(uuid, uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_lesson_students(uuid, uuid, uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_lesson_tutor(uuid, uuid, uuid[], uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_lesson_notes(uuid, uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erase_student_lesson_data(uuid, uuid) TO service_role;
