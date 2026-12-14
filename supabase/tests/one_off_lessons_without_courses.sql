-- One-off lessons without hidden courses (20270105090000_one_off_lessons_without_courses.sql): a one-off is a lesson
-- with no course that lists its own students, and every lesson function treats it as a lesson, not an old live
-- class. Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(24);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000ee001', 'One-off A', 'oo-a', 'centre');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000ee101', '00000000-0000-4000-8000-0000000ee201', '00000000-0000-4000-8000-0000000ee001', 'admin',   'OO-ADA',  'Ada',  'Admin', 'oo-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000ee102', '00000000-0000-4000-8000-0000000ee202', '00000000-0000-4000-8000-0000000ee001', 'tutor',   'OO-TESS', 'Tess', 'Tutor', 'oo-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000ee103', '00000000-0000-4000-8000-0000000ee203', '00000000-0000-4000-8000-0000000ee001', 'tutor',   'OO-TOM',  'Tom',  'Tutor', 'oo-tom@example.invalid'),
  ('00000000-0000-4000-8000-0000000ee110', NULL, '00000000-0000-4000-8000-0000000ee001', 'student', 'OO-SUE', 'Sue', 'Obi', NULL),
  ('00000000-0000-4000-8000-0000000ee111', NULL, '00000000-0000-4000-8000-0000000ee001', 'student', 'OO-SAM', 'Sam', 'Eze', NULL);

CREATE TEMP TABLE oo AS SELECT public.schedule_one_off_lesson(
  '00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee101', '00000000-0000-4000-8000-0000000ee102',
  'Taster', 'UTC', (now() AT TIME ZONE 'UTC') + interval '2 days', 60, ARRAY['00000000-0000-4000-8000-0000000ee110']::uuid[], false) AS res;
CREATE TEMP TABLE one AS SELECT ((SELECT res FROM oo) -> 'lesson_ids' ->> 0)::uuid AS lesson;

SELECT results_eq($$ SELECT course_id IS NULL, students_managed, tutor_id FROM public.live_classes WHERE id = (SELECT lesson FROM one) $$,
  $$ VALUES (true, true, '00000000-0000-4000-8000-0000000ee102'::uuid) $$, 'a one-off lesson has no course and lists its students');
SELECT ok(NOT ((SELECT res FROM oo) ? 'course_id'), 'scheduling it returns no course');
SELECT is((SELECT count(*)::integer FROM public.courses WHERE school_id = '00000000-0000-4000-8000-0000000ee001'), 0, 'no hidden course is made');
SELECT is((SELECT count(*)::integer FROM public.tutor_course_assignments WHERE school_id = '00000000-0000-4000-8000-0000000ee001'), 0, 'nor a tutor assignment');
SELECT is((SELECT count(*)::integer FROM public.durable_jobs WHERE job_type = 'notify_account_lifecycle'
  AND payload->>'lessonId' = (SELECT lesson FROM one)::text AND payload->>'tutorId' = '00000000-0000-4000-8000-0000000ee102'), 1,
  'the tutor an admin gave it to is told about the lesson');
SELECT is((SELECT count(*)::integer FROM public.enrolments WHERE school_id = '00000000-0000-4000-8000-0000000ee001'), 0, 'nor an enrolment');
SELECT is((SELECT student_id FROM public.lesson_students WHERE lesson_id = (SELECT lesson FROM one) AND removed_at IS NULL),
  '00000000-0000-4000-8000-0000000ee110'::uuid, 'the student has a seat');

SELECT lives_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee101', (SELECT lesson FROM one),
  ARRAY['00000000-0000-4000-8000-0000000ee110', '00000000-0000-4000-8000-0000000ee111']::uuid[]) $$, 'an admin can add another student of the account');
SELECT lives_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee102', (SELECT lesson FROM one),
  ARRAY['00000000-0000-4000-8000-0000000ee110']::uuid[]) $$, 'its tutor can take a student off');
SELECT lives_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee102', (SELECT lesson FROM one),
  ARRAY['00000000-0000-4000-8000-0000000ee110', '00000000-0000-4000-8000-0000000ee111']::uuid[]) $$, 'and put them back');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000ee112', NULL, '00000000-0000-4000-8000-0000000ee001', 'student', 'OO-NEW', 'New', 'One', NULL);
SELECT throws_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee102', (SELECT lesson FROM one),
  ARRAY['00000000-0000-4000-8000-0000000ee112']::uuid[]) $$, 'P0001', 'STUDENT_NOT_ON_COURSE', 'but cannot add someone new');

SELECT lives_ok($$ SELECT public.set_lesson_tutor('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee101',
  ARRAY[(SELECT lesson FROM one)], '00000000-0000-4000-8000-0000000ee103') $$, 'an admin can give it to another tutor of the account');
SELECT is((SELECT tutor_id FROM public.live_classes WHERE id = (SELECT lesson FROM one)), '00000000-0000-4000-8000-0000000ee103'::uuid, 'who then teaches it');
SELECT is((SELECT count(*)::integer FROM public.durable_jobs WHERE job_type = 'notify_account_lifecycle'
  AND payload->>'lessonId' = (SELECT lesson FROM one)::text AND payload->>'tutorId' = '00000000-0000-4000-8000-0000000ee103'), 1,
  'and the new tutor is told too');

SELECT lives_ok($$ SELECT public.cancel_lessons('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee101', (SELECT lesson FROM one), 'this', NULL) $$,
  'it can be cancelled');
SELECT lives_ok($$ SELECT public.restore_lessons('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee101', ARRAY[(SELECT lesson FROM one)]) $$,
  'and brought back');

-- An old live class with no course and no student list stays as it was.
INSERT INTO public.live_classes (id, school_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode)
VALUES ('00000000-0000-4000-8000-0000000ee501', '00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee102', 'Old', now() + interval '3 days', 60,
        'scheduled', '00000000-0000-4000-8000-0000000ee101', 'anyone_with_link');
SELECT throws_ok($$ SELECT public.set_lesson_students('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee101', '00000000-0000-4000-8000-0000000ee501',
  ARRAY['00000000-0000-4000-8000-0000000ee110']::uuid[]) $$, 'P0001', 'LESSON_NOT_EDITABLE', 'an old live class is not a one-off');

SELECT throws_ok($$ INSERT INTO public.courses (school_id, kind, name, slug, is_published, price, created_by) VALUES
  ('00000000-0000-4000-8000-0000000ee001', 'lesson_only', 'Hidden', 'hidden-oo', false, 0, '00000000-0000-4000-8000-0000000ee101') $$, '23514', NULL, 'a hidden one-off course can no longer be made');

SELECT lives_ok($$ INSERT INTO public.quizzes (school_id, lesson_id, title) VALUES ('00000000-0000-4000-8000-0000000ee001', (SELECT lesson FROM one), 'Check') $$,
  'a quiz can belong to a one-off lesson alone');

-- Homework and a quiz for a one-off lesson go to the people in it.
INSERT INTO public.assignments (id, school_id, lesson_id, tutor_id, title, description, deadline_at, is_published)
VALUES ('00000000-0000-4000-8000-0000000ee601', '00000000-0000-4000-8000-0000000ee001', (SELECT lesson FROM one), '00000000-0000-4000-8000-0000000ee103',
        'Read', '', now() + interval '5 days', true);
SELECT is(public.hand_in_homework('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee110', '00000000-0000-4000-8000-0000000ee601', 'Done', '[]') ->> 'status',
  'ok', 'a student in the lesson can hand in its homework');
SELECT throws_ok($$ SELECT public.hand_in_homework('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee112', '00000000-0000-4000-8000-0000000ee601', 'Me too', '[]') $$,
  'P0001', 'NOT_ON_HOMEWORK', 'someone not in the lesson cannot');

CREATE TEMP TABLE qz AS SELECT public.save_quiz_draft('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee103', NULL, NULL,
  '{"title": "Check", "questions": [{"body": "2 + 2?", "options": [{"body": "4", "is_correct": true}, {"body": "5"}]}]}'::jsonb,
  (SELECT lesson FROM one)) AS id;
SELECT results_eq($$ SELECT course_id IS NULL, lesson_id FROM public.quizzes WHERE id = (SELECT id FROM qz) $$,
  $$ SELECT true, (SELECT lesson FROM one) $$, 'a quiz can be made for a one-off lesson');
SELECT is(public.send_quiz('00000000-0000-4000-8000-0000000ee001', (SELECT id FROM qz), ARRAY['00000000-0000-4000-8000-0000000ee110']::uuid[], NULL, true, true),
  1, 'and sent to a student in it, with no plan topic');
SELECT throws_ok($$ SELECT public.save_quiz_draft('00000000-0000-4000-8000-0000000ee001', '00000000-0000-4000-8000-0000000ee103', NULL, NULL,
  '{"title": "Old"}'::jsonb, '00000000-0000-4000-8000-0000000ee501') $$, 'P0001', 'QUIZ_NOT_FOUND', 'but not for an old live class');

SELECT * FROM finish();
ROLLBACK;
