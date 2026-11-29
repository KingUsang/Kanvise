-- Lessons data model and commands (20261209090000_lessons_model.sql).
-- Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(138);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f6a01', 'Lessons A', 'lm-a', 'centre'),
  ('00000000-0000-4000-8000-0000000f6a02', 'Lessons B', 'lm-b', 'centre');

--   Ada admin of A who does not teach   Olu admin of A who teaches
--   Tess, Tim tutors of A               Bob tutor of B
--   Sam, Sue, Zed students of A (Zed is on no course)    Ben student of B
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6c01', '00000000-0000-4000-8000-0000000f6a01', 'admin',   'LM-ADA',  'Ada',  'Admin',   'lm-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b02', '00000000-0000-4000-8000-0000000f6c02', '00000000-0000-4000-8000-0000000f6a01', 'admin',   'LM-OLU',  'Olu',  'Owner',   'lm-olu@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6c03', '00000000-0000-4000-8000-0000000f6a01', 'tutor',   'LM-TESS', 'Tess', 'Tutor',   'lm-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b04', '00000000-0000-4000-8000-0000000f6c04', '00000000-0000-4000-8000-0000000f6a01', 'tutor',   'LM-TIM',  'Tim',  'Tutor',   'lm-tim@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b06', '00000000-0000-4000-8000-0000000f6c06', '00000000-0000-4000-8000-0000000f6a02', 'tutor',   'LM-BOB',  'Bob',  'Other',   'lm-bob@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b10', '00000000-0000-4000-8000-0000000f6c10', '00000000-0000-4000-8000-0000000f6a01', 'student', 'LM-SAM',  'Sam',  'Student', 'lm-sam@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b11', NULL,                                   '00000000-0000-4000-8000-0000000f6a01', 'student', 'LM-SUE',  'Sue',  'Noemail', NULL),
  ('00000000-0000-4000-8000-0000000f6b12', '00000000-0000-4000-8000-0000000f6c12', '00000000-0000-4000-8000-0000000f6a01', 'student', 'LM-ZED',  'Zed',  'Nocourse','lm-zed@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b13', '00000000-0000-4000-8000-0000000f6c13', '00000000-0000-4000-8000-0000000f6a02', 'student', 'LM-BEN',  'Ben',  'Other',   'lm-ben@example.invalid');
INSERT INTO public.student_centre_memberships (student_id, school_id, source) VALUES
  ('00000000-0000-4000-8000-0000000f6b10', '00000000-0000-4000-8000-0000000f6a01', 'manual'),
  ('00000000-0000-4000-8000-0000000f6b12', '00000000-0000-4000-8000-0000000f6a01', 'manual');
UPDATE public.account_memberships SET can_teach = true
WHERE person_id = '00000000-0000-4000-8000-0000000f6b02' AND school_id = '00000000-0000-4000-8000-0000000f6a01' AND role = 'admin';

-- C1: Tess and Olu teach Sam and Sue. C2: Tim teaches Sam. C3 (account B): Bob teaches Ben.
CREATE TEMP TABLE lm_course AS
  SELECT 'c1'::text AS k, (public.create_product_course('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01',
    'Algebra', 'lm-algebra', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6b02']::uuid[],
    ARRAY['00000000-0000-4000-8000-0000000f6b10', '00000000-0000-4000-8000-0000000f6b11']::uuid[]) ->> 'course_id')::uuid AS id
  UNION ALL
  SELECT 'c2', (public.create_product_course('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01',
    'Physics', 'lm-physics', 'Science', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f6b04']::uuid[], ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[]) ->> 'course_id')::uuid
  UNION ALL
  SELECT 'c3', (public.create_product_course('00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6b06',
    'Other maths', 'lm-other', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f6b06']::uuid[], ARRAY['00000000-0000-4000-8000-0000000f6b13']::uuid[]) ->> 'course_id')::uuid;
INSERT INTO public.courses (id, school_id, kind, name, slug, created_by, is_sample) VALUES
  ('00000000-0000-4000-8000-0000000f6e01', '00000000-0000-4000-8000-0000000f6a01', 'course', 'Sample', 'lm-sample', '00000000-0000-4000-8000-0000000f6b01', true);
INSERT INTO public.courses (id, school_id, kind, name, slug, created_by, status, archived_at) VALUES
  ('00000000-0000-4000-8000-0000000f6e02', '00000000-0000-4000-8000-0000000f6a01', 'course', 'Archived', 'lm-archived', '00000000-0000-4000-8000-0000000f6b01', 'archived', now());

-- A plan topic on C1 and one on C2.
INSERT INTO public.course_plans (id, school_id, course_id, status, activated_at) VALUES
  ('00000000-0000-4000-8000-0000000f6d01', '00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c1'), 'active', now()),
  ('00000000-0000-4000-8000-0000000f6d02', '00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c2'), 'active', now());
INSERT INTO public.plan_modules (id, school_id, plan_id, title, position) VALUES
  ('00000000-0000-4000-8000-0000000f6d11', '00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d01', 'Equations', 1),
  ('00000000-0000-4000-8000-0000000f6d12', '00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d02', 'Motion', 1);
INSERT INTO public.plan_topics (id, school_id, module_id, course_id, title, position) VALUES
  ('00000000-0000-4000-8000-0000000f6d21', '00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d11', (SELECT id FROM lm_course WHERE k = 'c1'), 'Quadratics', 1),
  ('00000000-0000-4000-8000-0000000f6d22', '00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d12', (SELECT id FROM lm_course WHERE k = 'c2'), 'Forces', 1);

-- Local wall time d days from today at hour h.
CREATE FUNCTION pg_temp.fut(d integer, h integer) RETURNS timestamp LANGUAGE sql AS
  $$ SELECT (date_trunc('day', now() AT TIME ZONE 'UTC') + d * interval '1 day' + h * interval '1 hour')::timestamp $$;

-- Lock-down.
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.lesson_students', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.lesson_notes', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.lesson_activity', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.lesson_series', 'SELECT')
  AND has_table_privilege('service_role', 'public.lesson_students', 'INSERT'),
  'only service_role reaches the lesson tables');
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.schedule_lessons(uuid, uuid, uuid, uuid, text, uuid, text, timestamp, integer, uuid[], smallint[], integer, integer, date)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.cancel_lessons(uuid, uuid, uuid, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.reschedule_lessons(uuid, uuid, uuid, timestamp, integer, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.save_lesson_notes(uuid, uuid, uuid, text)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.lesson_clashes(uuid, uuid, uuid[], timestamptz[], integer, uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.erase_student_lesson_data(uuid, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.restore_lessons(uuid, uuid, uuid[])', 'EXECUTE'),
  'only service_role runs the lesson commands');

-- Who may act.
SELECT is(public.lesson_actor_role('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01'), 'admin', 'an admin is an admin');
SELECT is(public.lesson_actor_role('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03'), 'tutor', 'a tutor is a tutor');
SELECT is(public.lesson_actor_role('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b10'), NULL, 'a student has no role here');
SELECT is(public.lesson_actor_role('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b06'), NULL, 'a tutor of another account has no role here');

-- Repeats.
SELECT is((SELECT count(*)::int FROM public.lesson_occurrences(pg_temp.fut(5, 10), 'Africa/Lagos', NULL, NULL, NULL, NULL)), 1, 'no repeat is one lesson');
SELECT is((SELECT count(*)::int FROM public.lesson_occurrences(pg_temp.fut(5, 10), 'Africa/Lagos', ARRAY[1]::smallint[], 1, 4, NULL)), 4, 'every week for 4 lessons is 4 lessons');
SELECT is((SELECT count(*)::int FROM public.lesson_occurrences(pg_temp.fut(5, 10), 'Africa/Lagos', ARRAY[1, 3]::smallint[], 1, 5, NULL)), 5, 'two days a week for 5 lessons is 5 lessons');
SELECT is((SELECT count(*)::int FROM public.lesson_occurrences('2031-03-03 10:00', 'Africa/Lagos', ARRAY[1]::smallint[], 2, NULL, '2031-03-31')), 3, 'every 2 weeks until a date counts the dates inside it');
SELECT is((SELECT min(scheduled_at) FROM public.lesson_occurrences('2031-03-04 10:00', 'Africa/Lagos', ARRAY[2, 4]::smallint[], 1, 3, NULL)), '2031-03-04 09:00:00+00'::timestamptz, 'the first lesson is at the chosen time in the zone');
SELECT is((SELECT array_agg(occurrence_date ORDER BY n) FROM public.lesson_occurrences('2031-03-04 10:00', 'Africa/Lagos', ARRAY[2, 4]::smallint[], 1, 3, NULL)),
  ARRAY['2031-03-04', '2031-03-06', '2031-03-11']::date[], 'two days a week go Tuesday, Thursday, Tuesday');
SELECT is((SELECT array_agg(scheduled_at ORDER BY n) FROM public.lesson_occurrences('2031-03-24 09:00', 'Europe/London', ARRAY[1]::smallint[], 1, 2, NULL)),
  ARRAY['2031-03-24 09:00:00+00', '2031-03-31 08:00:00+00']::timestamptz[], 'a series keeps its wall time across a clock change');
SELECT throws_ok($$ SELECT * FROM public.lesson_occurrences('2031-03-04 10:00', 'Africa/Lagos', ARRAY[1]::smallint[], 1, 53, NULL) $$, 'P0001', 'TOO_MANY_LESSONS', 'a count over 52 is refused');
SELECT throws_ok($$ SELECT * FROM public.lesson_occurrences('2031-03-04 10:00', 'Africa/Lagos', ARRAY[1]::smallint[], 1, NULL, '2033-03-04') $$, 'P0001', 'TOO_MANY_LESSONS', 'a date that needs more than 52 lessons is refused');
SELECT throws_ok($$ SELECT * FROM public.lesson_occurrences('2031-03-04 10:00', 'Africa/Lagos', ARRAY[1]::smallint[], 1, NULL, NULL) $$, 'P0001', 'INVALID_REPEAT', 'a repeat needs an end');
SELECT throws_ok($$ SELECT * FROM public.lesson_occurrences('2031-03-04 10:00', 'Africa/Lagos', ARRAY[9]::smallint[], 1, 3, NULL) $$, 'P0001', 'INVALID_REPEAT', 'a weekday must be 1 to 7');
SELECT throws_ok($$ SELECT * FROM public.lesson_occurrences('2031-03-04 10:00', 'Nowhere/Land', NULL, NULL, NULL, NULL) $$, 'P0001', 'INVALID_TIMEZONE', 'a zone must exist');

-- Schedule one lesson (Tess, her own, for Sam and Sue).
CREATE TEMP TABLE lm_one AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
    '00000000-0000-4000-8000-0000000f6b03', '  Quadratics  ', '00000000-0000-4000-8000-0000000f6d21', 'Africa/Lagos', pg_temp.fut(10, 10), 60,
    ARRAY['00000000-0000-4000-8000-0000000f6b10', '00000000-0000-4000-8000-0000000f6b11']::uuid[], NULL, NULL, NULL, NULL) AS res;
SELECT is((SELECT jsonb_array_length(res -> 'lesson_ids') FROM lm_one), 1, 'one lesson was made');
SELECT results_eq($$
  SELECT title, status, access_mode, timezone, duration_minutes, tutor_overlap_allowed, series_id IS NULL, plan_topic_id::text, created_by::text, course_id = (SELECT id FROM lm_course WHERE k = 'c1')
  FROM public.live_classes WHERE id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid
$$, $$ VALUES ('Quadratics'::text, 'scheduled'::text, 'enrolled_learners'::text, 'Africa/Lagos'::text, 60, true, true,
  '00000000-0000-4000-8000-0000000f6d21'::text, '00000000-0000-4000-8000-0000000f6b03'::text, true) $$, 'the lesson is stored scheduled, in its zone, linked to its topic');
SELECT is((SELECT count(*)::int FROM public.lesson_students WHERE lesson_id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid AND removed_at IS NULL), 2, 'both students are on the lesson');
SELECT is((SELECT count(*)::int FROM public.lesson_activity WHERE lesson_id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid AND event = 'created'), 1, 'one created event is recorded');
SELECT is((SELECT scheduled_at FROM public.live_classes WHERE id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid), (pg_temp.fut(10, 10) AT TIME ZONE 'Africa/Lagos'), 'the time is the wall time in the zone');

-- A weekly series (Olu, an admin who teaches, for Tess's course).
CREATE TEMP TABLE lm_series AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b02', (SELECT id FROM lm_course WHERE k = 'c1'),
    '00000000-0000-4000-8000-0000000f6b02', 'Weekly algebra', NULL, 'Africa/Lagos', pg_temp.fut(20, 15), 45,
    ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], ARRAY[extract(isodow FROM pg_temp.fut(20, 15))::smallint], 1, 4, NULL) AS res;
SELECT is((SELECT jsonb_array_length(res -> 'lesson_ids') FROM lm_series), 4, 'a weekly repeat of 4 makes 4 lessons');
SELECT is((SELECT count(DISTINCT series_id)::int FROM public.live_classes WHERE id IN (SELECT (jsonb_array_elements_text(res -> 'lesson_ids'))::uuid FROM lm_series)), 1, 'they share one series');
SELECT is((SELECT count(DISTINCT (scheduled_at AT TIME ZONE 'Africa/Lagos')::time)::int FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lm_series)), 1, 'they keep one wall time');
SELECT is((SELECT count(*)::int FROM public.lesson_students WHERE lesson_id IN (SELECT (jsonb_array_elements_text(res -> 'lesson_ids'))::uuid FROM lm_series)), 4, 'each has its student');
SELECT is((SELECT weekdays::text || ends_after::text FROM public.lesson_series WHERE id = (SELECT (res ->> 'series_id')::uuid FROM lm_series)),
  ('{' || extract(isodow FROM pg_temp.fut(20, 15))::int || '}4')::text, 'the series rule is stored');

-- Who may schedule what.
SELECT is((SELECT jsonb_array_length(public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', (SELECT id FROM lm_course WHERE k = 'c2'),
  '00000000-0000-4000-8000-0000000f6b04', 'Forces', '00000000-0000-4000-8000-0000000f6d22', 'Africa/Lagos', pg_temp.fut(11, 9), 60,
  ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) -> 'lesson_ids')), 1, 'an admin can schedule for a tutor of the course');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b02', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'NOT_ALLOWED', 'a tutor cannot schedule for another tutor');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b10', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'NOT_ALLOWED', 'a student cannot schedule');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b06', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'NOT_ALLOWED', 'a person from another account cannot schedule here');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b04', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'TUTOR_NOT_ON_COURSE', 'the tutor must teach the course');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b01', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'TUTOR_NOT_ON_COURSE', 'an admin who is not a tutor of the course cannot be the tutor');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b12']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'STUDENT_NOT_ON_COURSE', 'a student who is not on the course cannot be added');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b13']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'STUDENT_NOT_ON_COURSE', 'a student of another account cannot be added');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY[]::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'STUDENT_REQUIRED', 'a lesson needs a student');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6e01',
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'COURSE_NOT_AVAILABLE', 'the sample course takes no lessons');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6e02',
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'COURSE_NOT_AVAILABLE', 'an archived course takes no lessons');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', (SELECT id FROM lm_course WHERE k = 'c3'),
  '00000000-0000-4000-8000-0000000f6b06', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b13']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'COURSE_NOT_AVAILABLE', 'a course of another account is not found');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', '00000000-0000-4000-8000-0000000f6d22', 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'TOPIC_NOT_ON_COURSE', 'a topic of another course cannot be linked');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(-1, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'NOT_IN_FUTURE', 'a time in the past is refused');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], ARRAY[1]::smallint[], 1, 53, NULL) $$,
  'P0001', 'TOO_MANY_LESSONS', 'more than 52 lessons are refused');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', '   ', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 60, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'TITLE_REQUIRED', 'a topic is required');
SELECT throws_ok($$ SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'X', NULL, 'Africa/Lagos', pg_temp.fut(12, 10), 5, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) $$,
  'P0001', 'INVALID_DURATION', 'a lesson is 15 to 240 minutes');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE school_id = '00000000-0000-4000-8000-0000000f6a01'), 6, 'refused requests saved nothing (1 + 4 + 1 lessons)');
SELECT is((SELECT count(*)::int FROM public.lesson_series), 1, 'and no series was left behind');

-- Clashes warn, they do not block (05 LW-2).
SELECT is((SELECT jsonb_array_length(public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
  '00000000-0000-4000-8000-0000000f6b03', 'Overlapping', NULL, 'Africa/Lagos', pg_temp.fut(10, 10) + interval '30 minutes', 60,
  ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) -> 'lesson_ids')), 1, 'a lesson that overlaps the tutor''s other lesson is saved');
SELECT results_eq($$
  SELECT kind, title FROM public.lesson_clashes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ARRAY[]::uuid[],
    ARRAY[(pg_temp.fut(10, 10) AT TIME ZONE 'Africa/Lagos')], 60, ARRAY[]::uuid[])
$$, $$ VALUES ('tutor'::text, 'Quadratics'::text), ('tutor', 'Overlapping') $$, 'the tutor clash lists both lessons');
SELECT results_eq($$
  SELECT kind, student_id::text FROM public.lesson_clashes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b04',
    ARRAY['00000000-0000-4000-8000-0000000f6b11']::uuid[], ARRAY[(pg_temp.fut(10, 10) AT TIME ZONE 'Africa/Lagos')], 60, ARRAY[]::uuid[])
$$, $$ VALUES ('student'::text, '00000000-0000-4000-8000-0000000f6b11'::text) $$,
  'a student clash names the student and the lesson they are in');
SELECT is((SELECT count(*)::int FROM public.lesson_clashes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ARRAY[]::uuid[],
  ARRAY[(pg_temp.fut(10, 10) AT TIME ZONE 'Africa/Lagos')], 60, ARRAY[((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid])), 1, 'a lesson being moved is left out of its own clash');
SELECT is((SELECT count(*)::int FROM public.lesson_clashes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ARRAY[]::uuid[],
  ARRAY[(pg_temp.fut(10, 12) AT TIME ZONE 'Africa/Lagos')], 60, ARRAY[]::uuid[])), 0, 'back to back lessons do not clash');
SELECT is((SELECT count(*)::int FROM public.lesson_clashes('00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6b03',
  ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], ARRAY[(pg_temp.fut(10, 10) AT TIME ZONE 'Africa/Lagos')], 60, ARRAY[]::uuid[])), 0, 'another account sees none of these lessons');

-- The old rule still protects lessons made the old way.
INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status)
VALUES ('00000000-0000-4000-8000-0000000f6f01', '00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c2'),
  '00000000-0000-4000-8000-0000000f6b04', 'Old way', pg_temp.fut(30, 8) AT TIME ZONE 'UTC', 60, '00000000-0000-4000-8000-0000000f6b01', 'scheduled');
SELECT throws_ok($$
  INSERT INTO public.live_classes (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status)
  VALUES ('00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c2'), '00000000-0000-4000-8000-0000000f6b04', 'Old way again',
    pg_temp.fut(30, 8) AT TIME ZONE 'UTC', 60, '00000000-0000-4000-8000-0000000f6b01', 'scheduled')
$$, '23P01', NULL, 'two old style lessons for one tutor at one time are still refused');

-- Reschedule.
SELECT throws_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b04', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, pg_temp.fut(13, 10), NULL, 'this') $$,
  'P0001', 'NOT_ALLOWED', 'a tutor cannot move another tutor''s lesson');
SELECT throws_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6b06', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, pg_temp.fut(13, 10), NULL, 'this') $$,
  'P0001', 'LESSON_NOT_FOUND', 'another account cannot find the lesson');
SELECT throws_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, pg_temp.fut(-2, 10), NULL, 'this') $$,
  'P0001', 'NOT_IN_FUTURE', 'a move to the past is refused');
SELECT is((SELECT (public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, pg_temp.fut(13, 14), 90, 'this') -> 'lesson_ids')::text IS NOT NULL), true, 'the tutor moves their own lesson');
SELECT results_eq($$ SELECT scheduled_at, duration_minutes FROM public.live_classes WHERE id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid $$,
  $$ SELECT (pg_temp.fut(13, 14) AT TIME ZONE 'Africa/Lagos'), 90 $$, 'it has the new time and length');
SELECT is((SELECT details ->> 'timezone' FROM public.lesson_activity WHERE lesson_id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid AND event = 'rescheduled'), 'Africa/Lagos', 'the move is recorded with the old and new time');
-- This and following: move the second lesson of the series by +1 day and 1 hour.
CREATE TEMP TABLE lm_before AS
  SELECT id, occurrence_date, scheduled_at FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lm_series);
SELECT is(jsonb_array_length(public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b02',
  (SELECT id FROM lm_before ORDER BY scheduled_at OFFSET 1 LIMIT 1), (SELECT (scheduled_at AT TIME ZONE 'Africa/Lagos') + interval '1 day 1 hour' FROM lm_before ORDER BY scheduled_at OFFSET 1 LIMIT 1), NULL, 'following') -> 'lesson_ids'),
  3, 'this and following moves the lesson and the two after it');
SELECT is((SELECT count(*)::int FROM public.live_classes lesson JOIN lm_before before ON before.id = lesson.id
  WHERE lesson.scheduled_at = before.scheduled_at), 1, 'the first lesson of the series did not move');
SELECT is((SELECT count(*)::int FROM public.live_classes lesson JOIN lm_before before ON before.id = lesson.id
  WHERE lesson.scheduled_at = before.scheduled_at + interval '1 day 1 hour' AND lesson.occurrence_date = before.occurrence_date + 1), 3, 'the others moved by the same amount');
SELECT is((SELECT count(*)::int FROM public.lesson_activity WHERE event = 'rescheduled' AND lesson_id IN (SELECT id FROM lm_before)), 3, 'each moved lesson has an event');
-- A started lesson cannot be moved; a lesson that was never held can.
INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, tutor_overlap_allowed, access_mode) VALUES
  ('00000000-0000-4000-8000-0000000f6f02', '00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c1'), '00000000-0000-4000-8000-0000000f6b03', 'Live one', now() - interval '10 minutes', 60, '00000000-0000-4000-8000-0000000f6b01', 'live', true, 'enrolled_learners'),
  ('00000000-0000-4000-8000-0000000f6f03', '00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c1'), '00000000-0000-4000-8000-0000000f6b03', 'Never held', now() - interval '3 days', 60, '00000000-0000-4000-8000-0000000f6b01', 'scheduled', true, 'enrolled_learners'),
  ('00000000-0000-4000-8000-0000000f6f05', '00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c1'), '00000000-0000-4000-8000-0000000f6b03', 'Ended', now() - interval '2 days', 60, '00000000-0000-4000-8000-0000000f6b01', 'scheduled', true, 'enrolled_learners'),
  ('00000000-0000-4000-8000-0000000f6f04', '00000000-0000-4000-8000-0000000f6a01', NULL, '00000000-0000-4000-8000-0000000f6b03', 'Shared link', now() + interval '40 days', 60, '00000000-0000-4000-8000-0000000f6b01', 'scheduled', true, 'anyone_with_link');
SELECT throws_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6f02', pg_temp.fut(14, 10), NULL, 'this') $$,
  'P0001', 'LESSON_NOT_EDITABLE', 'a live lesson cannot be moved');
SELECT throws_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6f04', pg_temp.fut(14, 10), NULL, 'this') $$,
  'P0001', 'LESSON_NOT_EDITABLE', 'a lesson with no course cannot be moved');
SELECT lives_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6f03', pg_temp.fut(14, 10), NULL, 'this') $$,
  'a lesson that was never held can be moved to a future time');

-- Cancel and Undo.
CREATE TEMP TABLE lm_cancel AS
  SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, 'this', 'Tutor is ill') AS res;
SELECT is((SELECT jsonb_array_length(res -> 'lesson_ids') FROM lm_cancel), 1, 'one lesson was cancelled');
SELECT results_eq($$ SELECT status, cancelled_by::text, cancelled_at IS NOT NULL FROM public.live_classes WHERE id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid $$,
  $$ VALUES ('cancelled'::text, '00000000-0000-4000-8000-0000000f6b03'::text, true) $$, 'it is cancelled, with who and when');
SELECT results_eq($$ SELECT payload ->> 'reason', jsonb_array_length(payload -> 'studentIds'), status, run_at > now() + interval '4 minutes' FROM public.durable_jobs WHERE job_type = 'notify_class_cancelled' AND payload ->> 'id' = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0) $$,
  $$ VALUES ('Tutor is ill'::text, 2, 'pending'::text, true) $$, 'the notice for its two students waits five minutes');
SELECT throws_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, 'this', NULL) $$,
  'P0001', 'LESSON_NOT_EDITABLE', 'a cancelled lesson cannot be cancelled again');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE school_id = '00000000-0000-4000-8000-0000000f6a01' AND status = 'cancelled'), 1, 'only that lesson is cancelled');
SELECT lives_ok($$ SELECT public.restore_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ARRAY[((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid]) $$, 'Undo puts the lesson back');
SELECT results_eq($$ SELECT l.status, l.cancelled_at IS NULL, j.status FROM public.live_classes l, public.durable_jobs j WHERE l.id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid AND j.payload ->> 'id' = l.id::text $$,
  $$ VALUES ('scheduled'::text, true, 'cancelled'::text) $$, 'and the waiting notice is cancelled');
-- This and following on the series, then Undo too late.
CREATE TEMP TABLE lm_cancel2 AS
  SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b02',
    (SELECT id FROM lm_before ORDER BY scheduled_at OFFSET 2 LIMIT 1), 'following', NULL) AS res;
SELECT is((SELECT jsonb_array_length(res -> 'lesson_ids') FROM lm_cancel2), 2, 'this and following cancels two lessons');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE id IN (SELECT id FROM lm_before) AND status = 'scheduled'), 2, 'the earlier lessons stay');
UPDATE public.live_classes SET cancelled_at = now() - interval '6 minutes' WHERE id = (SELECT (jsonb_array_elements_text(res -> 'lesson_ids'))::uuid FROM lm_cancel2 LIMIT 1);
SELECT throws_ok($$ SELECT public.restore_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b02', ARRAY(SELECT (jsonb_array_elements_text(res -> 'lesson_ids'))::uuid FROM lm_cancel2)) $$,
  'P0001', 'UNDO_EXPIRED', 'Undo after five minutes is refused');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE id IN (SELECT id FROM lm_before) AND status = 'cancelled'), 2, 'and none of them came back');
INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, tutor_overlap_allowed, access_mode) VALUES
  ('00000000-0000-4000-8000-0000000f6f07', '00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c1'), '00000000-0000-4000-8000-0000000f6b03', 'Never held two', now() - interval '2 days', 60, '00000000-0000-4000-8000-0000000f6b01', 'scheduled', true, 'enrolled_learners');
-- I10: a Not held lesson (scheduled, its end has passed) can be closed as cancelled, with no notice and no Undo.
SELECT throws_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6f02', 'this', NULL) $$,
  'P0001', 'LESSON_NOT_EDITABLE', 'a live lesson cannot be cancelled');
SELECT throws_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b04', '00000000-0000-4000-8000-0000000f6f07', 'this', NULL) $$,
  'P0001', 'NOT_ALLOWED', 'another tutor cannot cancel a Not held lesson');
SELECT is(public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6f07', 'this', 'Never happened') -> 'lesson_ids',
  '["00000000-0000-4000-8000-0000000f6f07"]'::jsonb, 'a lesson that was never held can be cancelled');
SELECT results_eq($$ SELECT status, cancelled_by::text, cancelled_at IS NOT NULL FROM public.live_classes WHERE id = '00000000-0000-4000-8000-0000000f6f07' $$,
  $$ VALUES ('cancelled'::text, '00000000-0000-4000-8000-0000000f6b03'::text, true) $$, 'it is closed as cancelled with who and when');
SELECT results_eq($$ SELECT event, details ->> 'reason', details ->> 'not_held' FROM public.lesson_activity WHERE lesson_id = '00000000-0000-4000-8000-0000000f6f07' AND event = 'cancelled' $$,
  $$ VALUES ('cancelled'::text, 'Never happened'::text, 'true'::text) $$, 'the cancel is in its activity');
SELECT is((SELECT count(*)::int FROM public.durable_jobs WHERE job_type = 'notify_class_cancelled' AND payload ->> 'id' = '00000000-0000-4000-8000-0000000f6f07'), 0, 'no notice is queued for a lesson that is over');
SELECT throws_ok($$ SELECT public.restore_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ARRAY['00000000-0000-4000-8000-0000000f6f07'::uuid]) $$,
  'P0001', 'UNDO_EXPIRED', 'a Not held lesson that was cancelled cannot be put back');
SELECT throws_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6f07', 'this', NULL) $$,
  'P0001', 'LESSON_NOT_EDITABLE', 'and it cannot be cancelled twice');
SELECT throws_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b04', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, 'this', NULL) $$,
  'P0001', 'NOT_ALLOWED', 'a tutor cannot cancel another tutor''s lesson');

-- Students on a lesson.
SELECT throws_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, ARRAY[]::uuid[]) $$,
  'P0001', 'STUDENT_REQUIRED', 'a lesson keeps at least one student');
SELECT throws_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, ARRAY['00000000-0000-4000-8000-0000000f6b12']::uuid[]) $$,
  'P0001', 'STUDENT_NOT_ON_COURSE', 'a student who is not on the course is refused');
SELECT is(public.set_lesson_students('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[]),
  '{"added": 0, "removed": 1}'::jsonb, 'Sue is taken off the lesson');
SELECT is((SELECT removed_at IS NOT NULL FROM public.lesson_students WHERE lesson_id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid AND student_id = '00000000-0000-4000-8000-0000000f6b11'), true, 'her row stays, marked removed');
SELECT is(public.set_lesson_students('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, ARRAY['00000000-0000-4000-8000-0000000f6b10', '00000000-0000-4000-8000-0000000f6b11']::uuid[]),
  '{"added": 1, "removed": 0}'::jsonb, 'and can be added back');
SELECT is((SELECT count(*)::int FROM public.lesson_activity WHERE event = 'students_changed' AND lesson_id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid), 2, 'both changes are recorded');

-- Tutor of a lesson.
SELECT throws_ok($$ SELECT public.set_lesson_tutor('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ARRAY[((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid], '00000000-0000-4000-8000-0000000f6b02') $$,
  'P0001', 'NOT_ALLOWED', 'only an admin changes the tutor');
SELECT throws_ok($$ SELECT public.set_lesson_tutor('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', ARRAY[((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid], '00000000-0000-4000-8000-0000000f6b04') $$,
  'P0001', 'TUTOR_NOT_ON_COURSE', 'the new tutor must teach the course');
SELECT is(jsonb_array_length(public.set_lesson_tutor('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', ARRAY[((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid], '00000000-0000-4000-8000-0000000f6b02') -> 'lesson_ids'), 1, 'an admin hands the lesson to another tutor of the course');
SELECT is((SELECT tutor_id::text FROM public.live_classes WHERE id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid), '00000000-0000-4000-8000-0000000f6b02', 'the lesson has the new tutor');

-- Notes.
SELECT lives_ok($$ SELECT public.save_lesson_notes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b02', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, 'First') $$, 'the tutor saves a note');
SELECT lives_ok($$ SELECT public.save_lesson_notes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, 'Second') $$, 'an admin saves it again');
SELECT results_eq($$ SELECT count(*)::int, max(body) FROM public.lesson_notes WHERE lesson_id = ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid $$, $$ VALUES (1, 'Second'::text) $$, 'there is one note per lesson');
SELECT throws_ok($$ SELECT public.save_lesson_notes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, 'Mine') $$,
  'P0001', 'NOT_ALLOWED', 'a tutor who is not the lesson''s tutor cannot write its note');
SELECT throws_ok($$ SELECT public.save_lesson_notes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b10', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, 'Hi') $$,
  'P0001', 'NOT_ALLOWED', 'a student cannot write a note');
SELECT throws_ok($$ SELECT public.save_lesson_notes('00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6b06', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, 'Hi') $$,
  'P0001', 'LESSON_NOT_FOUND', 'another account cannot reach the lesson');
SELECT throws_ok($$ SELECT public.save_lesson_notes('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', ((SELECT res FROM lm_one) -> 'lesson_ids' ->> 0)::uuid, repeat('x', 20001)) $$,
  'P0001', 'NOTES_TOO_LONG', 'a note over 20000 characters is refused');

-- Cancel all the lessons of a course (Cancel them and archive).
SELECT throws_ok($$ SELECT public.cancel_course_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'), NULL) $$,
  'P0001', 'NOT_ALLOWED', 'only an admin cancels a whole course');
SELECT is(jsonb_array_length(public.cancel_course_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', (SELECT id FROM lm_course WHERE k = 'c1'), 'Course closed') -> 'lesson_ids'),
  5, 'every lesson of the course that has not ended is cancelled');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE course_id = (SELECT id FROM lm_course WHERE k = 'c2') AND status = 'scheduled'), 2, 'lessons of other courses are left alone');

-- Erase a student.
SELECT is(public.erase_student_lesson_data('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b11') ->> 'lesson_students', '1', 'Sue is taken off every lesson');
SELECT is((SELECT count(*)::int FROM public.lesson_students WHERE student_id = '00000000-0000-4000-8000-0000000f6b11'), 0, 'no row of hers is left');
SELECT is((SELECT count(*)::int FROM public.lesson_students WHERE student_id = '00000000-0000-4000-8000-0000000f6b10'), 7, 'other students are untouched');
SELECT is(public.erase_student_lesson_data('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b11') ->> 'lesson_students', '0', 'a second call finds nothing');

-- Review round: a lesson keeps its own student list (students_managed).
CREATE TEMP TABLE lm_sue AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
    '00000000-0000-4000-8000-0000000f6b03', 'Sue only', NULL, 'Africa/Lagos', pg_temp.fut(50, 10), 60,
    ARRAY['00000000-0000-4000-8000-0000000f6b11']::uuid[], NULL, NULL, NULL, NULL) AS res;
SELECT is((SELECT students_managed FROM public.live_classes WHERE id = ((SELECT res FROM lm_sue) -> 'lesson_ids' ->> 0)::uuid), true, 'a lesson made by schedule_lessons keeps its own student list');
SELECT is(public.erase_student_lesson_data('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b11') ->> 'lesson_students', '1', 'erasing the only student takes her off the lesson');
SELECT results_eq($$
  SELECT lesson.students_managed, (SELECT count(*)::int FROM public.lesson_students member WHERE member.lesson_id = lesson.id)
  FROM public.live_classes lesson WHERE lesson.id = ((SELECT res FROM lm_sue) -> 'lesson_ids' ->> 0)::uuid
$$, $$ VALUES (true, 0) $$, 'the lesson has no students left and is still a managed lesson, so it does not fall back to the whole course');
SELECT is((SELECT students_managed FROM public.live_classes WHERE id = '00000000-0000-4000-8000-0000000f6f05'), false, 'a lesson made the old way is not managed');
-- Not held (scheduled, end passed): students can still be set. A live lesson cannot.
SELECT is(public.set_lesson_students('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6f05', ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[]),
  '{"added": 1, "removed": 0}'::jsonb, 'a Not held lesson can have its students set');
SELECT is((SELECT students_managed FROM public.live_classes WHERE id = '00000000-0000-4000-8000-0000000f6f05'), true, 'and then keeps its own student list');
SELECT throws_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6f02', ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[]) $$,
  'P0001', 'LESSON_NOT_EDITABLE', 'a live lesson cannot have its students set');

-- A series that two tutors share: a tutor changes only their own lessons.
CREATE TEMP TABLE lm_two AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
    '00000000-0000-4000-8000-0000000f6b03', 'Shared series', NULL, 'Africa/Lagos', pg_temp.fut(60, 10), 60,
    ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], ARRAY[extract(isodow FROM pg_temp.fut(60, 10))::smallint], 1, 4, NULL) AS res;
SELECT public.set_lesson_tutor('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01',
  ARRAY(SELECT (jsonb_array_elements_text(res -> 'lesson_ids'))::uuid FROM lm_two OFFSET 2), '00000000-0000-4000-8000-0000000f6b02');
CREATE TEMP TABLE lm_two_before AS
  SELECT id, scheduled_at, tutor_id FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lm_two);
SELECT is((SELECT count(DISTINCT tutor_id)::int FROM lm_two_before), 2, 'the series has lessons of two tutors');
SELECT results_eq($$
  SELECT jsonb_array_length(r -> 'lesson_ids'), (r ->> 'skipped')::int FROM (
    SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03',
      (SELECT id FROM lm_two_before ORDER BY scheduled_at LIMIT 1), (SELECT (scheduled_at AT TIME ZONE 'Africa/Lagos') + interval '1 hour' FROM lm_two_before ORDER BY scheduled_at LIMIT 1), NULL, 'following') AS r
  ) moved
$$, $$ VALUES (2, 2) $$, 'a tutor moving this and following moves their own two lessons and skips the other tutor''s two');
SELECT is((SELECT count(*)::int FROM public.live_classes lesson JOIN lm_two_before before ON before.id = lesson.id
  WHERE before.tutor_id = '00000000-0000-4000-8000-0000000f6b02' AND lesson.scheduled_at = before.scheduled_at), 2, 'the other tutor''s lessons did not move');
SELECT is((SELECT start_time::text FROM public.lesson_series WHERE id = (SELECT (res ->> 'series_id')::uuid FROM lm_two)), '10:00:00', 'the series rule is left alone when some lessons were skipped');
SELECT results_eq($$
  SELECT jsonb_array_length(r -> 'lesson_ids'), (r ->> 'skipped')::int FROM (
    SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_two_before ORDER BY scheduled_at LIMIT 1), 'following', NULL) AS r
  ) cancelled
$$, $$ VALUES (2, 0) $$, 'a tutor cancelling this and following cancels their own two lessons (the other tutor''s two stayed on the old series when the move split it)');
SELECT is((SELECT count(*)::int FROM public.live_classes lesson JOIN lm_two_before before ON before.id = lesson.id
  WHERE before.tutor_id = '00000000-0000-4000-8000-0000000f6b02' AND lesson.status = 'scheduled'), 2, 'the other tutor''s lessons are still scheduled');
SELECT is(jsonb_array_length(public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01',
  (SELECT id FROM lm_two_before WHERE tutor_id = '00000000-0000-4000-8000-0000000f6b02' ORDER BY scheduled_at LIMIT 1),
  (SELECT (scheduled_at AT TIME ZONE 'Africa/Lagos') + interval '1 hour' FROM lm_two_before WHERE tutor_id = '00000000-0000-4000-8000-0000000f6b02' ORDER BY scheduled_at LIMIT 1), NULL, 'following') -> 'lesson_ids'),
  2, 'an admin moving this and following moves every later lesson, whoever teaches it');

-- A series that crosses a clock change keeps its wall time when moved, and its rule follows.
CREATE FUNCTION pg_temp.monday_before_clock_change() RETURNS timestamp LANGUAGE sql AS
  $$ SELECT (make_date(extract(year FROM now())::int + 1, 3, 31) - extract(dow FROM make_date(extract(year FROM now())::int + 1, 3, 31))::int - 6 + time '09:00')::timestamp $$;
CREATE TEMP TABLE lm_clock AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', (SELECT id FROM lm_course WHERE k = 'c1'),
    '00000000-0000-4000-8000-0000000f6b03', 'Across the clocks', NULL, 'Europe/London', pg_temp.monday_before_clock_change(), 60,
    ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], ARRAY[1]::smallint[], 1, 3, NULL) AS res;
SELECT is((SELECT array_agg((scheduled_at AT TIME ZONE 'UTC')::time ORDER BY scheduled_at) FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lm_clock)),
  ARRAY['09:00', '08:00', '08:00']::time[], 'the series starts in winter time and moves to summer time');
SELECT is(jsonb_array_length(public.reschedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03',
  (SELECT id FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lm_clock) ORDER BY scheduled_at LIMIT 1),
  pg_temp.monday_before_clock_change() + interval '8 days 1 hour', NULL, 'following') -> 'lesson_ids'), 3, 'moving the series past the clock change by 8 days and an hour moves all three lessons');
SELECT is((SELECT array_agg((scheduled_at AT TIME ZONE 'Europe/London')::time ORDER BY scheduled_at) FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lm_clock)),
  ARRAY['10:00', '10:00', '10:00']::time[], 'all three keep the same wall time after the move');
SELECT is((SELECT array_agg((scheduled_at AT TIME ZONE 'UTC')::time ORDER BY scheduled_at) FROM public.live_classes WHERE series_id = (SELECT (res ->> 'series_id')::uuid FROM lm_clock)),
  ARRAY['09:00', '09:00', '09:00']::time[], 'all three are now in summer time, so 10:00 local is 09:00 UTC');
SELECT results_eq($$ SELECT start_time::text, weekdays::text, timezone FROM public.lesson_series WHERE id = (SELECT (res ->> 'series_id')::uuid FROM lm_clock) $$,
  $$ VALUES ('10:00:00'::text, '{2}'::text, 'Europe/London'::text) $$, 'the series rule has the new start time and weekday');

-- Undo after "Cancel them and archive": the course is archived, so the lessons stay cancelled.
CREATE TEMP TABLE lm_archive AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', (SELECT id FROM lm_course WHERE k = 'c2'),
    '00000000-0000-4000-8000-0000000f6b04', 'Before archive', NULL, 'Africa/Lagos', pg_temp.fut(70, 10), 60,
    ARRAY['00000000-0000-4000-8000-0000000f6b10']::uuid[], NULL, NULL, NULL, NULL) AS res;
CREATE TEMP TABLE lm_archived AS
  SELECT public.cancel_course_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', (SELECT id FROM lm_course WHERE k = 'c2'), 'Closing') AS res;
SELECT ok((SELECT (res -> 'lesson_ids') ? ((SELECT res FROM lm_archive) -> 'lesson_ids' ->> 0) FROM lm_archived), 'the lesson was cancelled with its course');
UPDATE public.courses SET status = 'archived', archived_at = now() WHERE id = (SELECT id FROM lm_course WHERE k = 'c2');
SELECT throws_ok($$ SELECT public.restore_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', ARRAY(SELECT (jsonb_array_elements_text(res -> 'lesson_ids'))::uuid FROM lm_archived)) $$,
  'P0001', 'UNDO_EXPIRED', 'Undo is refused once the course is archived');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE id IN (SELECT (jsonb_array_elements_text(res -> 'lesson_ids'))::uuid FROM lm_archived) AND status = 'scheduled'), 0, 'and none of the lessons came back');

-- Cancelling an older lesson (students_managed false) still queues the notice, in the old shape:
-- the course and no student list, so the runner tells the course's enrolled students.
INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status, tutor_overlap_allowed, access_mode) VALUES
  ('00000000-0000-4000-8000-0000000f6f06', '00000000-0000-4000-8000-0000000f6a01', (SELECT id FROM lm_course WHERE k = 'c1'), '00000000-0000-4000-8000-0000000f6b03', 'Older lesson', now() + interval '70 days', 60, '00000000-0000-4000-8000-0000000f6b01', 'scheduled', true, 'enrolled_learners');
SELECT is((SELECT students_managed FROM public.live_classes WHERE id = '00000000-0000-4000-8000-0000000f6f06'), false, 'the older lesson has no student list of its own');
SELECT lives_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6f06', 'this', 'Tutor is ill') $$, 'an older lesson can be cancelled');
SELECT results_eq($$ SELECT payload ->> 'courseId', payload ? 'studentIds', payload ->> 'reason', status, run_at > now() + interval '4 minutes' FROM public.durable_jobs WHERE job_type = 'notify_class_cancelled' AND payload ->> 'id' = '00000000-0000-4000-8000-0000000f6f06' $$,
  $$ VALUES ((SELECT id::text FROM lm_course WHERE k = 'c1'), false, 'Tutor is ill'::text, 'pending'::text, true) $$, 'its notice is queued with the course and no student list');
-- A managed lesson whose students were all erased queues no notice.
SELECT is((SELECT count(*)::int FROM public.durable_jobs WHERE job_type = 'notify_class_cancelled' AND payload ->> 'id' = ((SELECT res FROM lm_sue) -> 'lesson_ids' ->> 0)), 0, 'no notice has been queued for the managed lesson with nobody left');
SELECT lives_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ((SELECT res FROM lm_sue) -> 'lesson_ids' ->> 0)::uuid, 'this', NULL) $$, 'the managed lesson with nobody left can be cancelled');

SELECT * FROM finish();
ROLLBACK;
