-- Lesson summaries (08 SM-01 to SM-07, 09 SA-05, 20 DM-10, 03 DB-05).
--
-- Additive only. It adds five small tables and a handful of functions, three columns on live_class_recaps, and
-- replaces two functions (lesson_hub_list, erase_student_lesson_data) with the same definition plus one new case.
-- Nothing here calls update_modified_column() or any other function that only some databases have (DEV-DB-018).
--
-- New tables (service_role only, no policies, like every table since the tenancy work):
--   lesson_summaries          one row per lesson: status draft or complete, What went well, What to work on,
--                             the free-text "something else we covered" lines, the per-student switch, completed and edited times
--   lesson_summary_topics     the plan topics ticked in What we covered
--   lesson_summary_marks      Got it / Needs more work for one student on one ticked topic
--   lesson_summary_students   what differs for one student: their own What went well / What to work on, and Include anyway
--   lesson_objective_ticks    objectives ticked in the classroom (07 CR-03), kept on the server so the summary can start from them
-- live_class_recaps gains: missed_at, missed_by, missed_let_know (08 SM-06). The recap row stays the one "has this
--   lesson been closed" marker, so every read that already says Complete when published_at is set keeps working.
--   Lesson notes are not stored here: they stay in lesson_notes, one record for the classroom, the lesson page and the summary.
-- New functions (SECURITY DEFINER, search_path empty, service_role only):
--   lesson_summary_audience, lesson_summary_propose, lesson_summary_ready, save_lesson_summary, complete_lesson_summary,
--   reopen_lesson_summary, undo_close_lesson_without_summary, mark_lesson_missed, save_objective_ticks
-- Replaced: lesson_hub_list (a lesson marked missed is shown as missed and counted on the Missed tab),
--   erase_student_lesson_data (also removes the student's summary rows).
--
-- Differences from the spec (see pr-summary.md):
--   * 20 DM-10 stores "Kavi draft used". Kavi drafting is not built here, so the column is left out and added with it.
--   * 08 SM-04 holds the student's notification until the undo window closes. Notifications belong to the
--     notifications step (18); the undo window is enforced here (5 minutes after Complete).
--
-- Errors are plain codes in the message (the API maps them): NOT_ALLOWED, LESSON_NOT_FOUND, SUMMARY_NOT_AVAILABLE,
-- SUMMARY_INCOMPLETE, SUMMARY_TOO_LONG, TOPIC_NOT_FOUND, STUDENT_NOT_ON_LESSON, UNDO_EXPIRED, NOT_COMPLETE, NOBODY_CAME_REQUIRED.
--
-- Rollback (deploy the previous API and web first). Export lesson_summaries and the child tables first if you need them
-- (COPY ... TO), because the tables are dropped:
--   DROP FUNCTION IF EXISTS public.save_objective_ticks(uuid, uuid, uuid, uuid[]);
--   DROP FUNCTION IF EXISTS public.undo_close_lesson_without_summary(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.mark_lesson_missed(uuid, uuid, uuid, boolean);
--   DROP FUNCTION IF EXISTS public.reopen_lesson_summary(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.complete_lesson_summary(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.save_lesson_summary(uuid, uuid, uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.lesson_summary_ready(uuid);
--   DROP FUNCTION IF EXISTS public.lesson_summary_propose(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.lesson_summary_audience(uuid, uuid);
--   DROP TABLE IF EXISTS public.lesson_objective_ticks;
--   DROP TABLE IF EXISTS public.lesson_summary_students;
--   DROP TABLE IF EXISTS public.lesson_summary_marks;
--   DROP TABLE IF EXISTS public.lesson_summary_topics;
--   DROP TABLE IF EXISTS public.lesson_summaries;
--   -- Mark every missed lesson as plain Awaiting summary again before dropping the columns:
--   ALTER TABLE public.live_class_recaps DROP COLUMN missed_let_know, DROP COLUMN missed_by, DROP COLUMN missed_at;
--   -- Run the lesson_hub_list definition from 20261210090000_lessons_fixes.sql and the erase_student_lesson_data
--   -- definition from 20261211090000_classroom_model.sql again.
--   -- Put the activity list back from 20261211090000_classroom_model.sql (delete rows with the three new events first):
--   --   'summary_completed', 'summary_reopened', 'marked_missed'.

-- ---------------------------------------------------------------------------
-- Recaps and activity
-- ---------------------------------------------------------------------------

ALTER TABLE public.live_class_recaps
  ADD COLUMN missed_at timestamptz,
  ADD COLUMN missed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN missed_let_know boolean NOT NULL DEFAULT false;

ALTER TABLE public.lesson_activity DROP CONSTRAINT lesson_activity_event_check;
ALTER TABLE public.lesson_activity ADD CONSTRAINT lesson_activity_event_check CHECK (event IN (
  'created', 'rescheduled', 'cancelled', 'restored', 'students_changed', 'tutor_changed',
  'started', 'joined', 'left', 'ended', 'restarted',
  'ended_automatically', 'link_replaced', 'link_opened_elsewhere', 'summary_closed',
  'summary_completed', 'summary_reopened', 'marked_missed'
));

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.lesson_summaries (
  lesson_id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  course_id uuid,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'complete')),
  went_well text NOT NULL DEFAULT '' CHECK (char_length(went_well) <= 5000),
  work_on text NOT NULL DEFAULT '' CHECK (char_length(work_on) <= 5000),
  extra_covered text[] NOT NULL DEFAULT '{}' CHECK (cardinality(extra_covered) <= 20),
  per_student boolean NOT NULL DEFAULT false,
  no_homework boolean NOT NULL DEFAULT false,
  completed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  completed_at timestamptz,
  edited_at timestamptz,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lesson_summaries_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT lesson_summaries_school_lesson_key UNIQUE (school_id, lesson_id),
  CONSTRAINT lesson_summaries_complete_has_time CHECK ((status = 'complete') = (completed_at IS NOT NULL))
);
CREATE INDEX lesson_summaries_course_idx ON public.lesson_summaries (school_id, course_id) WHERE status = 'complete';

CREATE TABLE public.lesson_summary_topics (
  lesson_id uuid NOT NULL REFERENCES public.lesson_summaries(lesson_id) ON DELETE CASCADE,
  topic_id uuid NOT NULL,
  school_id uuid NOT NULL,
  PRIMARY KEY (lesson_id, topic_id),
  CONSTRAINT lesson_summary_topics_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.lesson_summaries (school_id, lesson_id) ON DELETE CASCADE,
  CONSTRAINT lesson_summary_topics_topic_fkey FOREIGN KEY (school_id, topic_id)
    REFERENCES public.plan_topics (school_id, id) ON DELETE CASCADE
);

CREATE TABLE public.lesson_summary_marks (
  school_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  topic_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  mark text NOT NULL CHECK (mark IN ('got_it', 'needs_more_work')),
  PRIMARY KEY (lesson_id, topic_id, student_id),
  CONSTRAINT lesson_summary_marks_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.lesson_summaries (school_id, lesson_id) ON DELETE CASCADE,
  CONSTRAINT lesson_summary_marks_membership_fkey FOREIGN KEY (student_id, school_id)
    REFERENCES public.account_memberships (person_id, school_id) ON DELETE CASCADE,
  CONSTRAINT lesson_summary_marks_topic_fkey FOREIGN KEY (lesson_id, topic_id)
    REFERENCES public.lesson_summary_topics (lesson_id, topic_id) ON DELETE CASCADE
);
CREATE INDEX lesson_summary_marks_student_idx ON public.lesson_summary_marks (student_id, mark);

CREATE TABLE public.lesson_summary_students (
  school_id uuid NOT NULL,
  lesson_id uuid NOT NULL REFERENCES public.lesson_summaries(lesson_id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  went_well text CHECK (went_well IS NULL OR char_length(went_well) <= 5000),
  work_on text CHECK (work_on IS NULL OR char_length(work_on) <= 5000),
  include_anyway boolean NOT NULL DEFAULT false,
  PRIMARY KEY (lesson_id, student_id)
);
ALTER TABLE public.lesson_summary_students
  ADD CONSTRAINT lesson_summary_students_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.lesson_summaries (school_id, lesson_id) ON DELETE CASCADE,
  ADD CONSTRAINT lesson_summary_students_membership_fkey FOREIGN KEY (student_id, school_id)
    REFERENCES public.account_memberships (person_id, school_id) ON DELETE CASCADE;
CREATE INDEX lesson_summary_students_student_idx ON public.lesson_summary_students (student_id);

CREATE UNIQUE INDEX plan_objectives_school_id_id_idx ON public.plan_objectives (school_id, id);

CREATE TABLE public.lesson_objective_ticks (
  lesson_id uuid NOT NULL,
  objective_id uuid NOT NULL REFERENCES public.plan_objectives(id) ON DELETE CASCADE,
  school_id uuid NOT NULL,
  ticked_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ticked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, objective_id),
  CONSTRAINT lesson_objective_ticks_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT lesson_objective_ticks_school_objective_fkey FOREIGN KEY (school_id, objective_id)
    REFERENCES public.plan_objectives (school_id, id) ON DELETE CASCADE
);

ALTER TABLE public.lesson_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_summary_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_summary_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_summary_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_objective_ticks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_summaries, public.lesson_summary_topics, public.lesson_summary_marks,
  public.lesson_summary_students, public.lesson_objective_ticks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lesson_summaries, public.lesson_summary_topics, public.lesson_summary_marks,
  public.lesson_summary_students, public.lesson_objective_ticks TO service_role;

-- ---------------------------------------------------------------------------
-- Who a summary is for
-- ---------------------------------------------------------------------------

-- The students of a lesson with whether each one joined and whether the summary includes them. A student who did
-- not join is left out (08 SM-01) unless the tutor turned on Include anyway. When nobody joined at all, everyone is
-- included (Write a summary anyway). A lesson that was never given a student list uses its course's enrolled students.
CREATE OR REPLACE FUNCTION public.lesson_summary_audience(p_school_id uuid, p_lesson_id uuid)
RETURNS TABLE (student_id uuid, joined boolean, included boolean)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH lesson AS (
    SELECT id, course_id, students_managed FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id
  ), roster AS (
    SELECT member.student_id FROM public.lesson_students member
    JOIN public.account_memberships membership
      ON membership.person_id = member.student_id
     AND membership.school_id = member.school_id
     AND membership.role = 'learner'
     AND membership.status = 'active'
    WHERE member.lesson_id = p_lesson_id AND member.school_id = p_school_id AND member.removed_at IS NULL
    UNION
    SELECT enrolment.student_id FROM public.enrolments enrolment
    JOIN public.account_memberships membership
      ON membership.person_id = enrolment.student_id
     AND membership.school_id = enrolment.school_id
     AND membership.role = 'learner'
     AND membership.status = 'active'
    CROSS JOIN lesson
    WHERE NOT lesson.students_managed AND enrolment.school_id = p_school_id AND enrolment.course_id = lesson.course_id
      AND NOT EXISTS (SELECT 1 FROM public.lesson_students own
                      WHERE own.lesson_id = p_lesson_id AND own.school_id = p_school_id AND own.removed_at IS NULL)
  ), attended AS (
    SELECT DISTINCT record.student_id FROM public.attendance_records record WHERE record.live_class_id = p_lesson_id
  )
  SELECT roster.student_id,
         roster.student_id IN (SELECT attended.student_id FROM attended) AS joined,
         (NOT EXISTS (SELECT 1 FROM attended)
          OR roster.student_id IN (SELECT attended.student_id FROM attended)
          OR COALESCE((SELECT own.include_anyway FROM public.lesson_summary_students own
                       WHERE own.lesson_id = p_lesson_id AND own.student_id = roster.student_id), false)) AS included
  FROM roster;
$$;

-- Proposes a course plan status for every ticked topic and every included, enrolled student (04 CRS-08):
-- Got it is Knows it, Needs more work is Needs work, no choice is Taught. Rows still waiting from an earlier
-- version of this summary are withdrawn first, so an edit never leaves two rows for one topic. Returns the
-- number of rows added. Nothing here changes a topic status (00 section 17).
CREATE OR REPLACE FUNCTION public.lesson_summary_propose(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_course uuid;
  v_rows jsonb;
BEGIN
  SELECT course_id INTO v_course FROM public.lesson_summaries WHERE lesson_id = p_lesson_id AND school_id = p_school_id;
  UPDATE public.topic_status_proposals
  SET state = 'withdrawn', decided_by = p_actor_id, decided_at = pg_catalog.now()
  WHERE school_id = p_school_id AND source = 'lesson_summary' AND source_id = p_lesson_id AND state = 'pending';
  IF v_course IS NULL THEN RETURN 0; END IF;
  SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'topic_id', topic.topic_id,
           'student_id', audience.student_id,
           'status', CASE mark.mark WHEN 'got_it' THEN 'knows_it' WHEN 'needs_more_work' THEN 'needs_work' ELSE 'taught' END,
           'source', 'lesson_summary',
           'source_id', p_lesson_id))
  INTO v_rows
  FROM public.lesson_summary_topics topic
  JOIN public.lesson_summary_audience(p_school_id, p_lesson_id) audience ON audience.included
  JOIN public.enrolments enrolment
    ON enrolment.school_id = p_school_id AND enrolment.course_id = v_course AND enrolment.student_id = audience.student_id
  JOIN public.account_memberships membership
    ON membership.person_id = enrolment.student_id AND membership.school_id = enrolment.school_id
   AND membership.role = 'learner' AND membership.status = 'active'
  LEFT JOIN public.lesson_summary_marks mark
    ON mark.lesson_id = topic.lesson_id AND mark.topic_id = topic.topic_id AND mark.student_id = audience.student_id
  WHERE topic.lesson_id = p_lesson_id;
  IF v_rows IS NULL THEN RETURN 0; END IF;
  RETURN public.create_topic_status_proposals(p_school_id, v_course, v_rows);
END;
$$;

-- ---------------------------------------------------------------------------
-- Save (autosave and edits after Complete)
-- ---------------------------------------------------------------------------

-- Is the saved summary ready to complete? One ticked item, and a comment in either section (08 SM-01 Validation).
CREATE OR REPLACE FUNCTION public.lesson_summary_ready(p_lesson_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT summary.lesson_id IS NOT NULL
    AND (cardinality(summary.extra_covered) > 0 OR EXISTS (SELECT 1 FROM public.lesson_summary_topics topic WHERE topic.lesson_id = p_lesson_id))
    AND (pg_catalog.btrim(summary.went_well) <> '' OR pg_catalog.btrim(summary.work_on) <> ''
         OR EXISTS (SELECT 1 FROM public.lesson_summary_students own WHERE own.lesson_id = p_lesson_id
                    AND (pg_catalog.btrim(COALESCE(own.went_well, '')) <> '' OR pg_catalog.btrim(COALESCE(own.work_on, '')) <> '')))
  FROM (SELECT 1) one LEFT JOIN public.lesson_summaries summary ON summary.lesson_id = p_lesson_id;
$$;

-- Saves the whole editor state in one transaction. p_body:
--   {went_well, work_on, per_student, no_homework, topic_ids: [uuid], extra_covered: [text],
--    marks: [{topic_id, student_id, mark}], students: [{student_id, went_well, work_on, include_anyway}]}
-- Allowed for the lesson's tutor or an admin once the lesson has ended and before it is marked missed. A lesson that
-- was closed with No summary needed is reopened by saving (Write a summary anyway). On a complete summary the save
-- is an edit: it stamps edited_at, must still be ready, and proposes any new course plan changes.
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
  IF v_lesson.status NOT IN ('completed', 'interrupted') OR v_lesson.course_id IS NULL THEN RAISE EXCEPTION 'SUMMARY_NOT_AVAILABLE'; END IF;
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

-- ---------------------------------------------------------------------------
-- Complete, Undo, Mark as missed
-- ---------------------------------------------------------------------------

-- Complete (08 SM-04). The lesson becomes Complete (its recap row is published), course plan changes are proposed
-- for the Review changes sheet, and nothing is accepted. Raises SUMMARY_INCOMPLETE until the validation passes.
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
  IF v_lesson.status NOT IN ('completed', 'interrupted') OR v_lesson.course_id IS NULL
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

-- Undo on "Lesson complete" (08 SM-04), for 5 minutes after Complete. The lesson goes back to Awaiting summary and
-- every course plan proposal from this summary is taken back: rows still waiting are withdrawn, and rows accepted
-- meanwhile are set back to the status they had, noted "Set back (lesson reopened)". A status someone has changed
-- again since is left as it is. Returns {set_back, withdrawn}.
CREATE OR REPLACE FUNCTION public.reopen_lesson_summary(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_summary public.lesson_summaries%ROWTYPE;
  v_proposal public.topic_status_proposals%ROWTYPE;
  v_current public.topic_statuses%ROWTYPE;
  v_event public.topic_status_events%ROWTYPE;
  v_title text;
  v_old text;
  v_source text;
  v_source_id uuid;
  v_next integer;
  v_back integer := 0;
  v_dropped integer;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_summary FROM public.lesson_summaries WHERE lesson_id = p_lesson_id FOR UPDATE;
  IF NOT FOUND OR v_summary.status <> 'complete' THEN RAISE EXCEPTION 'NOT_COMPLETE'; END IF;
  IF pg_catalog.now() > v_summary.completed_at + interval '5 minutes' THEN RAISE EXCEPTION 'UNDO_EXPIRED'; END IF;

  UPDATE public.lesson_summaries
  SET status = 'draft', completed_by = NULL, completed_at = NULL, edited_at = NULL, updated_at = pg_catalog.now()
  WHERE lesson_id = p_lesson_id;
  UPDATE public.live_class_recaps
  SET status = 'draft', published_at = NULL, updated_at = pg_catalog.now()
  WHERE live_class_id = p_lesson_id AND NOT closed_without_summary;

  UPDATE public.topic_status_proposals
  SET state = 'withdrawn', decided_by = p_actor_id, decided_at = pg_catalog.now()
  WHERE school_id = p_school_id AND source = 'lesson_summary' AND source_id = p_lesson_id AND state = 'pending';
  GET DIAGNOSTICS v_dropped = ROW_COUNT;

  FOR v_proposal IN
    SELECT * FROM public.topic_status_proposals
    WHERE school_id = p_school_id AND source = 'lesson_summary' AND source_id = p_lesson_id AND state = 'accepted'
    ORDER BY created_at, id
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_proposal.course_id::text || v_proposal.student_id::text, 0));
    SELECT * INTO v_current FROM public.topic_statuses WHERE topic_id = v_proposal.topic_id AND student_id = v_proposal.student_id FOR UPDATE;
    IF FOUND AND v_current.source = 'lesson_summary' AND v_current.source_id = p_lesson_id AND v_current.status = v_proposal.proposed_status THEN
      SELECT * INTO v_event FROM public.topic_status_events
      WHERE topic_id = v_proposal.topic_id AND student_id = v_proposal.student_id AND event_type = 'changed'
        AND source = 'lesson_summary' AND source_id = p_lesson_id AND new_status = v_proposal.proposed_status
      ORDER BY changed_at DESC, id DESC LIMIT 1;
      v_old := COALESCE(v_event.old_status, 'none');
      SELECT title INTO v_title FROM public.plan_topics WHERE id = v_proposal.topic_id;
      IF v_old = 'none' THEN
        DELETE FROM public.topic_statuses WHERE topic_id = v_proposal.topic_id AND student_id = v_proposal.student_id;
      ELSE
        v_source := 'by_hand';
        v_source_id := NULL;
        SELECT earlier.source, earlier.source_id INTO v_source, v_source_id FROM public.topic_status_events earlier
        WHERE earlier.topic_id = v_proposal.topic_id AND earlier.student_id = v_proposal.student_id AND earlier.event_type = 'changed'
          AND earlier.new_status = v_old AND v_event.changed_at IS NOT NULL AND earlier.changed_at < v_event.changed_at
        ORDER BY earlier.changed_at DESC, earlier.id DESC LIMIT 1;
        IF NOT FOUND THEN v_source := 'by_hand'; v_source_id := NULL; END IF;
        v_next := NULL;
        IF v_old = 'next' THEN
          SELECT COALESCE(pg_catalog.max(next_position), 0) + 1 INTO v_next FROM public.topic_statuses
          WHERE course_id = v_proposal.course_id AND student_id = v_proposal.student_id;
        END IF;
        UPDATE public.topic_statuses
        SET status = v_old, source = v_source, source_id = v_source_id, next_position = v_next, why = NULL,
            changed_by = p_actor_id, changed_at = pg_catalog.now()
        WHERE topic_id = v_proposal.topic_id AND student_id = v_proposal.student_id;
      END IF;
      INSERT INTO public.topic_status_events
        (school_id, course_id, topic_id, topic_title, student_id, event_type, old_status, new_status, source, source_id, changed_by, why)
      VALUES
        (p_school_id, v_proposal.course_id, v_proposal.topic_id, COALESCE(v_title, ''), v_proposal.student_id, 'changed',
         v_proposal.proposed_status, v_old, 'lesson_summary', p_lesson_id, p_actor_id, 'Set back (lesson reopened)');
      v_back := v_back + 1;
    END IF;
    UPDATE public.topic_status_proposals SET state = 'withdrawn' WHERE id = v_proposal.id;
    v_dropped := v_dropped + 1;
  END LOOP;

  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, 'summary_reopened', p_actor_id, pg_catalog.jsonb_build_object('set_back', v_back));
  RETURN pg_catalog.jsonb_build_object('set_back', v_back, 'withdrawn', v_dropped);
END;
$$;

-- Mark as missed (08 SM-06): only when the lesson was started and no student joined. Missed is final (05).
-- p_let_know records that the tutor ticked Let Casey know; the note itself is sent by the notifications step.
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
  IF v_lesson.status NOT IN ('completed', 'interrupted') OR v_lesson.course_id IS NULL OR v_lesson.lesson_started_at IS NULL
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

-- Undo on "Lesson closed." (08 SM-07), for 5 minutes after No summary needed: the lesson goes back to Awaiting summary.
CREATE OR REPLACE FUNCTION public.undo_close_lesson_without_summary(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_recap public.live_class_recaps%ROWTYPE;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_recap FROM public.live_class_recaps WHERE live_class_id = p_lesson_id FOR UPDATE;
  IF NOT FOUND OR NOT v_recap.closed_without_summary THEN RAISE EXCEPTION 'NOT_COMPLETE'; END IF;
  IF pg_catalog.now() > v_recap.published_at + interval '5 minutes' THEN RAISE EXCEPTION 'UNDO_EXPIRED'; END IF;
  UPDATE public.live_class_recaps
  SET closed_without_summary = false, closed_reason = NULL, closed_note = NULL, closed_by = NULL,
      published_at = NULL, status = 'draft', updated_at = pg_catalog.now()
  WHERE live_class_id = p_lesson_id;
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, 'summary_reopened', p_actor_id, pg_catalog.jsonb_build_object('closed', true));
  RETURN pg_catalog.jsonb_build_object('reopened', true);
END;
$$;

-- The objectives ticked in the classroom (07 CR-03), saved as the whole list. Only objectives of the lesson's
-- linked topic count, so a stray id is ignored.
CREATE OR REPLACE FUNCTION public.save_objective_ticks(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_objective_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_count integer;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  DELETE FROM public.lesson_objective_ticks WHERE lesson_id = p_lesson_id AND NOT (objective_id = ANY (COALESCE(p_objective_ids, '{}')));
  INSERT INTO public.lesson_objective_ticks (lesson_id, objective_id, school_id, ticked_by)
  SELECT p_lesson_id, objective.id, p_school_id, p_actor_id
  FROM public.plan_objectives objective
  WHERE objective.school_id = p_school_id AND objective.topic_id = v_lesson.plan_topic_id AND objective.id = ANY (COALESCE(p_objective_ids, '{}'))
  ON CONFLICT DO NOTHING;
  SELECT pg_catalog.count(*)::integer INTO v_count FROM public.lesson_objective_ticks WHERE lesson_id = p_lesson_id;
  RETURN v_count;
END;
$$;

-- ---------------------------------------------------------------------------
-- Lessons list: a lesson marked missed is Missed
-- ---------------------------------------------------------------------------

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
                                 WHERE recap.live_class_id = lesson.id AND recap.school_id = p_school_id AND recap.missed_at IS NOT NULL)
                    THEN 'missed'
                    WHEN EXISTS (SELECT 1 FROM public.live_class_recaps recap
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
      'missed', pg_catalog.count(*) FILTER (WHERE shown = 'missed'),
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


-- ---------------------------------------------------------------------------
-- Erasing a student (06 STU-11): also their summary rows.
-- ---------------------------------------------------------------------------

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
  DELETE FROM public.lesson_join_links WHERE school_id = p_school_id AND person_id = p_student_id;
  DELETE FROM public.lesson_waiting WHERE school_id = p_school_id AND student_id = p_student_id;
  DELETE FROM public.recording_consent_history WHERE school_id = p_school_id AND student_id = p_student_id;
  DELETE FROM public.lesson_summary_marks WHERE student_id = p_student_id
    AND lesson_id IN (SELECT lesson_id FROM public.lesson_summaries WHERE school_id = p_school_id);
  DELETE FROM public.lesson_summary_students WHERE student_id = p_student_id
    AND lesson_id IN (SELECT lesson_id FROM public.lesson_summaries WHERE school_id = p_school_id);
  RETURN pg_catalog.jsonb_build_object('lesson_students', v_students, 'lesson_activity', v_activity);
END;
$$;

REVOKE ALL ON FUNCTION public.lesson_summary_audience(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_summary_propose(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_summary_ready(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_lesson_summary(uuid, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_lesson_summary(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reopen_lesson_summary(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.undo_close_lesson_without_summary(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_lesson_missed(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_objective_ticks(uuid, uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_hub_list(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erase_student_lesson_data(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_summary_audience(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_summary_propose(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_summary_ready(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_lesson_summary(uuid, uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_lesson_summary(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.reopen_lesson_summary(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.undo_close_lesson_without_summary(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_lesson_missed(uuid, uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_objective_ticks(uuid, uuid, uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_hub_list(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.erase_student_lesson_data(uuid, uuid) TO service_role;
