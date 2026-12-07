-- Product course commands (20261206090150_product_course_commands.sql).
-- Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(35);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f2a01', 'Course commands A', 'pcc-a', 'centre'),
  ('00000000-0000-4000-8000-0000000f2a02', 'Course commands B', 'pcc-b', 'centre');

--   Ada   admin of A who does not teach     Olu   admin of A who teaches
--   Tess  tutor of A     Tim   tutor of A     Rae  tutor of A who was removed
--   Bob   tutor of B     Sam / Sue  students of A
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000f2b01', '00000000-0000-4000-8000-0000000f2c01', '00000000-0000-4000-8000-0000000f2a01', 'admin',   'PCC-ADA',  'Ada',  'Admin',  'pcc-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000f2b02', '00000000-0000-4000-8000-0000000f2c02', '00000000-0000-4000-8000-0000000f2a01', 'admin',   'PCC-OLU',  'Olu',  'Owner',  'pcc-olu@example.invalid'),
  ('00000000-0000-4000-8000-0000000f2b03', '00000000-0000-4000-8000-0000000f2c03', '00000000-0000-4000-8000-0000000f2a01', 'tutor',   'PCC-TESS', 'Tess', 'Tutor',  'pcc-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000f2b04', '00000000-0000-4000-8000-0000000f2c04', '00000000-0000-4000-8000-0000000f2a01', 'tutor',   'PCC-TIM',  'Tim',  'Tutor',  'pcc-tim@example.invalid'),
  ('00000000-0000-4000-8000-0000000f2b05', '00000000-0000-4000-8000-0000000f2c05', '00000000-0000-4000-8000-0000000f2a01', 'tutor',   'PCC-RAE',  'Rae',  'Removed','pcc-rae@example.invalid'),
  ('00000000-0000-4000-8000-0000000f2b06', '00000000-0000-4000-8000-0000000f2c06', '00000000-0000-4000-8000-0000000f2a02', 'tutor',   'PCC-BOB',  'Bob',  'Other',  'pcc-bob@example.invalid'),
  ('00000000-0000-4000-8000-0000000f2b10', '00000000-0000-4000-8000-0000000f2c10', '00000000-0000-4000-8000-0000000f2a01', 'student', 'PCC-SAM',  'Sam',  'Student','pcc-sam@example.invalid'),
  ('00000000-0000-4000-8000-0000000f2b11', NULL,                                   '00000000-0000-4000-8000-0000000f2a01', 'student', 'PCC-SUE',  'Sue',  'Noemail', NULL);
INSERT INTO public.student_centre_memberships (student_id, school_id, source)
VALUES ('00000000-0000-4000-8000-0000000f2b10', '00000000-0000-4000-8000-0000000f2a01', 'manual');
UPDATE public.account_memberships SET can_teach = true
WHERE person_id = '00000000-0000-4000-8000-0000000f2b02' AND school_id = '00000000-0000-4000-8000-0000000f2a01' AND role = 'admin';
UPDATE public.account_memberships SET status = 'revoked', revoked_at = now()
WHERE person_id = '00000000-0000-4000-8000-0000000f2b05' AND school_id = '00000000-0000-4000-8000-0000000f2a01';

SELECT ok(
  NOT has_function_privilege('authenticated', 'public.create_product_course(uuid, uuid, text, text, text, text, text, text, boolean, uuid[], uuid[], boolean, integer)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.delete_product_course(uuid, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.add_course_tutors(uuid, uuid, uuid, uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.remove_course_tutor(uuid, uuid, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.remove_course_tutor(uuid, uuid, uuid)', 'EXECUTE'),
  'only service_role can run the course commands'
);

-- Who can teach.
SELECT is(public.course_tutor_is_eligible('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b03'), true, 'a tutor can teach');
SELECT is(public.course_tutor_is_eligible('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b02'), true, 'an admin who teaches can teach');
SELECT is(public.course_tutor_is_eligible('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b01'), false, 'an admin who does not teach cannot');
SELECT is(public.course_tutor_is_eligible('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b05'), false, 'a removed tutor cannot');
SELECT is(public.course_tutor_is_eligible('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b06'), false, 'a tutor of another account cannot');
SELECT is(public.course_tutor_is_eligible('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b10'), false, 'a student cannot');

-- Create.
CREATE TEMP TABLE pcc_created AS
  SELECT public.create_product_course(
    '00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b01',
    '  Algebra 1  ', 'algebra-1-abc123', 'Mathematics', 'High School', 'indigo', 'Weekly algebra', false,
    ARRAY['00000000-0000-4000-8000-0000000f2b03', '00000000-0000-4000-8000-0000000f2b02']::uuid[],
    ARRAY['00000000-0000-4000-8000-0000000f2b10', '00000000-0000-4000-8000-0000000f2b11']::uuid[]
  ) AS res;
SELECT is((SELECT (res ->> 'enrolled')::int FROM pcc_created), 2, 'both students are on the new course');
SELECT results_eq($$
  SELECT kind, name, subject, level, colour, description, is_trial, is_published, status, is_sample, created_by::text
  FROM public.courses WHERE id = (SELECT (res ->> 'course_id')::uuid FROM pcc_created)
$$, $$ VALUES ('course'::text, 'Algebra 1'::text, 'Mathematics'::text, 'High School'::text, 'indigo'::text, 'Weekly algebra'::text,
               false, false, 'active'::text, false, '00000000-0000-4000-8000-0000000f2b01'::text) $$,
  'the course is stored with its fields, unpublished and active');
SELECT is((SELECT count(*)::int FROM public.tutor_course_assignments WHERE course_id = (SELECT (res ->> 'course_id')::uuid FROM pcc_created)), 2, 'both tutors are assigned');
SELECT is((SELECT count(*)::int FROM public.enrolments WHERE course_id = (SELECT (res ->> 'course_id')::uuid FROM pcc_created)), 2, 'two enrolments exist');

-- A failed create leaves nothing behind.
SELECT throws_ok($$
  SELECT public.create_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b01',
    'Geometry', 'geometry-1', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f2b03']::uuid[],
    ARRAY['00000000-0000-4000-8000-0000000f2b10', '00000000-0000-4000-8000-0000000f2b06']::uuid[])
$$, 'P0001', 'STUDENT_NOT_FOUND', 'a person who is not a student of the account stops the create');
SELECT is((SELECT count(*)::int FROM public.courses WHERE slug = 'geometry-1'), 0, 'no course was saved when a student was not found');
SELECT is((SELECT count(*)::int FROM public.tutor_course_assignments assignment JOIN public.courses course ON course.id = assignment.course_id WHERE course.slug = 'geometry-1'), 0, 'and no tutor row');
SELECT throws_ok($$
  SELECT public.create_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b01',
    'Geometry', 'geometry-2', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f2b01']::uuid[], ARRAY['00000000-0000-4000-8000-0000000f2b10']::uuid[])
$$, 'P0001', 'TUTOR_NOT_ELIGIBLE', 'an admin who does not teach cannot be the tutor');
SELECT throws_ok($$
  SELECT public.create_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b01',
    'Geometry', 'geometry-3', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f2b06']::uuid[], ARRAY['00000000-0000-4000-8000-0000000f2b10']::uuid[])
$$, 'P0001', 'TUTOR_NOT_ELIGIBLE', 'a tutor of another account cannot be the tutor');
SELECT throws_ok($$
  SELECT public.create_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b01',
    'Geometry', 'geometry-4', 'Mathematics', NULL, NULL, NULL, false, ARRAY[]::uuid[], ARRAY['00000000-0000-4000-8000-0000000f2b10']::uuid[])
$$, 'P0001', 'TUTOR_REQUIRED', 'a course needs a tutor');
SELECT throws_ok($$
  SELECT public.create_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b01',
    'Geometry', 'geometry-5', 'Mathematics', NULL, NULL, NULL, false, ARRAY['00000000-0000-4000-8000-0000000f2b03']::uuid[], ARRAY[]::uuid[])
$$, 'P0001', 'STUDENT_REQUIRED', 'a course needs a student');
SELECT throws_ok($$
  SELECT public.create_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2b01',
    'Algebra again', 'algebra-1-abc123', 'Mathematics', NULL, NULL, NULL, false,
    ARRAY['00000000-0000-4000-8000-0000000f2b03']::uuid[], ARRAY['00000000-0000-4000-8000-0000000f2b10']::uuid[])
$$, '23505', NULL, 'a slug that is taken stops the create');

-- Tutors on a course.
SELECT is(
  public.add_course_tutors('00000000-0000-4000-8000-0000000f2a01', (SELECT (res ->> 'course_id')::uuid FROM pcc_created), '00000000-0000-4000-8000-0000000f2b01',
    ARRAY['00000000-0000-4000-8000-0000000f2b04', '00000000-0000-4000-8000-0000000f2b03']::uuid[]),
  1, 'adding one new tutor and one who already teaches adds one');
SELECT throws_ok($$
  SELECT public.add_course_tutors('00000000-0000-4000-8000-0000000f2a01', (SELECT (res ->> 'course_id')::uuid FROM pcc_created), '00000000-0000-4000-8000-0000000f2b01',
    ARRAY['00000000-0000-4000-8000-0000000f2b06']::uuid[])
$$, 'P0001', 'TUTOR_NOT_ELIGIBLE', 'a tutor of another account cannot be added');

INSERT INTO public.courses (id, school_id, kind, name, slug, created_by, is_sample)
VALUES ('00000000-0000-4000-8000-0000000f2e01', '00000000-0000-4000-8000-0000000f2a01', 'course', 'Algebra 1 Small Group', 'pcc-sample', '00000000-0000-4000-8000-0000000f2b01', true);
SELECT throws_ok($$
  SELECT public.add_course_tutors('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e01', '00000000-0000-4000-8000-0000000f2b01',
    ARRAY['00000000-0000-4000-8000-0000000f2b03']::uuid[])
$$, 'P0001', 'COURSE_NOT_AVAILABLE', 'the sample course takes no tutors');

-- Remove a tutor: Tim goes, then Olu, and the last one stays.
SELECT is(public.remove_course_tutor('00000000-0000-4000-8000-0000000f2a01', (SELECT (res ->> 'course_id')::uuid FROM pcc_created), '00000000-0000-4000-8000-0000000f2b04'), 'removed', 'a tutor can be removed');
SELECT is(public.remove_course_tutor('00000000-0000-4000-8000-0000000f2a01', (SELECT (res ->> 'course_id')::uuid FROM pcc_created), '00000000-0000-4000-8000-0000000f2b04'), 'not_found', 'removing someone who does not teach it says so');
-- Olu has a lesson still to come on the course.
INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status)
VALUES ('00000000-0000-4000-8000-0000000f2f01', '00000000-0000-4000-8000-0000000f2a01', (SELECT (res ->> 'course_id')::uuid FROM pcc_created),
  '00000000-0000-4000-8000-0000000f2b02', 'Next lesson', now() + interval '2 days', 60, '00000000-0000-4000-8000-0000000f2b01', 'scheduled');
SELECT is(public.remove_course_tutor('00000000-0000-4000-8000-0000000f2a01', (SELECT (res ->> 'course_id')::uuid FROM pcc_created), '00000000-0000-4000-8000-0000000f2b02'), 'has_lessons', 'a tutor with a lesson still to come stays');
UPDATE public.live_classes SET status = 'cancelled' WHERE id = '00000000-0000-4000-8000-0000000f2f01';
SELECT is(public.remove_course_tutor('00000000-0000-4000-8000-0000000f2a01', (SELECT (res ->> 'course_id')::uuid FROM pcc_created), '00000000-0000-4000-8000-0000000f2b02'), 'removed', 'a tutor whose lessons are cancelled can be removed');
SELECT is(public.remove_course_tutor('00000000-0000-4000-8000-0000000f2a01', (SELECT (res ->> 'course_id')::uuid FROM pcc_created), '00000000-0000-4000-8000-0000000f2b03'), 'last_tutor', 'the last tutor cannot be removed');
SELECT is((SELECT count(*)::int FROM public.tutor_course_assignments WHERE course_id = (SELECT (res ->> 'course_id')::uuid FROM pcc_created)), 1, 'one tutor is left');

-- Delete.
INSERT INTO public.courses (id, school_id, kind, name, slug, created_by) VALUES
  ('00000000-0000-4000-8000-0000000f2e02', '00000000-0000-4000-8000-0000000f2a01', 'course', 'Never taught', 'pcc-never', '00000000-0000-4000-8000-0000000f2b01'),
  ('00000000-0000-4000-8000-0000000f2e03', '00000000-0000-4000-8000-0000000f2a01', 'course', 'Taught', 'pcc-taught', '00000000-0000-4000-8000-0000000f2b01'),
  ('00000000-0000-4000-8000-0000000f2e04', '00000000-0000-4000-8000-0000000f2a01', 'course', 'Summary only', 'pcc-summary', '00000000-0000-4000-8000-0000000f2b01'),
  ('00000000-0000-4000-8000-0000000f2e05', '00000000-0000-4000-8000-0000000f2a01', 'subject', 'Old subject', 'pcc-old', '00000000-0000-4000-8000-0000000f2b01');
INSERT INTO public.live_classes (id, school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, created_by, status) VALUES
  ('00000000-0000-4000-8000-0000000f2f02', '00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e02', '00000000-0000-4000-8000-0000000f2b03', 'Planned', now() + interval '1 day', 60, '00000000-0000-4000-8000-0000000f2b01', 'scheduled'),
  ('00000000-0000-4000-8000-0000000f2f03', '00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e03', '00000000-0000-4000-8000-0000000f2b03', 'Done', now() - interval '1 day', 60, '00000000-0000-4000-8000-0000000f2b01', 'completed'),
  ('00000000-0000-4000-8000-0000000f2f04', '00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e04', '00000000-0000-4000-8000-0000000f2b03', 'Called off', now() - interval '1 day', 60, '00000000-0000-4000-8000-0000000f2b01', 'cancelled');
INSERT INTO public.live_class_recaps (live_class_id, school_id, course_id)
VALUES ('00000000-0000-4000-8000-0000000f2f04', '00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e04');

SELECT is(public.delete_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e03'), 'taught', 'a course with a completed lesson is not deleted');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE id = '00000000-0000-4000-8000-0000000f2f03'), 1, 'and its lesson is still there');
SELECT is(public.delete_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e04'), 'taught', 'a course with a lesson summary is not deleted');
SELECT is(public.delete_product_course('00000000-0000-4000-8000-0000000f2a02', '00000000-0000-4000-8000-0000000f2e02'), 'not_found', 'another account cannot delete the course');
SELECT is(public.delete_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e05'), 'not_found', 'a legacy subject is not a product course');
SELECT is(public.delete_product_course('00000000-0000-4000-8000-0000000f2a01', '00000000-0000-4000-8000-0000000f2e02'), 'deleted', 'a course with only a planned lesson is deleted');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE id = '00000000-0000-4000-8000-0000000f2f02'), 0, 'and the planned lesson goes with it');

SELECT * FROM finish();
ROLLBACK;
