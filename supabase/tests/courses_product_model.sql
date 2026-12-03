-- Product courses on the courses table (20261206090000_courses_product_model.sql).
-- Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(33);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f0a01', 'Courses test A', 'pcm-test-a', 'independent'),
  ('00000000-0000-4000-8000-0000000f0a02', 'Courses test B', 'pcm-test-b', 'independent');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000f0b01', '00000000-0000-4000-8000-0000000f0c01', '00000000-0000-4000-8000-0000000f0a01', 'admin', 'PCM-ADMIN-A', 'Ada', 'Admin', 'pcm-admin-a@example.invalid'),
  ('00000000-0000-4000-8000-0000000f0b02', '00000000-0000-4000-8000-0000000f0c02', '00000000-0000-4000-8000-0000000f0a02', 'admin', 'PCM-ADMIN-B', 'Bea', 'Boss', 'pcm-admin-b@example.invalid'),
  ('00000000-0000-4000-8000-0000000f0b10', '00000000-0000-4000-8000-0000000f0c10', '00000000-0000-4000-8000-0000000f0a01', 'student', 'PCM-SAM', 'Sam', 'Student', 'pcm-sam@example.invalid'),
  ('00000000-0000-4000-8000-0000000f0b11', '00000000-0000-4000-8000-0000000f0c11', '00000000-0000-4000-8000-0000000f0a01', 'student', 'PCM-SUE', 'Sue', 'Student', 'pcm-sue@example.invalid');
INSERT INTO public.programmes (id, school_id, name, slug, created_by) VALUES
  ('00000000-0000-4000-8000-0000000f0d01', '00000000-0000-4000-8000-0000000f0a01', 'Programme A', 'pcm-prog-a', '00000000-0000-4000-8000-0000000f0b01');

SELECT has_column('public', 'courses', 'kind', 'courses.kind exists');
SELECT has_column('public', 'courses', 'subject', 'courses.subject exists');
SELECT has_column('public', 'courses', 'level', 'courses.level exists');
SELECT has_column('public', 'courses', 'colour', 'courses.colour exists');
SELECT has_column('public', 'courses', 'is_trial', 'courses.is_trial exists');
SELECT has_column('public', 'courses', 'status', 'courses.status exists');
SELECT has_column('public', 'courses', 'archived_at', 'courses.archived_at exists');
SELECT has_column('public', 'courses', 'is_sample', 'courses.is_sample exists');
SELECT has_column('public', 'account_onboarding_answers', 'sample_dismissed_at', 'the sample can be dismissed for good');
SELECT ok(EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'courses' AND indexname = 'courses_one_sample_per_account'), 'one sample per account is indexed');
SELECT ok(EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'courses' AND indexname = 'courses_product_list_idx'), 'the Courses list is indexed');
SELECT ok(EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'enrolments' AND indexname = 'uq_admin_import_course_enrolment'), 'one enrolment per student and course is indexed');

-- A row written the old way is a subject and stays one: a standalone priced subject is not a product course.
INSERT INTO public.courses (id, school_id, name, slug, created_by, price, is_available_separately)
VALUES ('00000000-0000-4000-8000-0000000f0e01', '00000000-0000-4000-8000-0000000f0a01', 'Standalone subject', 'pcm-standalone', '00000000-0000-4000-8000-0000000f0b01', 25, true);
SELECT results_eq($$
  SELECT kind, status, is_trial, is_sample, subject, level, colour, archived_at IS NULL
  FROM public.courses WHERE id = '00000000-0000-4000-8000-0000000f0e01'
$$, $$ VALUES ('subject'::text, 'active'::text, false, false, NULL::text, NULL::text, NULL::text, true) $$,
  'an old-style row is a subject with no product fields');

-- A legacy subject can still be 1 character long and sit in a programme.
SELECT lives_ok($$
  INSERT INTO public.courses (school_id, programme_id, name, slug, created_by)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', '00000000-0000-4000-8000-0000000f0d01', 'X', 'pcm-legacy-short', '00000000-0000-4000-8000-0000000f0b01')
$$, 'a subject inside a programme and with a short name is unchanged');

-- A product course.
INSERT INTO public.courses (id, school_id, kind, name, slug, subject, level, colour, created_by)
VALUES ('00000000-0000-4000-8000-0000000f0e02', '00000000-0000-4000-8000-0000000f0a01', 'course', 'Algebra 1', 'pcm-algebra', 'Mathematics', 'High School', 'indigo', '00000000-0000-4000-8000-0000000f0b01');
SELECT is((SELECT kind FROM public.courses WHERE id = '00000000-0000-4000-8000-0000000f0e02'), 'course', 'a product course is stored');

SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'bundle', 'Bad kind', 'pcm-bad-kind', '00000000-0000-4000-8000-0000000f0b01')
$$, '23514', NULL, 'the kind is subject or course');
SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by, programme_id)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', 'Has a parent', 'pcm-parent', '00000000-0000-4000-8000-0000000f0b01', '00000000-0000-4000-8000-0000000f0d01')
$$, '23514', NULL, 'a product course has no programme');
SELECT throws_ok($$
  UPDATE public.courses SET programme_id = '00000000-0000-4000-8000-0000000f0d01' WHERE id = '00000000-0000-4000-8000-0000000f0e02'
$$, '23514', NULL, 'an old update cannot give a product course a programme');
SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', 'A', 'pcm-short', '00000000-0000-4000-8000-0000000f0b01')
$$, '23514', NULL, 'a product course name has at least 2 characters');
SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', repeat('n', 81), 'pcm-long', '00000000-0000-4000-8000-0000000f0b01')
$$, '23514', NULL, 'a product course name has at most 80 characters');
SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by, subject)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', 'Long subject', 'pcm-subject', '00000000-0000-4000-8000-0000000f0b01', repeat('s', 61))
$$, '23514', NULL, 'a subject is at most 60 characters');
SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by, level)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', 'Long level', 'pcm-level', '00000000-0000-4000-8000-0000000f0b01', repeat('l', 41))
$$, '23514', NULL, 'a level is at most 40 characters');
SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by, colour)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', 'Long colour', 'pcm-colour', '00000000-0000-4000-8000-0000000f0b01', repeat('c', 21))
$$, '23514', NULL, 'a colour name is at most 20 characters');

-- Archiving sets both fields together.
SELECT throws_ok($$
  UPDATE public.courses SET status = 'archived' WHERE id = '00000000-0000-4000-8000-0000000f0e02'
$$, '23514', NULL, 'archived needs an archive time');
SELECT throws_ok($$
  UPDATE public.courses SET archived_at = now() WHERE id = '00000000-0000-4000-8000-0000000f0e02'
$$, '23514', NULL, 'an archive time needs the archived status');
SELECT throws_ok($$
  UPDATE public.courses SET status = 'paused' WHERE id = '00000000-0000-4000-8000-0000000f0e02'
$$, '23514', NULL, 'the status is active or archived');
SELECT lives_ok($$
  UPDATE public.courses SET status = 'archived', archived_at = now() WHERE id = '00000000-0000-4000-8000-0000000f0e02'
$$, 'a course can be archived');

-- One sample per account, and only a product course can be one.
SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by, is_sample)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'subject', 'Sample subject', 'pcm-sample-subject', '00000000-0000-4000-8000-0000000f0b01', true)
$$, '23514', NULL, 'a subject cannot be a sample');
INSERT INTO public.courses (school_id, kind, name, slug, created_by, is_sample)
VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', 'Algebra 1 Small Group', 'pcm-sample-1', '00000000-0000-4000-8000-0000000f0b01', true);
SELECT throws_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by, is_sample)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', 'Second sample', 'pcm-sample-2', '00000000-0000-4000-8000-0000000f0b01', true)
$$, '23505', NULL, 'an account has one sample course');
SELECT lives_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by, is_sample)
  VALUES ('00000000-0000-4000-8000-0000000f0a02', 'course', 'Algebra 1 Small Group', 'pcm-sample-b', '00000000-0000-4000-8000-0000000f0b02', true)
$$, 'another account has its own sample');
SELECT lives_ok($$
  INSERT INTO public.courses (school_id, kind, name, slug, created_by)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', 'course', 'Chemistry 1', 'pcm-chem-1', '00000000-0000-4000-8000-0000000f0b01'),
         ('00000000-0000-4000-8000-0000000f0a01', 'course', 'Chemistry 2', 'pcm-chem-2', '00000000-0000-4000-8000-0000000f0b01')
$$, 'any number of real courses is allowed');

-- A student is on a product course once.
INSERT INTO public.enrolments (school_id, student_id, course_id, source)
VALUES ('00000000-0000-4000-8000-0000000f0a01', '00000000-0000-4000-8000-0000000f0b10', '00000000-0000-4000-8000-0000000f0e02', 'admin_import');
SELECT throws_ok($$
  INSERT INTO public.enrolments (school_id, student_id, course_id, source)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', '00000000-0000-4000-8000-0000000f0b10', '00000000-0000-4000-8000-0000000f0e02', 'admin_import')
$$, '23505', NULL, 'the same student cannot be enrolled twice on a course');
SELECT lives_ok($$
  INSERT INTO public.enrolments (school_id, student_id, course_id, source)
  VALUES ('00000000-0000-4000-8000-0000000f0a01', '00000000-0000-4000-8000-0000000f0b11', '00000000-0000-4000-8000-0000000f0e02', 'admin_import')
$$, 'a second student can be enrolled');

SELECT * FROM finish();
ROLLBACK;
