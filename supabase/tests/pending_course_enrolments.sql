-- Students on a product course, waiting and enrolled
-- (20261206090100_pending_course_enrolments.sql). Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(35);

-- Accounts: A is where the courses are, B is another account.
INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f1a01', 'Course students A', 'pce-a', 'centre'),
  ('00000000-0000-4000-8000-0000000f1a02', 'Course students B', 'pce-b', 'centre');

-- People.
--   Admin  admin of A            Nia   student of A, has an email, has not joined
--   Noel   student of A, no email  Sam   student of A, joined, learner in A
--   Wes    joined in B, invited by A  Zed  joined in B, invited by A
--   Stu    joined in B, not invited by A  Gone  student of A, switched off
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, onboarding_status, is_active) VALUES
  ('00000000-0000-4000-8000-0000000f1b01', '00000000-0000-4000-8000-0000000f1c01', '00000000-0000-4000-8000-0000000f1a01', 'admin',   'PCE-ADMIN', 'Ada',   'Admin',   'pce-admin@example.invalid', 'active', true),
  ('00000000-0000-4000-8000-0000000f1b20', NULL,                                   '00000000-0000-4000-8000-0000000f1a01', 'student', 'PCE-NIA',   'Nia',   'Notyet',  'pce-nia@example.invalid',   'invited', true),
  ('00000000-0000-4000-8000-0000000f1b21', NULL,                                   '00000000-0000-4000-8000-0000000f1a01', 'student', 'PCE-NOEL',  'Noel',  'Noemail', NULL,                        'not_invited', true),
  ('00000000-0000-4000-8000-0000000f1b22', '00000000-0000-4000-8000-0000000f1c22', '00000000-0000-4000-8000-0000000f1a01', 'student', 'PCE-SAM',   'Sam',   'Joined',  'pce-sam@example.invalid',   'active', true),
  ('00000000-0000-4000-8000-0000000f1b23', '00000000-0000-4000-8000-0000000f1c23', '00000000-0000-4000-8000-0000000f1a02', 'student', 'PCE-WES',   'Wes',   'Elsewhere', 'pce-wes@example.invalid', 'active', true),
  ('00000000-0000-4000-8000-0000000f1b24', '00000000-0000-4000-8000-0000000f1c24', '00000000-0000-4000-8000-0000000f1a02', 'student', 'PCE-STU',   'Stu',   'Stranger', 'pce-stu@example.invalid',  'active', true),
  ('00000000-0000-4000-8000-0000000f1b25', NULL,                                   '00000000-0000-4000-8000-0000000f1a01', 'student', 'PCE-GONE',  'Gone',  'Inactive', NULL,                       'not_invited', false),
  ('00000000-0000-4000-8000-0000000f1b26', '00000000-0000-4000-8000-0000000f1c26', '00000000-0000-4000-8000-0000000f1a02', 'student', 'PCE-ZED',   'Zed',   'Elsewhere', 'pce-zed@example.invalid', 'active', true);
INSERT INTO public.student_centre_memberships (student_id, school_id, source)
VALUES ('00000000-0000-4000-8000-0000000f1b22', '00000000-0000-4000-8000-0000000f1a01', 'manual');
INSERT INTO public.programmes (id, school_id, name, slug, created_by) VALUES
  ('00000000-0000-4000-8000-0000000f1d01', '00000000-0000-4000-8000-0000000f1a01', 'Programme A', 'pce-prog-a', '00000000-0000-4000-8000-0000000f1b01');

-- Courses: two real ones, the sample, an archived one, a legacy subject, and one in B.
INSERT INTO public.courses (id, school_id, kind, name, slug, created_by, is_sample, status, archived_at) VALUES
  ('00000000-0000-4000-8000-0000000f1e01', '00000000-0000-4000-8000-0000000f1a01', 'course', 'Algebra 1', 'pce-algebra', '00000000-0000-4000-8000-0000000f1b01', false, 'active', NULL),
  ('00000000-0000-4000-8000-0000000f1e02', '00000000-0000-4000-8000-0000000f1a01', 'course', 'Geometry', 'pce-geometry', '00000000-0000-4000-8000-0000000f1b01', false, 'active', NULL),
  ('00000000-0000-4000-8000-0000000f1e03', '00000000-0000-4000-8000-0000000f1a01', 'course', 'Algebra 1 Small Group', 'pce-sample', '00000000-0000-4000-8000-0000000f1b01', true, 'active', NULL),
  ('00000000-0000-4000-8000-0000000f1e04', '00000000-0000-4000-8000-0000000f1a01', 'course', 'Old course', 'pce-old', '00000000-0000-4000-8000-0000000f1b01', false, 'archived', now()),
  ('00000000-0000-4000-8000-0000000f1e05', '00000000-0000-4000-8000-0000000f1a01', 'subject', 'Legacy subject', 'pce-legacy', '00000000-0000-4000-8000-0000000f1b01', false, 'active', NULL),
  ('00000000-0000-4000-8000-0000000f1e06', '00000000-0000-4000-8000-0000000f1a02', 'course', 'Other account course', 'pce-b-course', '00000000-0000-4000-8000-0000000f1b01', false, 'active', NULL);

SELECT has_column('public', 'pending_student_enrolments', 'course_id', 'a waiting row can name a course');
SELECT ok(EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'pending_student_enrolments' AND indexname = 'uq_pending_student_course'), 'one waiting row per student and course');
SELECT ok(
  (SELECT is_nullable = 'YES' FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'pending_student_enrolments' AND column_name = 'programme_id'),
  'a waiting row no longer needs a programme'
);

-- Exactly one of programme and course.
SELECT throws_ok($$
  INSERT INTO public.pending_student_enrolments (school_id, student_profile_id, programme_id, course_id)
  VALUES ('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b20', '00000000-0000-4000-8000-0000000f1d01', '00000000-0000-4000-8000-0000000f1e01')
$$, '23514', NULL, 'a waiting row is not both a programme and a course');
SELECT throws_ok($$
  INSERT INTO public.pending_student_enrolments (school_id, student_profile_id)
  VALUES ('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b20')
$$, '23514', NULL, 'a waiting row names a programme or a course');
SELECT throws_ok($$
  INSERT INTO public.pending_student_enrolments (school_id, student_profile_id, course_id)
  VALUES ('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b20', '00000000-0000-4000-8000-0000000f1e06')
$$, '23503', NULL, 'a waiting row cannot name a course of another account');

-- Only the service role can run the function.
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.attach_students_to_course(uuid, uuid, uuid, uuid[])', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.attach_students_to_course(uuid, uuid, uuid, uuid[])', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.attach_students_to_course(uuid, uuid, uuid, uuid[])', 'EXECUTE'),
  'only service_role can attach students'
);

-- Invitations from A for the two people who joined in B, and for Nia.
SELECT public.issue_account_invitation('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01',
  'student', 'pce-wes@example.invalid', 'pce-wes', now() + interval '7 days', '00000000-0000-4000-8000-0000000f1b23');
SELECT public.issue_account_invitation('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01',
  'student', 'pce-zed@example.invalid', 'pce-zed', now() + interval '7 days', '00000000-0000-4000-8000-0000000f1b26');
SELECT public.issue_account_invitation('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01',
  'student', 'pce-nia@example.invalid', 'pce-nia', now() + interval '7 days', '00000000-0000-4000-8000-0000000f1b20');

-- Attach: Nia and Wes wait, Noel and Sam are enrolled, Stu and Gone are skipped.
CREATE TEMP TABLE pce_attach AS
  SELECT public.attach_students_to_course(
    '00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01', '00000000-0000-4000-8000-0000000f1e01',
    ARRAY[
      '00000000-0000-4000-8000-0000000f1b20', '00000000-0000-4000-8000-0000000f1b21', '00000000-0000-4000-8000-0000000f1b22',
      '00000000-0000-4000-8000-0000000f1b23', '00000000-0000-4000-8000-0000000f1b24', '00000000-0000-4000-8000-0000000f1b25',
      '00000000-0000-4000-8000-0000000f1b20'
    ]::uuid[]
  ) AS res;
SELECT is((SELECT (res ->> 'enrolled')::int FROM pce_attach), 2, 'a student with no email and a joined student are enrolled at once');
SELECT is((SELECT (res ->> 'pending')::int FROM pce_attach), 2, 'a student who has not joined and an invited person wait');
SELECT is((SELECT (res ->> 'skipped')::int FROM pce_attach), 2, 'a stranger and a switched-off student are skipped');
SELECT is((SELECT (res ->> 'already')::int FROM pce_attach), 0, 'a repeated id in one call is counted once');
SELECT results_eq($$
  SELECT student_id::text FROM public.enrolments
  WHERE course_id = '00000000-0000-4000-8000-0000000f1e01' ORDER BY student_id
$$, $$ VALUES ('00000000-0000-4000-8000-0000000f1b21'::text), ('00000000-0000-4000-8000-0000000f1b22'::text) $$,
  'Noel and Sam are enrolled');
SELECT results_eq($$
  SELECT student_profile_id::text, invited_by::text FROM public.pending_student_enrolments
  WHERE course_id = '00000000-0000-4000-8000-0000000f1e01' ORDER BY student_profile_id
$$, $$ VALUES ('00000000-0000-4000-8000-0000000f1b20'::text, '00000000-0000-4000-8000-0000000f1b01'::text),
              ('00000000-0000-4000-8000-0000000f1b23'::text, '00000000-0000-4000-8000-0000000f1b01'::text) $$,
  'Nia and Wes wait, invited by the admin');
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f1b23' AND school_id = '00000000-0000-4000-8000-0000000f1a01'),
  0, 'waiting does not make Wes a member of A');
SELECT is(
  (SELECT count(*)::int FROM public.enrolments WHERE student_id IN ('00000000-0000-4000-8000-0000000f1b24', '00000000-0000-4000-8000-0000000f1b25')),
  0, 'skipped students have no enrolment');

-- Repeating changes nothing.
SELECT is(
  public.attach_students_to_course('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01', '00000000-0000-4000-8000-0000000f1e01',
    ARRAY['00000000-0000-4000-8000-0000000f1b20', '00000000-0000-4000-8000-0000000f1b21']::uuid[]),
  '{"enrolled": 0, "pending": 0, "already": 2, "skipped": 0}'::jsonb, 'adding the same students again changes nothing');

-- Courses that cannot take students.
SELECT throws_ok($$
  SELECT public.attach_students_to_course('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01', '00000000-0000-4000-8000-0000000f1e03', ARRAY['00000000-0000-4000-8000-0000000f1b22']::uuid[])
$$, 'P0001', 'COURSE_NOT_AVAILABLE', 'the sample course takes no students');
SELECT throws_ok($$
  SELECT public.attach_students_to_course('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01', '00000000-0000-4000-8000-0000000f1e04', ARRAY['00000000-0000-4000-8000-0000000f1b22']::uuid[])
$$, 'P0001', 'COURSE_NOT_AVAILABLE', 'an archived course takes no students');
SELECT throws_ok($$
  SELECT public.attach_students_to_course('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01', '00000000-0000-4000-8000-0000000f1e05', ARRAY['00000000-0000-4000-8000-0000000f1b22']::uuid[])
$$, 'P0001', 'COURSE_NOT_AVAILABLE', 'a legacy subject takes no students');
SELECT throws_ok($$
  SELECT public.attach_students_to_course('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01', '00000000-0000-4000-8000-0000000f1e06', ARRAY['00000000-0000-4000-8000-0000000f1b22']::uuid[])
$$, 'P0001', 'COURSE_NOT_AVAILABLE', 'a course of another account takes no students');

-- ---------------------------------------------------------------------------
-- Acceptance. Wes is an existing person; Nia is new and signs up with the link.
-- ---------------------------------------------------------------------------
-- Nia also waits on a programme, and Zed waits on a course that is then deleted.
INSERT INTO public.pending_student_enrolments (school_id, student_profile_id, programme_id, invited_by)
VALUES ('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b20', '00000000-0000-4000-8000-0000000f1d01', '00000000-0000-4000-8000-0000000f1b01');
INSERT INTO public.pending_student_enrolments (school_id, student_profile_id, programme_id, invited_by)
VALUES ('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b23', '00000000-0000-4000-8000-0000000f1d01', '00000000-0000-4000-8000-0000000f1b01');
SELECT public.attach_students_to_course('00000000-0000-4000-8000-0000000f1a01', '00000000-0000-4000-8000-0000000f1b01', '00000000-0000-4000-8000-0000000f1e02',
  ARRAY['00000000-0000-4000-8000-0000000f1b26']::uuid[]);
SELECT is((SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id = '00000000-0000-4000-8000-0000000f1b26'), 1, 'Zed waits on Geometry');

SELECT is(
  public.accept_account_invitation_for_person('pce-wes', '00000000-0000-4000-8000-0000000f1b23') ->> 'status',
  'accepted', 'Wes accepts the invitation from A');
SELECT results_eq($$
  SELECT course_id::text, programme_id::text FROM public.enrolments
  WHERE student_id = '00000000-0000-4000-8000-0000000f1b23' AND school_id = '00000000-0000-4000-8000-0000000f1a01'
  ORDER BY course_id NULLS LAST
$$, $$ VALUES ('00000000-0000-4000-8000-0000000f1e01'::text, NULL::text), (NULL::text, '00000000-0000-4000-8000-0000000f1d01'::text) $$,
  'Wes is on the course and on the programme he waited on');
SELECT is((SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id = '00000000-0000-4000-8000-0000000f1b23'), 0, 'nothing is left waiting for Wes');

DELETE FROM public.courses WHERE id = '00000000-0000-4000-8000-0000000f1e02';
SELECT is((SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id = '00000000-0000-4000-8000-0000000f1b26'), 0, 'deleting a course removes the waiting rows');
SELECT is(
  public.accept_account_invitation_for_person('pce-zed', '00000000-0000-4000-8000-0000000f1b26') ->> 'status',
  'accepted', 'Zed can still accept after the course was deleted');
SELECT is((SELECT count(*)::int FROM public.enrolments WHERE student_id = '00000000-0000-4000-8000-0000000f1b26' AND course_id IS NOT NULL), 0, 'Zed is on no course');

-- A new person accepts with the link (the sign-up path).
UPDATE public.user_profiles SET supabase_auth_id = NULL WHERE id = '00000000-0000-4000-8000-0000000f1b20';
SELECT is(
  (SELECT status FROM public.consume_account_invitation('pce-nia', 'pce-nia@example.invalid', '00000000-0000-4000-8000-0000000f1c20')),
  'accepted', 'Nia accepts with the sign-up link');
SELECT results_eq($$
  SELECT course_id::text, programme_id::text FROM public.enrolments
  WHERE student_id = '00000000-0000-4000-8000-0000000f1b20' AND school_id = '00000000-0000-4000-8000-0000000f1a01'
  ORDER BY course_id NULLS LAST
$$, $$ VALUES ('00000000-0000-4000-8000-0000000f1e01'::text, NULL::text), (NULL::text, '00000000-0000-4000-8000-0000000f1d01'::text) $$,
  'Nia is on the course and on the programme she waited on');
SELECT is((SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id = '00000000-0000-4000-8000-0000000f1b20'), 0, 'nothing is left waiting for Nia');
SELECT is(
  (SELECT count(*)::int FROM public.enrolments WHERE school_id = '00000000-0000-4000-8000-0000000f1a01' AND course_id = '00000000-0000-4000-8000-0000000f1e01'),
  4, 'Noel, Sam, Wes and Nia are on Algebra 1');

-- Replaying the link changes nothing.
SELECT is(
  (SELECT status FROM public.consume_account_invitation('pce-nia', 'pce-nia@example.invalid', '00000000-0000-4000-8000-0000000f1c20')),
  'accepted', 'the same link answered again still reports accepted');
SELECT is(
  (SELECT count(*)::int FROM public.enrolments WHERE student_id = '00000000-0000-4000-8000-0000000f1b20' AND course_id IS NOT NULL),
  1, 'and adds no second enrolment');

-- Deleting a course takes its enrolments with it, and leaves other courses alone.
DELETE FROM public.courses WHERE id = '00000000-0000-4000-8000-0000000f1e01';
SELECT is((SELECT count(*)::int FROM public.enrolments WHERE course_id = '00000000-0000-4000-8000-0000000f1e01'), 0, 'deleting a course removes its enrolments');
SELECT is((SELECT count(*)::int FROM public.programmes WHERE id = '00000000-0000-4000-8000-0000000f1d01'), 1, 'and leaves the programme');

SELECT * FROM finish();
ROLLBACK;
