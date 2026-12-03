-- Lessons fixes after review of the lessons model (20261209090000_lessons_model.sql, issues I1, I5, I10, I13, I14, I32).
--
-- Additive. It does not edit an applied migration and does not call the old modified-column trigger helper or any
-- helper that only early migrations define (the staging database does not have them, DEV-DB-018).
--
-- What changes:
--   I1   live_classes_tutor_time_no_overlap now covers every active status (scheduled, starting, ready,
--        live, ending), not only scheduled and live. Lessons that already overlap are not deleted or
--        changed in time. Before the rule is recreated, any two older rows (tutor_overlap_allowed false)
--        that overlap in an active status are marked tutor_overlap_allowed = true, the same mark the
--        lesson commands put on their own lessons, so the rule can be added and the data is kept.
--        A notice says how many rows were marked (usually none).
--   I5   lessons made before the lessons model have no lesson_students rows, so student clashes and the
--        student filter did not see them. Each lesson still to come (scheduled, not yet started) that
--        has students_managed = false gets one lesson_students row per student enrolled in its course
--        (an active learner of the account), and students_managed becomes true for it. The rows are
--        marked backfilled = true so they can be found again. Lessons whose course has no enrolled
--        student are left as they were (a managed lesson with nobody on it would show to nobody).
--        Cancelling stays correct: a managed lesson tells the students on its list, which is the
--        course's enrolled students at the time of this migration. Nothing is deleted.
--   I10  cancel_lessons accepts a Not held lesson (scheduled, its end has passed, never started). It is
--        closed as cancelled with cancelled_at, cancelled_by and a cancelled activity row. No notice is
--        queued (nobody was waiting for a lesson that is over) and Undo does not apply.
--   I13  lesson_hub_list does the status tab, search, sort and paging of the Lessons list in the
--        database, so the page no longer loads every lesson of the account.
--   I14  lesson_move_starts gives the new start of every lesson a "this and following" move would move,
--        so the clash check can look at all of them, not only the a.
--   I32  reschedule_lessons splits a series when a "following" move leaves lessons behind (earlier
--        lessons, a lesson of another tutor, a lesson that already ran or was cancelled): the moved
--        lessons get a new lesson_series row with the new time, and the old row and the lessons left
--        on it are not changed. When every lesson of the series moves, the row is changed in place.
--
-- Lessons may start at any hour and end after midnight. Nothing here (or in the lessons model)
-- limits the time of day: a lesson must start in the future and be 15 minutes to 4 hours long.
--
-- Rollback (deploy the previous API first). Run in this order:
--   -- I5: take the backfilled rows back off lessons nobody has edited since, and make them unmanaged again.
--   WITH untouched AS (
--     SELECT lesson_id FROM public.lesson_students GROUP BY lesson_id
--     HAVING bool_and(backfilled) AND bool_and(removed_at IS NULL)
--   ), flip AS (
--     UPDATE public.live_classes SET students_managed = false WHERE id IN (SELECT lesson_id FROM untouched) RETURNING id
--   )
--   DELETE FROM public.lesson_students WHERE lesson_id IN (SELECT id FROM flip);
--   -- Lessons whose students were edited after the backfill keep their rows and stay managed.
--   ALTER TABLE public.lesson_students DROP COLUMN backfilled;
--   DROP FUNCTION IF EXISTS public.backfill_lesson_students();
--   DROP FUNCTION IF EXISTS public.lesson_hub_list(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text, text, integer, integer);
--   DROP FUNCTION IF EXISTS public.lesson_move_starts(uuid, uuid, uuid, timestamp, text);
--   -- I1: put the old rule back (move or cancel any overlapping lessons first, or this fails).
--   ALTER TABLE public.live_classes DROP CONSTRAINT live_classes_tutor_time_no_overlap;
--   ALTER TABLE public.live_classes ADD CONSTRAINT live_classes_tutor_time_no_overlap
--     EXCLUDE USING gist (tutor_id WITH =,
--       tsrange(scheduled_at AT TIME ZONE 'UTC', (scheduled_at AT TIME ZONE 'UTC') + duration_minutes * interval '1 minute', '[)') WITH &&)
--     WHERE (status IN ('scheduled', 'live') AND NOT tutor_overlap_allowed);
--   -- Rows marked tutor_overlap_allowed by step I1 cannot be told apart afterwards. They were overlapping, so leave them marked.
--   -- I10, I14, I32: run the cancel_lessons and reschedule_lessons definitions from 20261209090000_lessons_model.sql again.
--   -- Series rows made by a split stay as they are (they describe the lessons that point at them).

-- ---------------------------------------------------------------------------
-- I1: tutor overlap covers every active status
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_marked integer;
BEGIN
  WITH clashing AS (
    SELECT DISTINCT a.id
    FROM public.live_classes a
    JOIN public.live_classes b
      ON b.id <> a.id
     AND b.tutor_id = a.tutor_id
     AND b.status IN ('scheduled', 'starting', 'ready', 'live', 'ending')
     AND NOT b.tutor_overlap_allowed
     AND tsrange(b.scheduled_at AT TIME ZONE 'UTC', (b.scheduled_at AT TIME ZONE 'UTC') + b.duration_minutes * interval '1 minute', '[)')
      && tsrange(a.scheduled_at AT TIME ZONE 'UTC', (a.scheduled_at AT TIME ZONE 'UTC') + a.duration_minutes * interval '1 minute', '[)')
    WHERE a.status IN ('scheduled', 'starting', 'ready', 'live', 'ending')
      AND NOT a.tutor_overlap_allowed
  ), marked AS (
    UPDATE public.live_classes SET tutor_overlap_allowed = true WHERE id IN (SELECT id FROM clashing) RETURNING id
  )
  SELECT count(*) INTO v_marked FROM marked;
  RAISE NOTICE 'lessons_fixes: % older lessons already overlapped and were left out of the tutor overlap rule', v_marked;
END
$$;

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
  WHERE (status IN ('scheduled', 'starting', 'ready', 'live', 'ending') AND NOT tutor_overlap_allowed);

-- ---------------------------------------------------------------------------
-- I5: lesson_students for older lessons still to come
-- ---------------------------------------------------------------------------

ALTER TABLE public.lesson_students ADD COLUMN backfilled boolean NOT NULL DEFAULT false;

-- Safe to run again: it only touches lessons that are still unmanaged. Returns how many lessons got a list.
CREATE OR REPLACE FUNCTION public.backfill_lesson_students()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lessons integer;
BEGIN
  WITH target AS (
    SELECT lesson.id, lesson.school_id, lesson.course_id
    FROM public.live_classes lesson
    JOIN public.courses course
      ON course.id = lesson.course_id AND course.school_id = lesson.school_id AND course.kind = 'course' AND NOT course.is_sample
    WHERE NOT lesson.students_managed
      AND lesson.status = 'scheduled'
      AND lesson.scheduled_at > pg_catalog.now()
  ), put AS (
    INSERT INTO public.lesson_students (school_id, lesson_id, student_id, backfilled)
    SELECT DISTINCT target.school_id, target.id, enrolment.student_id, true
    FROM target
    JOIN public.enrolments enrolment ON enrolment.school_id = target.school_id AND enrolment.course_id = target.course_id
    JOIN public.account_memberships membership
      ON membership.person_id = enrolment.student_id AND membership.school_id = enrolment.school_id
     AND membership.role = 'learner' AND membership.status = 'active'
    ON CONFLICT (lesson_id, student_id) DO NOTHING
    RETURNING lesson_id
  ), flipped AS (
    UPDATE public.live_classes SET students_managed = true WHERE id IN (SELECT lesson_id FROM put) RETURNING id
  )
  SELECT pg_catalog.count(*) INTO v_lessons FROM flipped;
  RETURN v_lessons;
END;
$$;
REVOKE ALL ON FUNCTION public.backfill_lesson_students() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.backfill_lesson_students() TO service_role;
SELECT public.backfill_lesson_students();

-- ---------------------------------------------------------------------------
-- I10: cancel a Not held lesson
-- ---------------------------------------------------------------------------

-- Cancels this lesson, or this lesson and the later ones of its series (p_scope 'this' or 'following').
-- A lesson that was never held (scheduled, its end has passed) can be closed as cancelled too: it gets
-- cancelled_at, cancelled_by and the activity row, no notice (nobody waits for a lesson that is over)
-- and Undo does not apply to it (restore_lessons refuses a lesson that has ended).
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
  IF v_lesson.course_id IS NULL OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;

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

-- ---------------------------------------------------------------------------
-- I14, I32: following moves
-- ---------------------------------------------------------------------------

-- The lessons a move would change and where each would start (the same rules as reschedule_lessons,
-- without changing anything), so the clash check can look at every following lesson.
-- Raises the same codes for a lesson the person cannot move.
CREATE OR REPLACE FUNCTION public.lesson_move_starts(
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid,
  p_local_start timestamp,
  p_scope text
)
RETURNS TABLE (mover_id uuid, mover_tutor_id uuid, new_start timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_zone text;
  v_delta interval;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_scope NOT IN ('this', 'following') THEN RAISE EXCEPTION 'INVALID_REPEAT'; END IF;
  IF p_local_start IS NULL THEN RAISE EXCEPTION 'NOT_IN_FUTURE'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  v_zone := COALESCE(
    v_lesson.timezone,
    (SELECT school.timezone FROM public.schools school WHERE school.id = p_school_id AND EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = school.timezone)),
    'Africa/Lagos'
  );
  v_delta := p_local_start - (v_lesson.scheduled_at AT TIME ZONE v_zone);
  RETURN QUERY
  SELECT lesson.id, lesson.tutor_id,
         CASE WHEN lesson.id = p_lesson_id THEN p_local_start AT TIME ZONE v_zone
              ELSE ((lesson.scheduled_at AT TIME ZONE v_zone) + v_delta) AT TIME ZONE v_zone END
  FROM public.live_classes lesson
  WHERE lesson.school_id = p_school_id
    AND (lesson.id = p_lesson_id
         OR (p_scope = 'following' AND v_lesson.series_id IS NOT NULL AND lesson.series_id = v_lesson.series_id
             AND lesson.status = 'scheduled' AND lesson.occurrence_date > v_lesson.occurrence_date
             AND (v_role = 'admin' OR lesson.tutor_id IS NOT DISTINCT FROM p_actor_id)))
  ORDER BY lesson.scheduled_at;
END;
$$;

-- Moves a lesson, or this lesson and the ones after it in its series (p_scope 'this' or 'following').
-- Later lessons move by the same wall-clock difference in the lesson's zone, so a series keeps its local
-- time across a clock change. Any start hour is accepted and the lesson may end after midnight. A lesson that
-- was never held (scheduled, end passed) can be moved to a future time. The duration is optional.
-- A tutor moves only their own later lessons: lessons of the series that belong to another tutor
-- are left where they are and counted in "skipped". An admin moves them all.
-- Series rule: when every lesson of the series moved, the rule (start time, weekdays, length, zone)
-- follows the new time. When some lessons stay (earlier ones, another tutor's, ones that ran or were
-- cancelled), the lessons that moved get a new lesson_series row and the old row is left as it was, so a
-- rule never describes a lesson that does not match it. The result carries the series of the moved lessons.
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

-- ---------------------------------------------------------------------------
-- I13: the Lessons list in the database
-- ---------------------------------------------------------------------------

-- One page of the Lessons list (05 LL-01) and the tab counts, for the lessons the caller may see.
-- p_tutor_id limits to one tutor (the API passes the caller for a tutor, and the filter for an admin).
-- The words people see are worked out here the same way api/src/lib/lesson-status.ts does:
--   cancelled; live (starting, ready, live, ending); awaiting_summary or complete (completed, interrupted,
--   by whether a recap is published); not_held (scheduled and its end has passed); planned.
-- p_tab: all, upcoming (planned and live), awaiting_summary, not_held, missed, complete, cancelled.
-- p_sort: date, lesson, students, status, each with a leading '-' for descending; the default is -date.
-- p_q matches the topic, course, tutor and student names (no wildcards). A lesson made before lesson
-- students existed (students_managed false, no rows) counts the enrolled students of its course, in the
-- student filter, the search and the student count.
-- Returns {ids, total, page, page_count, counts}; ids is in display order for the clamped page.
CREATE OR REPLACE FUNCTION public.lesson_hub_list(
  p_school_id uuid,
  p_tutor_id uuid,
  p_course_id uuid,
  p_student_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_tab text,
  p_q text,
  p_sort text,
  p_page integer,
  p_page_size integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_term text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_q, '')));
  v_key text := pg_catalog.regexp_replace(COALESCE(p_sort, '-date'), '^-', '');
  v_dir integer := CASE WHEN COALESCE(p_sort, '-date') LIKE '-%' THEN -1 ELSE 1 END;
  v_size integer := GREATEST(1, LEAST(COALESCE(p_page_size, 50), 200));
  v_want integer := GREATEST(1, COALESCE(p_page, 1));
  v_result jsonb;
BEGIN
  IF p_tab IS NULL OR p_tab NOT IN ('all', 'upcoming', 'awaiting_summary', 'not_held', 'missed', 'complete', 'cancelled') THEN RAISE EXCEPTION 'INVALID_FILTER'; END IF;
  IF v_key NOT IN ('date', 'lesson', 'students', 'status') THEN RAISE EXCEPTION 'INVALID_FILTER'; END IF;

  WITH scoped AS (
    SELECT lesson.id, lesson.title, lesson.scheduled_at, lesson.course_id, lesson.tutor_id, lesson.students_managed,
           CASE
             WHEN lesson.status = 'cancelled' THEN 'cancelled'
             WHEN lesson.status IN ('starting', 'ready', 'live', 'ending') THEN 'live'
             WHEN lesson.status IN ('completed', 'interrupted') THEN
               CASE WHEN EXISTS (SELECT 1 FROM public.live_class_recaps recap
                                 WHERE recap.live_class_id = lesson.id AND recap.school_id = p_school_id AND recap.published_at IS NOT NULL)
                    THEN 'complete' ELSE 'awaiting_summary' END
             WHEN lesson.scheduled_at + lesson.duration_minutes * interval '1 minute' <= v_now THEN 'not_held'
             ELSE 'planned'
           END AS shown
    FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id
      AND (p_tutor_id IS NULL OR lesson.tutor_id = p_tutor_id)
      AND (p_course_id IS NULL OR lesson.course_id = p_course_id)
      AND (p_from IS NULL OR lesson.scheduled_at >= p_from)
      AND (p_to IS NULL OR lesson.scheduled_at <= p_to)
      AND (p_student_id IS NULL OR EXISTS (
        SELECT 1 FROM public.lesson_students member
        WHERE member.lesson_id = lesson.id AND member.school_id = p_school_id AND member.student_id = p_student_id AND member.removed_at IS NULL)
        -- An older lesson that was never given a student list (past ones are not backfilled) counts the course's enrolled students, as the search does.
        OR (NOT lesson.students_managed
            AND NOT EXISTS (SELECT 1 FROM public.lesson_students own
                            WHERE own.lesson_id = lesson.id AND own.school_id = p_school_id AND own.removed_at IS NULL)
            AND EXISTS (SELECT 1 FROM public.enrolments enrolment
                        WHERE enrolment.school_id = p_school_id AND enrolment.course_id = lesson.course_id AND enrolment.student_id = p_student_id)))
  ), roster AS (
    -- Only worked out when the search or the sort needs it.
    SELECT member.lesson_id, member.student_id
    FROM public.lesson_students member
    WHERE (v_term <> '' OR v_key = 'students') AND member.school_id = p_school_id AND member.removed_at IS NULL
      AND member.lesson_id IN (SELECT id FROM scoped)
    UNION
    SELECT scoped.id, enrolment.student_id
    FROM scoped
    JOIN public.enrolments enrolment ON enrolment.school_id = p_school_id AND enrolment.course_id = scoped.course_id
    WHERE (v_term <> '' OR v_key = 'students') AND NOT scoped.students_managed
      AND NOT EXISTS (SELECT 1 FROM public.lesson_students own
                      WHERE own.lesson_id = scoped.id AND own.school_id = p_school_id AND own.removed_at IS NULL)
  ), matched AS (
    SELECT scoped.*, (SELECT pg_catalog.count(*) FROM roster WHERE roster.lesson_id = scoped.id) AS students
    FROM scoped
    WHERE v_term = ''
       OR pg_catalog.strpos(pg_catalog.lower(scoped.title), v_term) > 0
       OR EXISTS (SELECT 1 FROM public.courses course WHERE course.id = scoped.course_id AND course.school_id = p_school_id
                  AND pg_catalog.strpos(pg_catalog.lower(course.name), v_term) > 0)
       OR EXISTS (SELECT 1 FROM public.user_profiles tutor WHERE tutor.id = scoped.tutor_id
                  AND pg_catalog.strpos(pg_catalog.lower(COALESCE(tutor.first_name, '') || ' ' || COALESCE(tutor.last_name, '')), v_term) > 0)
       OR EXISTS (SELECT 1 FROM roster JOIN public.user_profiles student ON student.id = roster.student_id
                  WHERE roster.lesson_id = scoped.id
                  AND pg_catalog.strpos(pg_catalog.lower(COALESCE(student.first_name, '') || ' ' || COALESCE(student.last_name, '')), v_term) > 0)
  ), counted AS (
    SELECT pg_catalog.jsonb_build_object(
      'all', pg_catalog.count(*),
      'upcoming', pg_catalog.count(*) FILTER (WHERE shown IN ('planned', 'live')),
      'awaiting_summary', pg_catalog.count(*) FILTER (WHERE shown = 'awaiting_summary'),
      'not_held', pg_catalog.count(*) FILTER (WHERE shown = 'not_held'),
      'missed', 0,
      'complete', pg_catalog.count(*) FILTER (WHERE shown = 'complete'),
      'cancelled', pg_catalog.count(*) FILTER (WHERE shown = 'cancelled')
    ) AS counts
    FROM matched
  ), in_tab AS (
    SELECT matched.* FROM matched
    WHERE p_tab = 'all' OR (p_tab = 'upcoming' AND shown IN ('planned', 'live')) OR shown = p_tab
  ), paged AS (
    SELECT pg_catalog.count(*)::integer AS total,
           LEAST(v_want, GREATEST(1, pg_catalog.ceil(pg_catalog.count(*)::numeric / v_size)::integer)) AS page,
           GREATEST(1, pg_catalog.ceil(pg_catalog.count(*)::numeric / v_size)::integer) AS page_count
    FROM in_tab
  ), ranked AS (
    SELECT in_tab.id,
           pg_catalog.row_number() OVER (
             ORDER BY
               CASE WHEN v_key = 'lesson' AND v_dir = 1 THEN in_tab.title END ASC,
               CASE WHEN v_key = 'lesson' AND v_dir = -1 THEN in_tab.title END DESC,
               v_dir * (CASE v_key
                          WHEN 'students' THEN in_tab.students
                          WHEN 'status' THEN (CASE in_tab.shown WHEN 'live' THEN 0 WHEN 'planned' THEN 1 WHEN 'awaiting_summary' THEN 2
                                                WHEN 'not_held' THEN 3 WHEN 'missed' THEN 4 WHEN 'complete' THEN 5 ELSE 6 END)::bigint
                          ELSE 0::bigint END) ASC,
               v_dir * (pg_catalog.date_part('epoch', in_tab.scheduled_at) * 1000000)::bigint ASC,
               in_tab.id ASC
           ) AS rank_at
    FROM in_tab
  )
  SELECT pg_catalog.jsonb_build_object(
    'ids', COALESCE((SELECT pg_catalog.jsonb_agg(ranked.id ORDER BY ranked.rank_at) FROM ranked, paged
                     WHERE ranked.rank_at > (paged.page - 1) * v_size AND ranked.rank_at <= paged.page * v_size), '[]'::jsonb),
    'total', paged.total,
    'page', paged.page,
    'page_count', paged.page_count,
    'counts', counted.counts
  )
  INTO v_result
  FROM paged, counted;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_lessons(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_move_starts(uuid, uuid, uuid, timestamp, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reschedule_lessons(uuid, uuid, uuid, timestamp, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_hub_list(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_lessons(uuid, uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_move_starts(uuid, uuid, uuid, timestamp, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reschedule_lessons(uuid, uuid, uuid, timestamp, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_hub_list(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text, text, integer, integer) TO service_role;
