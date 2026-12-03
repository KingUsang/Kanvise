-- Lessons fixes (20261210090000_lessons_fixes.sql): lessons at any hour and across midnight,
-- tutor overlap in every active status, backfill of older lessons, following moves, the list function.
-- Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(62);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f7a01', 'Fixes A', 'lf-a', 'centre');

--   Ada admin. Tess, Tim tutors. Sam, Sue students (both on the course taught by Tess and Tim).
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000f7b01', '00000000-0000-4000-8000-0000000f7c01', '00000000-0000-4000-8000-0000000f7a01', 'admin',   'LF-ADA',  'Ada',  'Admin',   'lf-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000f7b03', '00000000-0000-4000-8000-0000000f7c03', '00000000-0000-4000-8000-0000000f7a01', 'tutor',   'LF-TESS', 'Tess', 'Tutor',   'lf-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000f7b04', '00000000-0000-4000-8000-0000000f7c04', '00000000-0000-4000-8000-0000000f7a01', 'tutor',   'LF-TIM',  'Tim',  'Tutor',   'lf-tim@example.invalid'),
  ('00000000-0000-4000-8000-0000000f7b10', '00000000-0000-4000-8000-0000000f7c10', '00000000-0000-4000-8000-0000000f7a01', 'student', 'LF-SAM',  'Sam',  'Student', 'lf-sam@example.invalid'),
  ('00000000-0000-4000-8000-0000000f7b11', NULL,                                   '00000000-0000-4000-8000-0000000f7a01', 'student', 'LF-SUE',  'Sue',  'Noemail', NULL);
INSERT INTO public.student_centre_memberships (student_id, school_id, source) VALUES
  ('00000000-0000-4000-8000-0000000f7b10', '00000000-0000-4000-8000-0000000f7a01', 'manual');

CREATE TEMP TABLE lf_course AS
  SELECT (public.create_product_course('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b01',
    'Algebra', 'lf-algebra', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f7b03', '00000000-0000-4000-8000-0000000f7b04']::uuid[],
    ARRAY['00000000-0000-4000-8000-0000000f7b10', '00000000-0000-4000-8000-0000000f7b11']::uuid[]) ->> 'course_id')::uuid AS id;

-- Local wall time d days from today at hour h and minute m.
CREATE FUNCTION pg_temp.fut(d integer, h integer, m integer DEFAULT 0) RETURNS timestamp LANGUAGE sql AS
  $$ SELECT (date_trunc('day', now() AT TIME ZONE 'UTC') + d * interval '1 day' + h * interval '1 hour' + m * interval '1 minute')::timestamp $$;

-- ---------------------------------------------------------------------------
-- Any hour, across midnight
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE lf_late AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03', (SELECT id FROM lf_course),
    '00000000-0000-4000-8000-0000000f7b03', 'Late lesson', NULL, 'Africa/Lagos', pg_temp.fut(10, 23), 120,
    ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], NULL, NULL, NULL, NULL) AS res;
SELECT is(jsonb_array_length((SELECT res -> 'lesson_ids' FROM lf_late)), 1, 'a lesson from 23:00 to 01:00 is accepted');
SELECT results_eq($$ SELECT (scheduled_at AT TIME ZONE 'Africa/Lagos')::time::text, ((scheduled_at + duration_minutes * interval '1 minute') AT TIME ZONE 'Africa/Lagos')::time::text,
  ((scheduled_at + duration_minutes * interval '1 minute') AT TIME ZONE 'Africa/Lagos')::date - (scheduled_at AT TIME ZONE 'Africa/Lagos')::date
  FROM public.live_classes WHERE id = ((SELECT res FROM lf_late) -> 'lesson_ids' ->> 0)::uuid $$,
  $$ VALUES ('23:00:00'::text, '01:00:00'::text, 1) $$, 'it starts at 23:00 and ends at 01:00 the next day');
SELECT is((SELECT occurrence_date FROM public.live_classes WHERE id = ((SELECT res FROM lf_late) -> 'lesson_ids' ->> 0)::uuid), pg_temp.fut(10, 0)::date, 'it belongs to the day it starts');

SELECT lives_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b04', (SELECT id FROM lf_course),
    '00000000-0000-4000-8000-0000000f7b04', 'Just after midnight', NULL, 'Africa/Lagos', pg_temp.fut(11, 0, 30), 45,
    ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], NULL, NULL, NULL, NULL) $$, 'a lesson starting at 00:30 is accepted');
SELECT lives_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b04', (SELECT id FROM lf_course),
    '00000000-0000-4000-8000-0000000f7b04', 'Night owl', NULL, 'Africa/Lagos', pg_temp.fut(12, 3, 15), 240,
    ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], NULL, NULL, NULL, NULL) $$, 'a lesson starting at 03:15 and lasting 4 hours is accepted');

-- Move a lesson so that it crosses midnight.
SELECT lives_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
  ((SELECT res FROM lf_late) -> 'lesson_ids' ->> 0)::uuid, pg_temp.fut(14, 23, 30), 90, 'this') $$, 'a lesson can be moved to 23:30 for 90 minutes');
SELECT is((SELECT ((scheduled_at + duration_minutes * interval '1 minute') AT TIME ZONE 'Africa/Lagos')::time::text FROM public.live_classes WHERE id = ((SELECT res FROM lf_late) -> 'lesson_ids' ->> 0)::uuid),
  '01:00:00', 'and it ends at 01:00 the next day');

-- A weekly 23:00 series across a clock change keeps its local time.
CREATE FUNCTION pg_temp.monday_before_clock_change() RETURNS timestamp LANGUAGE sql AS
  $$ SELECT (make_date(extract(year FROM now())::int + 1, 3, 31) - extract(dow FROM make_date(extract(year FROM now())::int + 1, 3, 31))::int - 6 + time '23:00')::timestamp $$;
CREATE TEMP TABLE lf_clock AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03', (SELECT id FROM lf_course),
    '00000000-0000-4000-8000-0000000f7b03', 'Across the clocks late', NULL, 'Europe/London', pg_temp.monday_before_clock_change(), 120,
    ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], ARRAY[1]::smallint[], 1, 3, NULL) AS res;
SELECT is((SELECT array_agg((scheduled_at AT TIME ZONE 'Europe/London')::time::text ORDER BY scheduled_at) FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lf_clock)),
  ARRAY['23:00:00', '23:00:00', '23:00:00'], 'a 23:00 series keeps 23:00 local time across the clock change');
SELECT is((SELECT array_agg((scheduled_at AT TIME ZONE 'UTC')::time::text ORDER BY scheduled_at) FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lf_clock)),
  ARRAY['23:00:00', '22:00:00', '22:00:00'], 'which is one hour earlier in UTC after it');
SELECT is((SELECT array_agg(((scheduled_at + duration_minutes * interval '1 minute') AT TIME ZONE 'Europe/London')::time::text ORDER BY scheduled_at) FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lf_clock)),
  ARRAY['01:00:00', '01:00:00', '01:00:00'], 'and every lesson ends at 01:00 local time');

-- ---------------------------------------------------------------------------
-- I1: the tutor overlap rule covers starting, ready and ending
-- ---------------------------------------------------------------------------

INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, access_mode) VALUES
  ('00000000-0000-4000-8000-0000000f7f01', '00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b04', 'Ready one', now() + interval '60 days', 60, '00000000-0000-4000-8000-0000000f7b01', 'ready', 'enrolled_learners');
SELECT throws_ok($$ INSERT INTO public.live_classes (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, access_mode)
  VALUES ('00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b04', 'Over a ready lesson', now() + interval '60 days 30 minutes', 60, '00000000-0000-4000-8000-0000000f7b01', 'scheduled', 'enrolled_learners') $$,
  '23P01', NULL, 'an older style lesson cannot overlap a ready lesson of the same tutor');
UPDATE public.live_classes SET status = 'starting' WHERE id = '00000000-0000-4000-8000-0000000f7f01';
SELECT throws_ok($$ INSERT INTO public.live_classes (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, access_mode)
  VALUES ('00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b04', 'Over a starting lesson', now() + interval '60 days 30 minutes', 60, '00000000-0000-4000-8000-0000000f7b01', 'scheduled', 'enrolled_learners') $$,
  '23P01', NULL, 'nor a starting lesson');
UPDATE public.live_classes SET status = 'ending' WHERE id = '00000000-0000-4000-8000-0000000f7f01';
SELECT throws_ok($$ INSERT INTO public.live_classes (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, access_mode)
  VALUES ('00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b04', 'Over an ending lesson', now() + interval '60 days 30 minutes', 60, '00000000-0000-4000-8000-0000000f7b01', 'scheduled', 'enrolled_learners') $$,
  '23P01', NULL, 'nor an ending lesson');
UPDATE public.live_classes SET status = 'completed' WHERE id = '00000000-0000-4000-8000-0000000f7f01';
SELECT lives_ok($$ INSERT INTO public.live_classes (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, access_mode)
  VALUES ('00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b04', 'Over a finished lesson', now() + interval '60 days 30 minutes', 60, '00000000-0000-4000-8000-0000000f7b01', 'scheduled', 'enrolled_learners') $$,
  'a finished lesson does not block');
SELECT lives_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b04', (SELECT id FROM lf_course),
    '00000000-0000-4000-8000-0000000f7b04', 'Warned only', NULL, 'Africa/Lagos', pg_temp.fut(60, 11), 60, ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'a lesson made by the lesson commands still only warns about a clash');

-- ---------------------------------------------------------------------------
-- I5: older lessons still to come get their students
-- ---------------------------------------------------------------------------

INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, tutor_overlap_allowed, access_mode) VALUES
  ('00000000-0000-4000-8000-0000000f7f10', '00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b03', 'Older future', now() + interval '80 days', 60, '00000000-0000-4000-8000-0000000f7b01', 'scheduled', false, 'enrolled_learners'),
  ('00000000-0000-4000-8000-0000000f7f11', '00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b03', 'Older past', now() - interval '80 days', 60, '00000000-0000-4000-8000-0000000f7b01', 'scheduled', false, 'enrolled_learners'),
  ('00000000-0000-4000-8000-0000000f7f12', '00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b03', 'Older cancelled', now() + interval '81 days', 60, '00000000-0000-4000-8000-0000000f7b01', 'cancelled', false, 'enrolled_learners');
SELECT ok(public.backfill_lesson_students() >= 1, 'the backfill reports the lessons it gave a list');
SELECT is((SELECT count(*)::int FROM public.lesson_students WHERE lesson_id = '00000000-0000-4000-8000-0000000f7f10' AND backfilled AND removed_at IS NULL), 2, 'an older future lesson gets both enrolled students');
SELECT is((SELECT students_managed FROM public.live_classes WHERE id = '00000000-0000-4000-8000-0000000f7f10'), true, 'and becomes a managed lesson');
SELECT is((SELECT count(*)::int FROM public.lesson_students WHERE lesson_id IN ('00000000-0000-4000-8000-0000000f7f11', '00000000-0000-4000-8000-0000000f7f12')), 0, 'a past or cancelled older lesson is left alone');
SELECT is(public.backfill_lesson_students(), 0, 'running the backfill again changes nothing');
SELECT is((SELECT count(*)::int FROM public.lesson_clashes('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b04',
  ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], ARRAY[now() + interval '80 days 10 minutes'], 30, ARRAY[]::uuid[]) WHERE kind = 'student'), 1, 'a student clash with an older lesson is now seen');
SELECT lives_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03', '00000000-0000-4000-8000-0000000f7f10', 'this', NULL) $$, 'a backfilled lesson can be cancelled');
SELECT results_eq($$ SELECT event, params ->> 'lessonId', status, release_at > now() + interval '4 minutes'
  FROM public.held_messages WHERE subject_key = 'lesson:00000000-0000-4000-8000-0000000f7f10' $$,
  $$ VALUES ('lesson_cancelled'::text, '00000000-0000-4000-8000-0000000f7f10'::text, 'held'::text, true) $$,
  'its cancellation is held for the Undo window');

-- ---------------------------------------------------------------------------
-- I14, I32: this and following checks every lesson and splits the series
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE lf_week AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03', (SELECT id FROM lf_course),
    '00000000-0000-4000-8000-0000000f7b03', 'Weekly', NULL, 'Africa/Lagos', pg_temp.fut(100, 9), 60,
    ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], ARRAY[extract(isodow FROM pg_temp.fut(100, 9))::smallint], 1, 4, NULL) AS res;
CREATE TEMP TABLE lf_week_ids AS
  SELECT id, scheduled_at, row_number() OVER (ORDER BY scheduled_at) AS n FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lf_week);
CREATE TEMP TABLE lf_week_before AS
  SELECT scheduled_at, series_id, occurrence_date, id FROM public.live_classes WHERE id IN (SELECT id FROM lf_week_ids);

SELECT is((SELECT count(*)::int FROM public.lesson_move_starts('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
  (SELECT id FROM lf_week_ids WHERE n = 3), pg_temp.fut(100 + 14, 10), 'following')), 2, 'a following move lists the lesson and the one after it');
SELECT is((SELECT array_agg(new_start ORDER BY new_start) FROM public.lesson_move_starts('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
  (SELECT id FROM lf_week_ids WHERE n = 3), pg_temp.fut(100 + 14, 10), 'following')),
  ARRAY[(pg_temp.fut(100 + 14, 10) AT TIME ZONE 'Africa/Lagos'), (pg_temp.fut(100 + 21, 10) AT TIME ZONE 'Africa/Lagos')], 'each new start keeps the same shift');
SELECT is((SELECT count(*)::int FROM public.lesson_move_starts('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
  (SELECT id FROM lf_week_ids WHERE n = 3), pg_temp.fut(100 + 14, 10), 'this')), 1, 'a move of this lesson only lists it');
SELECT throws_ok($$ SELECT * FROM public.lesson_move_starts('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b04',
  (SELECT id FROM lf_week_ids WHERE n = 3), pg_temp.fut(100 + 14, 10), 'following') $$, 'P0001', 'NOT_ALLOWED', 'another tutor cannot ask about it');

CREATE TEMP TABLE lf_split AS
  SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
    (SELECT id FROM lf_week_ids WHERE n = 3), pg_temp.fut(100 + 15, 10), 90, 'following') AS res;
SELECT is((SELECT (res ->> 'series_split')::boolean FROM lf_split), true, 'a move from the middle of a series splits it');
SELECT is((SELECT count(*)::int FROM public.live_classes lesson JOIN lf_week_before before ON before.id = lesson.id
  WHERE lesson.id IN (SELECT id FROM lf_week_ids WHERE n <= 2) AND lesson.scheduled_at = before.scheduled_at AND lesson.series_id = before.series_id AND lesson.occurrence_date = before.occurrence_date), 2,
  'the earlier lessons keep their time and their series');
SELECT results_eq($$ SELECT start_time::text, duration_minutes, weekdays::text, ends_after FROM public.lesson_series WHERE id = (SELECT (res ->> 'series_id')::uuid FROM lf_week) $$,
  $$ SELECT '09:00:00'::text, 60, ARRAY[extract(isodow FROM pg_temp.fut(100, 9))::smallint]::text, 4 $$, 'the old rule is exactly as it was');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lf_week)), 2, 'it describes only the two lessons left on it');
SELECT isnt((SELECT res ->> 'series_id' FROM lf_split), (SELECT res ->> 'series_id' FROM lf_week), 'the moved lessons are on a new series');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lf_split)), 2, 'the new series has the two moved lessons');
SELECT results_eq($$ SELECT start_time::text, duration_minutes, weekdays::text, ends_after, timezone FROM public.lesson_series WHERE id = (SELECT (res ->> 'series_id')::uuid FROM lf_split) $$,
  $$ SELECT '10:00:00'::text, 90, ARRAY[extract(isodow FROM pg_temp.fut(100 + 15, 10))::smallint]::text, 2, 'Africa/Lagos'::text $$, 'the new rule has the new time, length, weekday and count');

-- A move of every lesson changes the one series in place.
CREATE TEMP TABLE lf_all AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03', (SELECT id FROM lf_course),
    '00000000-0000-4000-8000-0000000f7b03', 'Whole series', NULL, 'Africa/Lagos', pg_temp.fut(200, 9), 60,
    ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], ARRAY[extract(isodow FROM pg_temp.fut(200, 9))::smallint], 1, 3, NULL) AS res;
CREATE TEMP TABLE lf_all_moved AS
  SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
    (SELECT id FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lf_all) ORDER BY scheduled_at LIMIT 1), pg_temp.fut(200, 23), NULL, 'following') AS res;
SELECT is((SELECT (res ->> 'series_split')::boolean FROM lf_all_moved), false, 'moving every lesson of a series does not split it');
SELECT is((SELECT res ->> 'series_id' FROM lf_all_moved), (SELECT res ->> 'series_id' FROM lf_all), 'the series stays the same');
SELECT is((SELECT start_time::text FROM public.lesson_series WHERE id = (SELECT (res ->> 'series_id')::uuid FROM lf_all)), '23:00:00', 'and its rule has the new time, which may be late at night');

-- ---------------------------------------------------------------------------
-- I13: the list in the database
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE lf_list AS
  SELECT public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, NULL, NULL, NULL, 'all', NULL, '-date', 1, 5) AS res;
SELECT is(jsonb_array_length((SELECT res -> 'ids' FROM lf_list)), 5, 'a page has at most the page size');
SELECT ok((SELECT (res ->> 'total')::int FROM lf_list) > 5, 'the total counts all the lessons');
SELECT is((SELECT (res -> 'counts' ->> 'all')::int FROM lf_list), (SELECT (res ->> 'total')::int FROM lf_list), 'the all tab count is the total');
SELECT is((SELECT array_agg(scheduled_at ORDER BY ord) FROM (SELECT l.scheduled_at, e.ord FROM jsonb_array_elements_text((SELECT res -> 'ids' FROM lf_list)) WITH ORDINALITY e(id, ord) JOIN public.live_classes l ON l.id = e.id::uuid) x),
  (SELECT array_agg(scheduled_at ORDER BY scheduled_at DESC) FROM (SELECT scheduled_at FROM public.live_classes WHERE school_id = '00000000-0000-4000-8000-0000000f7a01' ORDER BY scheduled_at DESC LIMIT 5) y), 'the default order is newest first');
SELECT is((SELECT (public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, NULL, NULL, NULL, 'all', NULL, '-date', 9999, 5) ->> 'page')::int),
  (SELECT (res ->> 'page_count')::int FROM lf_list), 'a page past the end gives the last page');
SELECT is((SELECT jsonb_array_length(public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, NULL, NULL, NULL, 'all', 'night owl', 'date', 1, 50) -> 'ids')), 1, 'search finds a lesson by its topic');
SELECT ok(public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, NULL, NULL, NULL, 'all', 'sue noemail', 'date', 1, 50) -> 'ids' ? '00000000-0000-4000-8000-0000000f7f11', 'search finds an older past lesson by the name of a student on its course');
SELECT is((SELECT jsonb_array_length(public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b04', NULL, NULL, NULL, NULL, 'all', 'night owl', 'date', 1, 50) -> 'ids')), 1, 'a tutor filter keeps their own lessons');
SELECT is((SELECT jsonb_array_length(public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03', NULL, NULL, NULL, NULL, 'all', 'night owl', 'date', 1, 50) -> 'ids')), 0, 'and not the lessons of another tutor');
SELECT ok(public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, '00000000-0000-4000-8000-0000000f7b11', NULL, NULL, 'all', NULL, 'date', 1, 50) -> 'ids' ? '00000000-0000-4000-8000-0000000f7f10', 'the student filter sees the older lessons that were given a student list');
SELECT ok(public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, '00000000-0000-4000-8000-0000000f7b11', NULL, NULL, 'all', NULL, 'date', 1, 50) -> 'ids' ? '00000000-0000-4000-8000-0000000f7f11', 'the student filter also finds an older past lesson through the course enrolment');
SELECT ok(public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, '00000000-0000-4000-8000-0000000f7b10', NULL, NULL, 'all', NULL, 'date', 1, 50) -> 'ids' ? '00000000-0000-4000-8000-0000000f7f11', 'for each enrolled student');
SELECT is((SELECT (public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, NULL, NULL, NULL, 'cancelled', NULL, 'date', 1, 50) ->> 'total')::int),
  (SELECT count(*)::int FROM public.live_classes WHERE school_id = '00000000-0000-4000-8000-0000000f7a01' AND status = 'cancelled'), 'the Cancelled tab lists the cancelled lessons');
SELECT is((SELECT (public.lesson_hub_list('00000000-0000-4000-8000-0000000f7a01', NULL, NULL, NULL, NULL, NULL, 'not_held', NULL, 'date', 1, 50) ->> 'total')::int),
  (SELECT count(*)::int FROM public.live_classes WHERE school_id = '00000000-0000-4000-8000-0000000f7a01' AND status = 'scheduled' AND scheduled_at + duration_minutes * interval '1 minute' <= now()), 'the Not held tab lists scheduled lessons whose end has passed');

-- ---------------------------------------------------------------------------
-- Clock change: a move into and across the spring-forward night (Europe/London)
-- ---------------------------------------------------------------------------

-- Saturday 28 March 23:00 of next year is GMT; the clocks go forward at 01:00 on Sunday 29 March (last Sunday of March).
CREATE FUNCTION pg_temp.clock_saturday() RETURNS timestamp LANGUAGE sql AS
  $$ SELECT (make_date(extract(year FROM now())::int + 2, 3, 31) - extract(dow FROM make_date(extract(year FROM now())::int + 2, 3, 31))::int - 1 + time '23:00')::timestamp $$;
CREATE TEMP TABLE lf_spring AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03', (SELECT id FROM lf_course),
    '00000000-0000-4000-8000-0000000f7b03', 'Spring night', NULL, 'Europe/London', pg_temp.clock_saturday() - interval '14 days', 120,
    ARRAY['00000000-0000-4000-8000-0000000f7b10']::uuid[], NULL, NULL, NULL, NULL) AS res;
SELECT lives_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
  ((SELECT res FROM lf_spring) -> 'lesson_ids' ->> 0)::uuid, pg_temp.clock_saturday(), 120, 'this') $$, 'a lesson can be moved onto the night the clocks go forward');
SELECT results_eq($$ SELECT (scheduled_at AT TIME ZONE 'UTC')::time::text, (scheduled_at AT TIME ZONE 'Europe/London')::time::text,
  ((scheduled_at + duration_minutes * interval '1 minute') AT TIME ZONE 'UTC')::time::text, ((scheduled_at + duration_minutes * interval '1 minute') AT TIME ZONE 'Europe/London')::time::text
  FROM public.live_classes WHERE id = ((SELECT res FROM lf_spring) -> 'lesson_ids' ->> 0)::uuid $$,
  $$ VALUES ('23:00:00'::text, '23:00:00'::text, '01:00:00'::text, '02:00:00'::text) $$,
  'it starts at 23:00 and its two hours end at 01:00 UTC, which is 02:00 on the new clocks');
SELECT lives_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
  ((SELECT res FROM lf_spring) -> 'lesson_ids' ->> 0)::uuid, pg_temp.clock_saturday() + interval '1 hour 30 minutes', 90, 'this') $$, 'a lesson can start at 00:30 on the night the clocks go forward');
SELECT is((SELECT (scheduled_at AT TIME ZONE 'UTC')::time::text || ' ' || duration_minutes FROM public.live_classes WHERE id = ((SELECT res FROM lf_spring) -> 'lesson_ids' ->> 0)::uuid),
  '00:30:00 90', 'the length is the minutes asked for, whatever the wall clock shows');
-- A move to a time the clocks skip (01:30 on 29 March) lands just after the gap, at 02:00 on the new clocks.
SELECT lives_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03',
  ((SELECT res FROM lf_spring) -> 'lesson_ids' ->> 0)::uuid, pg_temp.clock_saturday() + interval '2 hours 30 minutes', 60, 'this') $$, 'a lesson can be moved to a time that does not exist');
SELECT is((SELECT (scheduled_at AT TIME ZONE 'Europe/London')::time::text FROM public.live_classes WHERE id = ((SELECT res FROM lf_spring) -> 'lesson_ids' ->> 0)::uuid),
  '02:30:00', 'and it is placed after the gap, not dropped');

-- ---------------------------------------------------------------------------
-- A Not held lesson that is cancelled queues no notice
-- ---------------------------------------------------------------------------

INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, tutor_overlap_allowed, access_mode, students_managed) VALUES
  ('00000000-0000-4000-8000-0000000f7f20', '00000000-0000-4000-8000-0000000f7a01', (SELECT id FROM lf_course), '00000000-0000-4000-8000-0000000f7b03', 'Never held', now() - interval '3 days', 60, '00000000-0000-4000-8000-0000000f7b01', 'scheduled', true, 'enrolled_learners', true);
INSERT INTO public.lesson_students (school_id, lesson_id, student_id) VALUES
  ('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7f20', '00000000-0000-4000-8000-0000000f7b10');
SELECT lives_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f7a01', '00000000-0000-4000-8000-0000000f7b03', '00000000-0000-4000-8000-0000000f7f20', 'this', NULL) $$, 'a Not held lesson with a student on it can be cancelled');
SELECT is((SELECT count(*)::int FROM public.durable_jobs WHERE job_type = 'notify_class_cancelled' AND payload ->> 'id' = '00000000-0000-4000-8000-0000000f7f20'), 0, 'and no notice is queued for it');

-- ---------------------------------------------------------------------------
-- Privileges: only the service role runs the new functions
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE lf_functions (sig text);
INSERT INTO lf_functions VALUES ('public.backfill_lesson_students()'), ('public.cancel_lessons(uuid,uuid,uuid,text,text)'),
  ('public.reschedule_lessons(uuid,uuid,uuid,timestamp,integer,text)'), ('public.lesson_move_starts(uuid,uuid,uuid,timestamp,text)'),
  ('public.lesson_hub_list(uuid,uuid,uuid,uuid,timestamptz,timestamptz,text,text,text,integer,integer)');
SELECT is((SELECT count(*)::int FROM lf_functions WHERE has_function_privilege('authenticated', sig, 'EXECUTE')), 0, 'a signed-in person cannot run the lesson functions');
SELECT is((SELECT count(*)::int FROM lf_functions WHERE has_function_privilege('anon', sig, 'EXECUTE')), 0, 'a visitor cannot run them');
SELECT is((SELECT count(*)::int FROM lf_functions WHERE has_function_privilege('service_role', sig, 'EXECUTE')), 5, 'the service role can run all five');

SELECT * FROM finish();
ROLLBACK;
