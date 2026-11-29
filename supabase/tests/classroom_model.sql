-- Classroom model (20261211090000_classroom_model.sql): recording consent, join links, start, end and restart,
-- No summary needed, recording retention, and the same-slot guard on lesson moves (N8).
-- Runs with `supabase test db` in CI.
-- Two moves racing for one slot cannot be run in a single-connection test. The slot guard takes an advisory lock per
-- tutor and checks again when the transaction ends, so the second mover waits and then fails. Here the check is made
-- immediate (SET CONSTRAINTS) to show what the second mover sees.
BEGIN;

SELECT plan(67);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f8a01', 'Classroom A', 'cm-a', 'centre');

--   Ada admin. Tess, Tim tutors. Sam, Sue students (both on the course taught by Tess and Tim).
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000f8b01', '00000000-0000-4000-8000-0000000f8c01', '00000000-0000-4000-8000-0000000f8a01', 'admin',   'CM-ADA',  'Ada',  'Admin',   'cm-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000f8b03', '00000000-0000-4000-8000-0000000f8c03', '00000000-0000-4000-8000-0000000f8a01', 'tutor',   'CM-TESS', 'Tess', 'Tutor',   'cm-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000f8b04', '00000000-0000-4000-8000-0000000f8c04', '00000000-0000-4000-8000-0000000f8a01', 'tutor',   'CM-TIM',  'Tim',  'Tutor',   'cm-tim@example.invalid'),
  ('00000000-0000-4000-8000-0000000f8b10', '00000000-0000-4000-8000-0000000f8c10', '00000000-0000-4000-8000-0000000f8a01', 'student', 'CM-SAM',  'Sam',  'Student', 'cm-sam@example.invalid'),
  ('00000000-0000-4000-8000-0000000f8b11', NULL,                                   '00000000-0000-4000-8000-0000000f8a01', 'student', 'CM-SUE',  'Sue',  'Noemail', NULL),
  ('00000000-0000-4000-8000-0000000f8b12', NULL,                                   '00000000-0000-4000-8000-0000000f8a01', 'student', 'CM-ZED',  'Zed',  'Outside', NULL);
INSERT INTO public.student_centre_memberships (student_id, school_id, source) VALUES
  ('00000000-0000-4000-8000-0000000f8b10', '00000000-0000-4000-8000-0000000f8a01', 'manual');

CREATE TEMP TABLE cm_course AS
  SELECT (public.create_product_course('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b01',
    'Algebra', 'cm-algebra', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f8b03', '00000000-0000-4000-8000-0000000f8b04']::uuid[],
    ARRAY['00000000-0000-4000-8000-0000000f8b10', '00000000-0000-4000-8000-0000000f8b11']::uuid[]) ->> 'course_id')::uuid AS id;

CREATE FUNCTION pg_temp.fut(d integer, h integer, m integer DEFAULT 0) RETURNS timestamp LANGUAGE sql AS
  $$ SELECT (date_trunc('day', now() AT TIME ZONE 'UTC') + d * interval '1 day' + h * interval '1 hour' + m * interval '1 minute')::timestamp $$;

-- One lesson for Sam and Sue with Tess, at the given hour on day 5.
CREATE FUNCTION pg_temp.lesson(p_title text, p_day integer, p_hour integer, p_tutor uuid DEFAULT '00000000-0000-4000-8000-0000000f8b03') RETURNS uuid LANGUAGE sql AS
  $$ SELECT ((public.schedule_lessons('00000000-0000-4000-8000-0000000f8a01', p_tutor, (SELECT id FROM cm_course),
       p_tutor, p_title, NULL, 'Africa/Lagos', pg_temp.fut(p_day, p_hour), 60,
       ARRAY['00000000-0000-4000-8000-0000000f8b10', '00000000-0000-4000-8000-0000000f8b11']::uuid[], NULL, NULL, NULL, NULL)) -> 'lesson_ids' ->> 0)::uuid $$;

CREATE TEMP TABLE cm_l AS SELECT pg_temp.lesson('Lesson one', 5, 10) AS id;

-- ---------------------------------------------------------------------------
-- Recording consent: recorded only when every student has consent
-- ---------------------------------------------------------------------------

SELECT is((SELECT public.lesson_recording_decision('00000000-0000-4000-8000-0000000f8a01', (SELECT id FROM cm_l)) ->> 'decision'),
  'consent_missing', 'a lesson where nobody consented is not recorded');
SELECT is((SELECT jsonb_array_length(public.lesson_recording_decision('00000000-0000-4000-8000-0000000f8a01', (SELECT id FROM cm_l)) -> 'missing_student_ids')),
  2, 'and both students are named as missing');

INSERT INTO public.student_details (school_id, student_id, recording_consent, recording_consent_by, recording_consent_at) VALUES
  ('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b10', true, '00000000-0000-4000-8000-0000000f8b03', now());
SELECT is((SELECT public.lesson_recording_decision('00000000-0000-4000-8000-0000000f8a01', (SELECT id FROM cm_l)) ->> 'decision'),
  'consent_missing', 'one student without consent is enough to stop the recording');
SELECT results_eq($$ SELECT jsonb_array_elements_text(public.lesson_recording_decision('00000000-0000-4000-8000-0000000f8a01', (SELECT id FROM cm_l)) -> 'missing_student_ids') $$,
  $$ VALUES ('00000000-0000-4000-8000-0000000f8b11'::text) $$, 'only the student without consent is named');

INSERT INTO public.student_details (school_id, student_id, recording_consent, recording_consent_by) VALUES
  ('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b11', false, NULL);
SELECT is((SELECT count(*)::int FROM public.recording_consent_history WHERE student_id = '00000000-0000-4000-8000-0000000f8b11'), 0,
  'a row that starts without consent writes no history');
UPDATE public.student_details SET recording_consent = true, recording_consent_by = '00000000-0000-4000-8000-0000000f8b03'
  WHERE student_id = '00000000-0000-4000-8000-0000000f8b11';
SELECT is((SELECT public.lesson_recording_decision('00000000-0000-4000-8000-0000000f8a01', (SELECT id FROM cm_l)) ->> 'decision'),
  'recorded', 'a lesson where every student consented is recorded');
UPDATE public.student_details SET recording_consent = false WHERE student_id = '00000000-0000-4000-8000-0000000f8b11';
UPDATE public.student_details SET recording_consent = false WHERE student_id = '00000000-0000-4000-8000-0000000f8b11';
SELECT results_eq($$ SELECT consent FROM public.recording_consent_history WHERE student_id = '00000000-0000-4000-8000-0000000f8b11' ORDER BY recorded_at, consent DESC $$,
  $$ VALUES (true), (false) $$, 'each change of consent adds one history row, and the same value again adds none');
SELECT is((SELECT public.decide_lesson_recording('00000000-0000-4000-8000-0000000f8a01', (SELECT id FROM cm_l)) ->> 'decision'),
  'consent_missing', 'withdrawing consent is seen at the next check');
SELECT results_eq($$ SELECT recording_decision, recording_missing_student_ids FROM public.live_classes WHERE id = (SELECT id FROM cm_l) $$,
  $$ VALUES ('consent_missing'::text, ARRAY['00000000-0000-4000-8000-0000000f8b11']::uuid[]) $$, 'the decision and the names are kept on the lesson');

UPDATE public.schools SET record_lessons = false WHERE id = '00000000-0000-4000-8000-0000000f8a01';
SELECT is((SELECT public.lesson_recording_decision('00000000-0000-4000-8000-0000000f8a01', (SELECT id FROM cm_l)) ->> 'decision'),
  'recording_off', 'recording off on the account wins');
UPDATE public.schools SET record_lessons = true WHERE id = '00000000-0000-4000-8000-0000000f8a01';
UPDATE public.student_details SET recording_consent = true WHERE student_id = '00000000-0000-4000-8000-0000000f8b11';

-- ---------------------------------------------------------------------------
-- Join links
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE cm_link AS
  SELECT public.issue_lesson_join_link('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_l),
    '00000000-0000-4000-8000-0000000f8b10', 'student', gen_random_uuid(), repeat('a', 64)) AS id;
SELECT ok((SELECT id FROM cm_link) IS NOT NULL, 'the tutor makes a student link');
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'valid')::boolean, true, 'the link works before the lesson');
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'role'), 'student', 'and says who it is for');
SELECT is((SELECT public.lesson_link_state(repeat('z', 64)) ->> 'reason'), 'unknown', 'an unknown token is refused');
SELECT throws_ok($$ SELECT public.issue_lesson_join_link('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_l),
  '00000000-0000-4000-8000-0000000f8b12', 'student', gen_random_uuid(), repeat('b', 64)) $$, 'P0001', 'LINK_PERSON_NOT_ON_LESSON', 'a student who is not on the lesson gets no link');
SELECT throws_ok($$ SELECT public.issue_lesson_join_link('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b04', (SELECT id FROM cm_l),
  '00000000-0000-4000-8000-0000000f8b10', 'student', gen_random_uuid(), repeat('b', 64)) $$, 'P0001', 'NOT_ALLOWED', 'another tutor cannot make links for this lesson');

-- Two devices (07 CR-05).
SELECT is((SELECT public.claim_lesson_connection((SELECT id FROM cm_link), '00000000-0000-4000-8000-0000000f8d01', false) ->> 'claimed')::boolean, true, 'the first device is let in');
SELECT is((SELECT public.claim_lesson_connection((SELECT id FROM cm_link), '00000000-0000-4000-8000-0000000f8d02', false) ->> 'claimed')::boolean, false, 'a second device is asked first');
SELECT ok((SELECT other_device_opened_at IS NOT NULL FROM public.lesson_join_links WHERE id = (SELECT id FROM cm_link)), 'and the tutor can see the link was opened elsewhere');
SELECT is((SELECT active_connection_id FROM public.lesson_join_links WHERE id = (SELECT id FROM cm_link)), '00000000-0000-4000-8000-0000000f8d01'::uuid, 'the first device is still the connection');
SELECT is((SELECT public.claim_lesson_connection((SELECT id FROM cm_link), '00000000-0000-4000-8000-0000000f8d02', true) ->> 'claimed')::boolean, true, 'Join here instead takes over');
SELECT is((SELECT active_connection_id FROM public.lesson_join_links WHERE id = (SELECT id FROM cm_link)), '00000000-0000-4000-8000-0000000f8d02'::uuid, 'the second device is the connection');
UPDATE public.lesson_join_links SET active_connection_seen_at = now() - interval '5 minutes' WHERE id = (SELECT id FROM cm_link);
SELECT is((SELECT public.claim_lesson_connection((SELECT id FROM cm_link), '00000000-0000-4000-8000-0000000f8d01', false) ->> 'claimed')::boolean, true, 'a connection not seen for 90 seconds is free');

-- The keep-alive from the open room keeps the hold past 90 seconds.
UPDATE public.lesson_join_links SET active_connection_seen_at = now() - interval '5 minutes' WHERE id = (SELECT id FROM cm_link);
SELECT is(public.touch_lesson_connection((SELECT id FROM cm_link), '00000000-0000-4000-8000-0000000f8d01'), true, 'the device in the room refreshes its hold');
SELECT is((SELECT public.claim_lesson_connection((SELECT id FROM cm_link), '00000000-0000-4000-8000-0000000f8d02', false) ->> 'claimed')::boolean, false, 'so a second device is still asked first after the 90 seconds');
SELECT is(public.touch_lesson_connection((SELECT id FROM cm_link), '00000000-0000-4000-8000-0000000f8d02'), false, 'a device that does not own the connection cannot refresh it');

-- Cancel and Undo.
UPDATE public.live_classes SET status = 'cancelled' WHERE id = (SELECT id FROM cm_l);
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'reason'), 'cancelled', 'a cancelled lesson stops its links');
UPDATE public.live_classes SET status = 'scheduled' WHERE id = (SELECT id FROM cm_l);
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'valid')::boolean, true, 'Undo brings the same link back');

-- Expiry follows the lesson: 2 hours after the scheduled end, and again when the lesson starts late.
UPDATE public.live_classes SET scheduled_at = now() - interval '5 hours', status = 'scheduled' WHERE id = (SELECT id FROM cm_l);
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'reason'), 'expired', 'a link stops 2 hours after the scheduled end');
UPDATE public.live_classes SET status = 'live', lesson_started_at = now() WHERE id = (SELECT id FROM cm_l);
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'valid')::boolean, true, 'a link that ran out works once the lesson starts');
UPDATE public.live_classes SET status = 'completed', ended_at = now() - interval '3 hours' WHERE id = (SELECT id FROM cm_l);
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'reason'), 'expired', 'it stops again 2 hours after the actual end');
UPDATE public.live_classes SET ended_at = now() - interval '1 hour' WHERE id = (SELECT id FROM cm_l);
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'valid')::boolean, true, 'and works inside those 2 hours');

-- Get a new link.
UPDATE public.live_classes SET status = 'scheduled', ended_at = NULL, lesson_started_at = NULL, scheduled_at = pg_temp.fut(5, 10) AT TIME ZONE 'UTC' WHERE id = (SELECT id FROM cm_l);
SELECT lives_ok($$ SELECT public.issue_lesson_join_link('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b01', (SELECT id FROM cm_l),
  '00000000-0000-4000-8000-0000000f8b10', 'student', gen_random_uuid(), repeat('c', 64)) $$, 'an admin makes a new link');
SELECT is((SELECT public.lesson_link_state(repeat('a', 64)) ->> 'reason'), 'replaced', 'the old link stops at once');
SELECT is((SELECT public.lesson_link_state(repeat('c', 64)) ->> 'valid')::boolean, true, 'the new link works');
SELECT is((SELECT count(*)::int FROM public.lesson_activity WHERE lesson_id = (SELECT id FROM cm_l) AND event = 'link_replaced'), 1, 'Activity says the link was replaced');
SELECT throws_ok($$ INSERT INTO public.lesson_join_links (school_id, lesson_id, person_id, role, token_hash)
  VALUES ('00000000-0000-4000-8000-0000000f8a01', (SELECT id FROM cm_l), '00000000-0000-4000-8000-0000000f8b10', 'student', repeat('d', 64)) $$,
  '23505', NULL, 'a person has one active link per lesson');

-- Removed from the lesson.
UPDATE public.lesson_students SET removed_at = now() WHERE lesson_id = (SELECT id FROM cm_l) AND student_id = '00000000-0000-4000-8000-0000000f8b10';
SELECT is((SELECT public.lesson_link_state(repeat('c', 64)) ->> 'reason'), 'removed', 'a student removed from the lesson loses the link');
UPDATE public.lesson_students SET removed_at = NULL WHERE lesson_id = (SELECT id FROM cm_l) AND student_id = '00000000-0000-4000-8000-0000000f8b10';

-- ---------------------------------------------------------------------------
-- Start, end, restart
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE cm_r AS SELECT pg_temp.lesson('Lesson two', 6, 22) AS id;
SELECT throws_ok($$ SELECT public.start_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_r)) $$,
  'P0001', 'LESSON_NOT_STARTABLE', 'a lesson with no room cannot be started');
UPDATE public.live_classes SET status = 'ready' WHERE id = (SELECT id FROM cm_r);
SELECT throws_ok($$ SELECT public.start_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b04', (SELECT id FROM cm_r)) $$,
  'P0001', 'NOT_ALLOWED', 'another tutor cannot start it');
SELECT is((SELECT public.start_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_r)) ->> 'first_start')::boolean, true, 'the tutor starts the lesson');
SELECT is((SELECT public.start_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_r)) ->> 'first_start')::boolean, false, 'starting twice changes nothing');
SELECT is((SELECT count(*)::int FROM public.lesson_activity WHERE lesson_id = (SELECT id FROM cm_r) AND event = 'started'), 1, 'and Activity has one start');

UPDATE public.live_classes SET status = 'live' WHERE id = (SELECT id FROM cm_r);
SELECT is((SELECT public.end_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_r), true) ->> 'automatic')::boolean, true, 'an automatic end is recorded');
SELECT ok((SELECT restart_until > now() + interval '59 minutes' AND restart_until <= now() + interval '60 minutes' FROM public.live_classes WHERE id = (SELECT id FROM cm_r)), 'and a restart is offered for 60 minutes');
UPDATE public.live_classes SET status = 'completed', ended_at = now() WHERE id = (SELECT id FROM cm_r);
SELECT is((SELECT public.restart_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_r)) ->> 'restarted')::boolean, true, 'the tutor restarts the lesson');
SELECT results_eq($$ SELECT status, ended_at IS NULL, lesson_started_at IS NOT NULL, provider_generation > 1 FROM public.live_classes WHERE id = (SELECT id FROM cm_r) $$,
  $$ VALUES ('scheduled'::text, true, true, true) $$, 'it keeps its start, drops its end and gets a new room generation');
SELECT is((SELECT count(*)::int FROM public.lesson_activity WHERE lesson_id = (SELECT id FROM cm_r) AND event = 'restarted'), 1, 'Activity says Restarted');

UPDATE public.live_classes SET status = 'live' WHERE id = (SELECT id FROM cm_r);
SELECT public.end_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_r), false);
UPDATE public.live_classes SET status = 'completed', ended_at = now() WHERE id = (SELECT id FROM cm_r);
SELECT throws_ok($$ SELECT public.restart_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_r)) $$,
  'P0001', 'RESTART_NOT_AVAILABLE', 'a lesson the tutor ended cannot be restarted');

CREATE TEMP TABLE cm_a AS SELECT pg_temp.lesson('Lesson three', 7, 9) AS id;
UPDATE public.live_classes SET status = 'live', lesson_started_at = now() WHERE id = (SELECT id FROM cm_a);
SELECT public.end_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_a), true);
UPDATE public.live_classes SET status = 'completed', ended_at = now(), restart_until = now() - interval '1 minute' WHERE id = (SELECT id FROM cm_a);
SELECT throws_ok($$ SELECT public.restart_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_a)) $$,
  'P0001', 'RESTART_EXPIRED', 'a restart is refused after 60 minutes');
UPDATE public.live_classes SET restart_until = now() + interval '30 minutes' WHERE id = (SELECT id FROM cm_a);
INSERT INTO public.live_class_recaps (live_class_id, school_id, course_id, tutor_id, draft_body, status)
  SELECT id, school_id, course_id, tutor_id, 'A started summary', 'draft' FROM public.live_classes WHERE id = (SELECT id FROM cm_a);
SELECT throws_ok($$ SELECT public.restart_lesson('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_a)) $$,
  'P0001', 'RESTART_EXPIRED', 'a restart is refused once a summary has been started');

-- ---------------------------------------------------------------------------
-- No summary needed (08 SM-07)
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE cm_s AS SELECT pg_temp.lesson('Lesson four', 8, 9) AS id;
SELECT throws_ok($$ SELECT public.close_lesson_without_summary('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_s), 'trial', NULL) $$,
  'P0001', 'LESSON_NOT_RUNNING', 'a lesson that has not run cannot be closed without a summary');
UPDATE public.live_classes SET status = 'completed', ended_at = now() WHERE id = (SELECT id FROM cm_s);
SELECT throws_ok($$ SELECT public.close_lesson_without_summary('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_s), 'whatever', NULL) $$,
  'P0001', 'INVALID_REASON', 'an unknown reason is refused');
SELECT throws_ok($$ SELECT public.close_lesson_without_summary('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b04', (SELECT id FROM cm_s), 'trial', NULL) $$,
  'P0001', 'NOT_ALLOWED', 'another tutor cannot close it');
SELECT lives_ok($$ SELECT public.close_lesson_without_summary('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_s), 'other', 'Covered by the revision call') $$,
  'the tutor closes the lesson with a reason and a note');
SELECT results_eq($$ SELECT status, published_at IS NOT NULL, closed_without_summary, closed_reason, closed_note, published_body IS NULL FROM public.live_class_recaps WHERE live_class_id = (SELECT id FROM cm_s) $$,
  $$ VALUES ('published'::text, true, true, 'other'::text, 'Covered by the revision call'::text, true) $$, 'it keeps a published row with no body, so it counts as Complete');
SELECT is((SELECT count(*)::int FROM public.live_class_recaps WHERE live_class_id = (SELECT id FROM cm_s) AND closed_without_summary), 1, 'closing twice keeps one row');
SELECT lives_ok($$ SELECT public.close_lesson_without_summary('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT id FROM cm_s), 'other', 'Covered by the revision call') $$,
  'closing it again is not an error');

-- ---------------------------------------------------------------------------
-- Recording retention
-- ---------------------------------------------------------------------------

INSERT INTO public.live_class_recordings (live_class_id, status) VALUES ((SELECT id FROM cm_s), 'pending');
SELECT ok((SELECT delete_after IS NULL FROM public.live_class_recordings WHERE live_class_id = (SELECT id FROM cm_s)), 'a recording that is not ready has no delete date');
UPDATE public.live_class_recordings SET status = 'ready' WHERE live_class_id = (SELECT id FROM cm_s);
SELECT ok((SELECT delete_after BETWEEN now() + interval '89 days' AND now() + interval '91 days' FROM public.live_class_recordings WHERE live_class_id = (SELECT id FROM cm_s)),
  'a ready recording is kept 90 days by default');
UPDATE public.schools SET keep_recordings_days = 30 WHERE id = '00000000-0000-4000-8000-0000000f8a01';
INSERT INTO public.live_class_recordings (live_class_id, status) VALUES ((SELECT id FROM cm_a), 'ready');
SELECT ok((SELECT delete_after BETWEEN now() + interval '29 days' AND now() + interval '31 days' FROM public.live_class_recordings WHERE live_class_id = (SELECT id FROM cm_a)),
  'and for the account''s Keep recordings for when it is set');

-- ---------------------------------------------------------------------------
-- N8: two moves into the same slot
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE cm_m AS SELECT pg_temp.lesson('Move one', 20, 10) AS a, pg_temp.lesson('Move two', 20, 14) AS b;
SET CONSTRAINTS ALL IMMEDIATE;
SELECT lives_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT a FROM cm_m), pg_temp.fut(21, 9), 60, 'this') $$,
  'the first move into a free slot works');
SELECT throws_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT b FROM cm_m), pg_temp.fut(21, 9), 60, 'this') $$,
  'P0001', 'SLOT_TAKEN', 'the second move into the same slot fails');
SELECT is((SELECT (scheduled_at AT TIME ZONE 'Africa/Lagos')::time::text FROM public.live_classes WHERE id = (SELECT b FROM cm_m)), '14:00:00', 'and the second lesson stays where it was');
SELECT lives_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b03', (SELECT b FROM cm_m), pg_temp.fut(21, 9, 30), 60, 'this') $$,
  'an overlap that is not the same start is still only a warning');
SET CONSTRAINTS ALL DEFERRED;

-- A weekly series moved by one day: each lesson lands next to the old time of another, judged where they end up.
CREATE TEMP TABLE cm_w AS
  SELECT public.schedule_lessons('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b04', (SELECT id FROM cm_course),
    '00000000-0000-4000-8000-0000000f8b04', 'Daily', NULL, 'Africa/Lagos', pg_temp.fut(30, 16), 60,
    ARRAY['00000000-0000-4000-8000-0000000f8b10']::uuid[], ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[], 1, 4, NULL) AS res;
SELECT lives_ok($$ SELECT public.reschedule_lessons('00000000-0000-4000-8000-0000000f8a01', '00000000-0000-4000-8000-0000000f8b04',
  ((SELECT res FROM cm_w) -> 'lesson_ids' ->> 0)::uuid, pg_temp.fut(31, 16), 60, 'following') $$, 'a whole series can move by a day');
SELECT lives_ok($$ SET CONSTRAINTS ALL IMMEDIATE $$, 'and no lesson of it ends up in another one''s slot');

SELECT * FROM finish();
ROLLBACK;
