-- The shared lesson link (20270103091000_open_lesson_link.sql): who gets one, joining by name, adding and removing
-- people on a one-off lesson, recording, and who may call the functions. Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(23);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000cc001', 'Open A', 'op-a', 'centre');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000cc101', '00000000-0000-4000-8000-0000000cc201', '00000000-0000-4000-8000-0000000cc001', 'admin',   'OP-ADA',  'Ada',  'Admin', 'op-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000cc102', '00000000-0000-4000-8000-0000000cc202', '00000000-0000-4000-8000-0000000cc001', 'tutor',   'OP-TESS', 'Tess', 'Tutor', 'op-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000cc110', NULL,                                   '00000000-0000-4000-8000-0000000cc001', 'student', 'OP-SUE',  'Sue',  'Obi',   NULL);

CREATE TEMP TABLE op AS SELECT ((public.schedule_one_off_lesson(
  '00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc101', '00000000-0000-4000-8000-0000000cc102',
  'Taster', 'UTC', (now() AT TIME ZONE 'UTC') + interval '2 days', 60, '{}'::uuid[], true)) -> 'lesson_ids' ->> 0)::uuid AS lesson;

CREATE FUNCTION pg_temp.link(replace boolean, n integer) RETURNS uuid LANGUAGE sql AS
  $$ SELECT public.create_lesson_open_link('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc102',
       (SELECT lesson FROM op), ('00000000-0000-4000-8000-0000000cc30' || n)::uuid, repeat(n::text, 64), replace) $$;
CREATE FUNCTION pg_temp.join_as(token integer, n integer, name text) RETURNS jsonb LANGUAGE sql AS
  $$ SELECT public.join_lesson_by_open_link(repeat(token::text, 64), name, 'Obi',
       ('00000000-0000-4000-8000-0000000cc40' || n)::uuid, repeat('a' || n::text, 32)) $$;

SELECT is(pg_temp.link(false, 1), '00000000-0000-4000-8000-0000000cc301'::uuid, 'an empty free one-off lesson gets a link');
SELECT is(pg_temp.link(false, 2), '00000000-0000-4000-8000-0000000cc301'::uuid, 'asking again gives the same one');
SELECT is((public.lesson_recording_decision('00000000-0000-4000-8000-0000000cc001', (SELECT lesson FROM op))) ->> 'decision', 'consent_missing', 'it is not recorded');

SELECT is(pg_temp.join_as(1, 1, 'Bola') ->> 'ok', 'true', 'a name is enough to join');
SELECT results_eq($$ SELECT p.first_name, p.email IS NULL, p.onboarding_status::text FROM public.lesson_students ls JOIN public.user_profiles p ON p.id = ls.student_id
  WHERE ls.lesson_id = (SELECT lesson FROM op) $$, $$ VALUES ('Bola'::text, true, 'not_invited'::text) $$, 'they are a name-only student on the lesson');
SELECT is((SELECT count(*)::integer FROM public.lesson_join_links WHERE lesson_id = (SELECT lesson FROM op) AND revoked_at IS NULL), 1, 'with a personal link of their own');
SELECT throws_ok($$ SELECT pg_temp.join_as(1, 2, '  ') $$, 'P0001', 'NAME_REQUIRED', 'a blank name is refused');

SELECT is(pg_temp.link(true, 3), '00000000-0000-4000-8000-0000000cc303'::uuid, 'a new link can be made');
SELECT is(pg_temp.join_as(1, 3, 'Late') ->> 'reason', 'replaced', 'and the old one stops working');

SELECT is(public.ensure_lesson_join_link('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc102', (SELECT lesson FROM op),
  (SELECT student_id FROM public.lesson_students WHERE lesson_id = (SELECT lesson FROM op) LIMIT 1), 'student',
  '00000000-0000-4000-8000-0000000cc409', repeat('9', 64)), '00000000-0000-4000-8000-0000000cc401'::uuid, 'asking for a link does not replace the one they have');

SELECT lives_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc101', (SELECT lesson FROM op),
  ARRAY['00000000-0000-4000-8000-0000000cc110']::uuid[]) $$, 'an admin can add any student to a one-off lesson');
SELECT is((SELECT student_id FROM public.lesson_students WHERE lesson_id = (SELECT lesson FROM op) AND removed_at IS NULL), '00000000-0000-4000-8000-0000000cc110'::uuid, 'and only they are on it');
SELECT lives_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc101', (SELECT lesson FROM op), '{}'::uuid[]) $$, 'a one-off lesson can be emptied');

INSERT INTO public.payment_offers (school_id, created_by, tutor_id, target, lesson_id, title, price_minor, price_currency, token_hash)
VALUES ('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc101', '00000000-0000-4000-8000-0000000cc102', 'lesson', (SELECT lesson FROM op), 'Taster', 1000, 'GBP', repeat('f', 64));
SELECT is(pg_temp.join_as(3, 4, 'Free') ->> 'reason', 'paid', 'a paid lesson cannot be joined by the shared link');
SELECT is(pg_temp.link(false, 5), NULL, 'and gets no link');

SELECT ok(NOT has_function_privilege('anon', 'public.join_lesson_by_open_link(text,text,text,uuid,text,boolean)', 'EXECUTE'), 'visitors cannot call the join function directly');
SELECT ok(NOT has_table_privilege('authenticated', 'public.lesson_open_links', 'SELECT'), 'nor read the links');

-- A second lesson, with Record this lesson switched on.
CREATE TEMP TABLE rec AS SELECT ((public.schedule_one_off_lesson(
  '00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc101', '00000000-0000-4000-8000-0000000cc102',
  'Recorded', 'UTC', (now() AT TIME ZONE 'UTC') + interval '3 days', 60, '{}'::uuid[], true)) -> 'lesson_ids' ->> 0)::uuid AS lesson;
SELECT public.create_lesson_open_link('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc102',
  (SELECT lesson FROM rec), '00000000-0000-4000-8000-0000000cc306', repeat('6', 64), false, true);

SELECT is((public.lesson_recording_decision('00000000-0000-4000-8000-0000000cc001', (SELECT lesson FROM rec))) ->> 'decision', 'recorded', 'a recorded link is ready to record before anyone joins');
SELECT is(pg_temp.join_as(6, 6, 'Nope') ->> 'reason', 'consent_needed', 'nobody joins it without agreeing');
SELECT is(public.join_lesson_by_open_link(repeat('6', 64), 'Yemi', 'Obi', '00000000-0000-4000-8000-0000000cc407', repeat('a7', 32), true) ->> 'ok', 'true', 'agreeing lets them in');
SELECT results_eq($$ SELECT d.recording_consent, d.recording_consent_by = d.student_id FROM public.student_details d
  JOIN public.lesson_students ls ON ls.student_id = d.student_id WHERE ls.lesson_id = (SELECT lesson FROM rec) $$,
  $$ VALUES (true, true) $$, 'and their consent is saved');
SELECT is((public.lesson_recording_decision('00000000-0000-4000-8000-0000000cc001', (SELECT lesson FROM rec))) ->> 'decision', 'recorded', 'so the lesson is recorded');
SELECT public.create_lesson_open_link('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc102',
  (SELECT lesson FROM rec), '00000000-0000-4000-8000-0000000cc308', repeat('8', 64), true);
SELECT is(public.lesson_open_link_state(repeat('8', 64)) ->> 'record', 'true', 'a new link keeps the choice');

SELECT * FROM finish();
ROLLBACK;
