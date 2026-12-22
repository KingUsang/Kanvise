-- Lesson summaries (20261216090000_lesson_summaries.sql): save, Complete, course plan proposals, Undo with set back,
-- Mark as missed, the audience (a student who did not join), and the Missed tab of the Lessons list.
-- Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(43);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000fa001', 'Summary A', 'ls-a', 'centre');

--   Ada admin. Tess, Tim tutors. Sam, Sue students on the course taught by Tess and Tim.
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000fa101', '00000000-0000-4000-8000-0000000fa201', '00000000-0000-4000-8000-0000000fa001', 'admin',   'LS-ADA',  'Ada',  'Admin',   'ls-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000fa103', '00000000-0000-4000-8000-0000000fa203', '00000000-0000-4000-8000-0000000fa001', 'tutor',   'LS-TESS', 'Tess', 'Tutor',   'ls-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000fa104', '00000000-0000-4000-8000-0000000fa204', '00000000-0000-4000-8000-0000000fa001', 'tutor',   'LS-TIM',  'Tim',  'Tutor',   'ls-tim@example.invalid'),
  ('00000000-0000-4000-8000-0000000fa110', '00000000-0000-4000-8000-0000000fa210', '00000000-0000-4000-8000-0000000fa001', 'student', 'LS-SAM',  'Sam',  'Student', 'ls-sam@example.invalid'),
  ('00000000-0000-4000-8000-0000000fa111', NULL,                                   '00000000-0000-4000-8000-0000000fa001', 'student', 'LS-SUE',  'Sue',  'Student', NULL);
INSERT INTO public.student_centre_memberships (student_id, school_id, source) VALUES
  ('00000000-0000-4000-8000-0000000fa110', '00000000-0000-4000-8000-0000000fa001', 'manual');

CREATE TEMP TABLE ls_course AS
  SELECT (public.create_product_course('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa101',
    'Algebra', 'ls-algebra', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000fa103', '00000000-0000-4000-8000-0000000fa104']::uuid[],
    ARRAY['00000000-0000-4000-8000-0000000fa110', '00000000-0000-4000-8000-0000000fa111']::uuid[]) ->> 'course_id')::uuid AS id;

SELECT public.create_course_plan('00000000-0000-4000-8000-0000000fa001', (SELECT id FROM ls_course), '00000000-0000-4000-8000-0000000fa101', 'active',
  '[{"title": "Equations", "topics": [{"title": "Factorising", "objectives": ["Take out a common factor"]}, {"title": "Substitution"}, {"title": "Graphs"}]}]'::jsonb, NULL);

CREATE FUNCTION pg_temp.topic(p_title text) RETURNS uuid LANGUAGE sql AS
  $$ SELECT id FROM public.plan_topics WHERE course_id = (SELECT id FROM ls_course) AND title = p_title $$;

CREATE FUNCTION pg_temp.fut(d integer, h integer) RETURNS timestamp LANGUAGE sql AS
  $$ SELECT (date_trunc('day', now() AT TIME ZONE 'UTC') + d * interval '1 day' + h * interval '1 hour')::timestamp $$;

CREATE FUNCTION pg_temp.lesson(p_title text, p_day integer, p_hour integer) RETURNS uuid LANGUAGE sql AS
  $$ SELECT ((public.schedule_lessons('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_course),
       '00000000-0000-4000-8000-0000000fa103', p_title, NULL, 'Africa/Lagos', pg_temp.fut(p_day, p_hour), 60,
       ARRAY['00000000-0000-4000-8000-0000000fa110', '00000000-0000-4000-8000-0000000fa111']::uuid[], NULL, NULL, NULL, NULL)) -> 'lesson_ids' ->> 0)::uuid $$;

-- An ended lesson that Sam attended and Sue did not.
CREATE TEMP TABLE ls_l AS SELECT pg_temp.lesson('Lesson one', 5, 10) AS id;
UPDATE public.live_classes SET status = 'completed', lesson_started_at = now() - interval '2 hours', ended_at = now() - interval '1 hour' WHERE id = (SELECT id FROM ls_l);
-- The tutor was in the room too; a tutor's stay never counts as a student joining.
INSERT INTO public.lesson_presence (school_id, lesson_id, person_id, role, joined_at)
VALUES ('00000000-0000-4000-8000-0000000fa001', (SELECT id FROM ls_l), '00000000-0000-4000-8000-0000000fa110', 'student', now() - interval '2 hours'),
       ('00000000-0000-4000-8000-0000000fa001', (SELECT id FROM ls_l), '00000000-0000-4000-8000-0000000fa103', 'tutor', now() - interval '2 hours');

-- Locked down like every table.
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.lesson_summaries', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.lesson_summary_marks', 'SELECT')
  AND NOT has_function_privilege('authenticated', 'public.complete_lesson_summary(uuid, uuid, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.complete_lesson_summary(uuid, uuid, uuid)', 'EXECUTE'),
  'only the API role can touch summaries');

-- The audience: Sue did not join, so she is left out unless the tutor includes her.
SELECT results_eq($$ SELECT student_id, joined, included FROM public.lesson_summary_audience('00000000-0000-4000-8000-0000000fa001', (SELECT id FROM ls_l)) ORDER BY student_id $$,
  $$ VALUES ('00000000-0000-4000-8000-0000000fa110'::uuid, true, true), ('00000000-0000-4000-8000-0000000fa111'::uuid, false, false) $$,
  'a student who did not join is not included');

UPDATE public.account_memberships
SET status = 'revoked', revoked_at = now()
WHERE person_id = '00000000-0000-4000-8000-0000000fa111' AND school_id = '00000000-0000-4000-8000-0000000fa001';
SELECT results_eq($$ SELECT student_id FROM public.lesson_summary_audience('00000000-0000-4000-8000-0000000fa001', (SELECT id FROM ls_l)) ORDER BY student_id $$,
  $$ VALUES ('00000000-0000-4000-8000-0000000fa110'::uuid) $$,
  'a revoked student is not a lesson-summary participant');
UPDATE public.account_memberships
SET status = 'active', revoked_at = NULL
WHERE person_id = '00000000-0000-4000-8000-0000000fa111' AND school_id = '00000000-0000-4000-8000-0000000fa001';

-- Save and validation.
SELECT throws_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa104', (SELECT id FROM ls_l), '{}'::jsonb) $$,
  'P0001', 'NOT_ALLOWED', 'another tutor cannot write it');
SELECT throws_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l),
  jsonb_build_object('topic_ids', jsonb_build_array(gen_random_uuid()))) $$, 'P0001', 'TOPIC_NOT_FOUND', 'a topic outside the plan is refused');
SELECT throws_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l),
  jsonb_build_object('marks', jsonb_build_array(jsonb_build_object('topic_id', pg_temp.topic('Factorising'), 'student_id', gen_random_uuid(), 'mark', 'got_it')))) $$,
  'P0001', 'STUDENT_NOT_ON_LESSON', 'a student who is not on the lesson is refused');
SELECT lives_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l),
  jsonb_build_object('went_well', 'Set up both equations.', 'work_on', '', 'topic_ids', jsonb_build_array(pg_temp.topic('Factorising'), pg_temp.topic('Substitution')),
    'marks', jsonb_build_array(jsonb_build_object('topic_id', pg_temp.topic('Factorising'), 'student_id', '00000000-0000-4000-8000-0000000fa110', 'mark', 'needs_more_work'),
                               jsonb_build_object('topic_id', pg_temp.topic('Substitution'), 'student_id', '00000000-0000-4000-8000-0000000fa110', 'mark', 'got_it')))) $$,
  'the tutor saves a draft');
SELECT results_eq($$ SELECT status, (SELECT count(*)::int FROM public.lesson_summary_topics WHERE lesson_id = (SELECT id FROM ls_l)),
    (SELECT count(*)::int FROM public.lesson_summary_marks WHERE lesson_id = (SELECT id FROM ls_l)) FROM public.lesson_summaries WHERE lesson_id = (SELECT id FROM ls_l) $$,
  $$ VALUES ('draft'::text, 2, 2) $$, 'a draft keeps its topics and marks');

-- Complete needs something covered and a comment.
SELECT lives_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l),
  jsonb_build_object('went_well', '', 'work_on', '   ', 'topic_ids', jsonb_build_array(pg_temp.topic('Factorising')))) $$, 'a draft can be empty of comments');
SELECT throws_ok($$ SELECT public.complete_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l)) $$,
  'P0001', 'SUMMARY_INCOMPLETE', 'Complete is refused without a comment');
SELECT lives_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l),
  jsonb_build_object('went_well', 'Set up both equations.', 'work_on', 'Signs when subtracting.', 'topic_ids', jsonb_build_array(pg_temp.topic('Factorising'), pg_temp.topic('Substitution')),
    'marks', jsonb_build_array(jsonb_build_object('topic_id', pg_temp.topic('Factorising'), 'student_id', '00000000-0000-4000-8000-0000000fa110', 'mark', 'needs_more_work'),
                               jsonb_build_object('topic_id', pg_temp.topic('Substitution'), 'student_id', '00000000-0000-4000-8000-0000000fa110', 'mark', 'got_it')))) $$,
  'the tutor writes both comments');
SELECT is((SELECT count(*)::int FROM public.live_class_recaps WHERE live_class_id = (SELECT id FROM ls_l) AND published_at IS NOT NULL), 0, 'a draft does not make the lesson Complete');

-- Complete.
SELECT is((SELECT public.complete_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l)) ->> 'proposals_added')::int,
  2, 'Complete proposes one change per ticked topic for the student who came');
SELECT results_eq($$ SELECT student_id, topic_id, proposed_status FROM public.topic_status_proposals WHERE source = 'lesson_summary' AND source_id = (SELECT id FROM ls_l) AND state = 'pending' ORDER BY proposed_status $$,
  $$ VALUES ('00000000-0000-4000-8000-0000000fa110'::uuid, pg_temp.topic('Substitution'), 'knows_it'::text), ('00000000-0000-4000-8000-0000000fa110'::uuid, pg_temp.topic('Factorising'), 'needs_work'::text) $$,
  'Got it proposes Knows it, Needs more work proposes Needs work, and Sue (not there) has none');
SELECT is((SELECT count(*)::int FROM public.topic_statuses WHERE course_id = (SELECT id FROM ls_course) AND student_id = '00000000-0000-4000-8000-0000000fa110'), 0, 'nothing changes a topic status until it is accepted');
SELECT results_eq($$ SELECT status, completed_by IS NOT NULL FROM public.lesson_summaries WHERE lesson_id = (SELECT id FROM ls_l) $$, $$ VALUES ('complete'::text, true) $$, 'the summary is complete');
SELECT is((SELECT count(*)::int FROM public.live_class_recaps WHERE live_class_id = (SELECT id FROM ls_l) AND published_at IS NOT NULL AND NOT closed_without_summary), 1, 'the lesson is Complete for every existing read');
SELECT is((SELECT public.complete_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l)) ->> 'already')::boolean, true, 'completing twice changes nothing');
SELECT is((SELECT count(*)::int FROM public.lesson_activity WHERE lesson_id = (SELECT id FROM ls_l) AND event = 'summary_completed'), 1, 'Activity notes it once');

-- An edit after Complete stamps the time and proposes fresh rows without doubling any.
SELECT lives_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l),
  jsonb_build_object('went_well', 'Set up both equations.', 'work_on', 'Signs when subtracting.', 'topic_ids', jsonb_build_array(pg_temp.topic('Factorising'), pg_temp.topic('Substitution'), pg_temp.topic('Graphs')),
    'marks', jsonb_build_array(jsonb_build_object('topic_id', pg_temp.topic('Factorising'), 'student_id', '00000000-0000-4000-8000-0000000fa110', 'mark', 'needs_more_work'),
                               jsonb_build_object('topic_id', pg_temp.topic('Substitution'), 'student_id', '00000000-0000-4000-8000-0000000fa110', 'mark', 'got_it')))) $$,
  'the tutor edits a complete summary');
SELECT is((SELECT edited_at IS NOT NULL FROM public.lesson_summaries WHERE lesson_id = (SELECT id FROM ls_l)), true, 'an edit shows Edited');
SELECT is((SELECT count(*)::int FROM public.topic_status_proposals WHERE source = 'lesson_summary' AND source_id = (SELECT id FROM ls_l) AND state = 'pending'), 3, 'the edit adds the new topic and leaves no duplicates');
SELECT throws_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l),
  jsonb_build_object('went_well', '', 'work_on', '', 'topic_ids', '[]'::jsonb)) $$, 'P0001', 'SUMMARY_INCOMPLETE', 'an edit cannot empty a complete summary');

-- Include Sue anyway.
SELECT lives_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l),
  jsonb_build_object('went_well', 'Set up both equations.', 'work_on', 'Signs when subtracting.', 'topic_ids', jsonb_build_array(pg_temp.topic('Factorising')),
    'students', jsonb_build_array(jsonb_build_object('student_id', '00000000-0000-4000-8000-0000000fa111', 'include_anyway', true)))) $$, 'Include anyway is saved');
SELECT is((SELECT included FROM public.lesson_summary_audience('00000000-0000-4000-8000-0000000fa001', (SELECT id FROM ls_l)) WHERE student_id = '00000000-0000-4000-8000-0000000fa111'), true, 'then Sue is included');
SELECT is((SELECT count(DISTINCT student_id)::int FROM public.topic_status_proposals WHERE source = 'lesson_summary' AND source_id = (SELECT id FROM ls_l) AND state = 'pending'), 2, 'and she gets a proposal too');

-- Accept one proposal, then Undo.
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000fa001', (SELECT id FROM ls_course), '00000000-0000-4000-8000-0000000fa103',
  jsonb_build_array(jsonb_build_object('topic_id', pg_temp.topic('Factorising'), 'student_id', '00000000-0000-4000-8000-0000000fa110', 'status', 'taught',
    'source', 'lesson_summary', 'source_id', (SELECT id FROM ls_l),
    'proposal_ids', (SELECT jsonb_agg(id) FROM public.topic_status_proposals WHERE source_id = (SELECT id FROM ls_l) AND student_id = '00000000-0000-4000-8000-0000000fa110' AND state = 'pending'))));
SELECT is((SELECT status FROM public.topic_statuses WHERE topic_id = pg_temp.topic('Factorising') AND student_id = '00000000-0000-4000-8000-0000000fa110'), 'taught', 'an accepted row sets the status');
SELECT throws_ok($$ SELECT public.reopen_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa104', (SELECT id FROM ls_l)) $$, 'P0001', 'NOT_ALLOWED', 'another tutor cannot undo');
SELECT results_eq($$ SELECT (r ->> 'set_back')::int, (r ->> 'withdrawn')::int FROM (SELECT public.reopen_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l)) AS r) x $$,
  $$ VALUES (1, 2) $$, 'Undo sets back the accepted row and withdraws the waiting one');
SELECT is((SELECT count(*)::int FROM public.topic_statuses WHERE topic_id = pg_temp.topic('Factorising') AND student_id = '00000000-0000-4000-8000-0000000fa110'), 0, 'the status is back to none, so the row is gone');
SELECT is((SELECT why FROM public.topic_status_events WHERE topic_id = pg_temp.topic('Factorising') AND new_status = 'none' ORDER BY changed_at DESC LIMIT 1), 'Set back (lesson reopened)', 'and the history says why');
SELECT is((SELECT count(*)::int FROM public.topic_status_proposals WHERE source_id = (SELECT id FROM ls_l) AND state IN ('pending', 'accepted')), 0, 'no proposal from the reopened summary is left');
SELECT is((SELECT count(*)::int FROM public.live_class_recaps WHERE live_class_id = (SELECT id FROM ls_l) AND published_at IS NOT NULL), 0, 'the lesson is Awaiting summary again');
UPDATE public.lesson_summaries
SET completed_at = now() - interval '1 hour', status = 'complete', completed_by = '00000000-0000-4000-8000-0000000fa103'
WHERE lesson_id = (SELECT id FROM ls_l);
SELECT throws_ok($$ SELECT public.reopen_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l)) $$, 'P0001', 'UNDO_EXPIRED', 'Undo runs out after 5 minutes');

-- Mark as missed: only when nobody came.
CREATE TEMP TABLE ls_m AS SELECT pg_temp.lesson('Lesson two', 6, 10) AS id;
UPDATE public.live_classes SET status = 'completed', lesson_started_at = now() - interval '2 hours', ended_at = now() - interval '1 hour' WHERE id = (SELECT id FROM ls_m);
-- Only the tutor was in the room: no student came.
INSERT INTO public.lesson_presence (school_id, lesson_id, person_id, role, joined_at, left_at)
VALUES ('00000000-0000-4000-8000-0000000fa001', (SELECT id FROM ls_m), '00000000-0000-4000-8000-0000000fa103', 'tutor', now() - interval '2 hours', now() - interval '1 hour');
SELECT lives_ok($$ SELECT public.mark_lesson_missed('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_m), true) $$, 'a lesson no student came to is marked missed, even with the tutor there');
SELECT throws_ok($$ SELECT public.mark_lesson_missed('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_l), false) $$, 'P0001', 'SUMMARY_NOT_AVAILABLE', 'a lesson with a summary cannot be marked missed');
SELECT throws_ok($$ SELECT public.save_lesson_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_m), '{}'::jsonb) $$, 'P0001', 'SUMMARY_NOT_AVAILABLE', 'Missed is final');
SELECT is((SELECT (public.lesson_hub_list('00000000-0000-4000-8000-0000000fa001', NULL, NULL, NULL, NULL, NULL, 'missed', NULL, NULL, 1, 50) -> 'counts' ->> 'missed')::int), 1, 'the Missed tab counts it');
SELECT is((SELECT public.lesson_hub_list('00000000-0000-4000-8000-0000000fa001', NULL, NULL, NULL, NULL, NULL, 'awaiting_summary', NULL, NULL, 1, 50) -> 'counts' ->> 'awaiting_summary')::int, 1, 'and only the reopened lesson is still Awaiting summary');

-- No summary needed can be undone for 5 minutes (08 SM-07).
CREATE TEMP TABLE ls_c AS SELECT pg_temp.lesson('Lesson three', 7, 10) AS id;
UPDATE public.live_classes SET status = 'completed', lesson_started_at = now() - interval '2 hours', ended_at = now() - interval '1 hour' WHERE id = (SELECT id FROM ls_c);
SELECT public.close_lesson_without_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_c), 'trial', NULL);
SELECT throws_ok($$ SELECT public.undo_close_lesson_without_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa104', (SELECT id FROM ls_c)) $$, 'P0001', 'NOT_ALLOWED', 'another tutor cannot undo the close');
SELECT lives_ok($$ SELECT public.undo_close_lesson_without_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_c)) $$, 'the tutor undoes the close');
SELECT is((SELECT count(*)::int FROM public.live_class_recaps WHERE live_class_id = (SELECT id FROM ls_c) AND published_at IS NOT NULL), 0, 'and the lesson is Awaiting summary again');
SELECT throws_ok($$ SELECT public.undo_close_lesson_without_summary('00000000-0000-4000-8000-0000000fa001', '00000000-0000-4000-8000-0000000fa103', (SELECT id FROM ls_c)) $$, 'P0001', 'NOT_COMPLETE', 'a lesson that is not closed has nothing to undo');

SELECT * FROM finish();
ROLLBACK;
