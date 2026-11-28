-- Account settings and student data deletion (12 CFG-L, CFG-A, CFG-D; 06 STU-11). Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(25);

INSERT INTO public.schools (id, name, slug, account_type)
VALUES ('00000000-0000-4000-8000-0000000e5a01', 'Settings test academy', 'settings-test-academy', 'centre');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, phone)
VALUES
  ('00000000-0000-4000-8000-0000000e5a10', '00000000-0000-4000-8000-0000000e5a11',
   '00000000-0000-4000-8000-0000000e5a01', 'admin', 'SET-ADMIN', 'Ada', 'Admin', 'set-admin@example.invalid', NULL),
  ('00000000-0000-4000-8000-0000000e5a20', '00000000-0000-4000-8000-0000000e5a21',
   '00000000-0000-4000-8000-0000000e5a01', 'student', 'SET-STUDENT', 'Casey', 'Davis', 'set-casey@example.invalid', '+2348012345678');
INSERT INTO public.student_notes (school_id, student_id, author_id, body)
VALUES ('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a20', '00000000-0000-4000-8000-0000000e5a10', 'Likes worked examples');
INSERT INTO public.student_details (school_id, student_id, goal)
VALUES ('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a20', 'Pass the exam');

SELECT col_default_is('public', 'schools', 'classroom_opens_minutes', '15', 'the classroom opens 15 minutes before by default');
SELECT col_default_is('public', 'schools', 'keep_recordings_days', '90', 'recordings are kept 90 days by default');
SELECT col_default_is('public', 'schools', 'auto_end_minutes', '10', 'lessons end automatically after 10 minutes by default');
SELECT is((SELECT classroom_opens_minutes FROM public.schools WHERE id = '00000000-0000-4000-8000-0000000e5a01'), 15, 'an existing account reads 15');
SELECT throws_ok($$
  UPDATE public.schools SET classroom_opens_minutes = 12 WHERE id = '00000000-0000-4000-8000-0000000e5a01'
$$, '23514', NULL, 'only 5, 10, 15 or 30 minutes are allowed');
SELECT throws_ok($$
  UPDATE public.schools SET keep_recordings_days = 60 WHERE id = '00000000-0000-4000-8000-0000000e5a01'
$$, '23514', NULL, 'only 30, 90 or 365 days are allowed');

SELECT is((public.erase_student_data('00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5a20',
  '00000000-0000-4000-8000-0000000e5a10') ->> 'found')::boolean, false, 'a student of another account is not found');
SELECT is((public.erase_student_data('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a10',
  '00000000-0000-4000-8000-0000000e5a10') ->> 'found')::boolean, false, 'only students can be erased');

-- A student who is also active in a second account is not erased from the first.
INSERT INTO public.schools (id, name, slug, account_type)
VALUES ('00000000-0000-4000-8000-0000000e5a03', 'Second academy', 'settings-second-academy', 'centre');
INSERT INTO public.account_memberships (person_id, school_id, role, status, source)
VALUES ('00000000-0000-4000-8000-0000000e5a20', '00000000-0000-4000-8000-0000000e5a03', 'learner', 'active', 'invitation');
INSERT INTO public.student_notes (school_id, student_id, author_id, body)
VALUES ('00000000-0000-4000-8000-0000000e5a03', '00000000-0000-4000-8000-0000000e5a20', '00000000-0000-4000-8000-0000000e5a10', 'Second account note');
SELECT is((public.erase_student_data('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a20',
  '00000000-0000-4000-8000-0000000e5a10') ->> 'blocked'), 'other_accounts', 'a student active in another account is not erased');
SELECT is((SELECT count(*)::int FROM public.student_notes WHERE student_id = '00000000-0000-4000-8000-0000000e5a20'), 2, 'blocked erasure deletes nothing');
SELECT is((SELECT first_name FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5a20'), 'Casey', 'blocked erasure leaves the profile');
-- A student paused in another account is not erased either.
UPDATE public.account_memberships SET status = 'suspended', revoked_at = now()
WHERE person_id = '00000000-0000-4000-8000-0000000e5a20' AND school_id = '00000000-0000-4000-8000-0000000e5a03';
SELECT is((public.erase_student_data('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a20',
  '00000000-0000-4000-8000-0000000e5a10') ->> 'blocked'), 'other_accounts', 'a student paused in another account is not erased');
-- Centre memberships of another account survive an erasure here.
INSERT INTO public.student_centre_memberships (student_id, school_id, source)
VALUES ('00000000-0000-4000-8000-0000000e5a20', '00000000-0000-4000-8000-0000000e5a03', 'manual');
UPDATE public.account_memberships SET status = 'revoked', revoked_at = now()
WHERE person_id = '00000000-0000-4000-8000-0000000e5a20' AND school_id = '00000000-0000-4000-8000-0000000e5a03';
-- A leftover row in the second account is kept when the first account erases.
SELECT is((public.erase_student_data('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a20',
  '00000000-0000-4000-8000-0000000e5a10') ->> 'supabase_auth_id'), '00000000-0000-4000-8000-0000000e5a21', 'the sign-in id comes back so the API can remove it');
SELECT is((SELECT count(*)::int FROM public.student_notes WHERE student_id = '00000000-0000-4000-8000-0000000e5a20' AND school_id = '00000000-0000-4000-8000-0000000e5a01'), 0, 'notes are deleted');
SELECT is((SELECT count(*)::int FROM public.student_notes WHERE student_id = '00000000-0000-4000-8000-0000000e5a20' AND school_id = '00000000-0000-4000-8000-0000000e5a03'), 1, 'notes held by another account are kept');
SELECT is((SELECT count(*)::int FROM public.student_details WHERE student_id = '00000000-0000-4000-8000-0000000e5a20'), 0, 'details are deleted');
SELECT is((SELECT status FROM public.student_centre_memberships WHERE student_id = '00000000-0000-4000-8000-0000000e5a20' AND school_id = '00000000-0000-4000-8000-0000000e5a03'), 'active', 'a centre membership of another account is kept');
SELECT results_eq($$
  SELECT first_name, last_name, phone, supabase_auth_id, school_id FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5a20'
$$, $$ VALUES ('Deleted'::text, 'student'::text, NULL::text, NULL::uuid, NULL::uuid) $$, 'the profile is blanked and shows as Deleted student');
SELECT is((SELECT count(*)::int FROM public.student_data_deletions WHERE school_id = '00000000-0000-4000-8000-0000000e5a01'), 1, 'one log line is kept');
SELECT is((SELECT count(*)::int FROM public.student_data_deletions WHERE counts::text LIKE '%Casey%' OR counts::text LIKE '%Davis%'), 0, 'the log line holds no student details');

-- A confirmed email change reaches the profile, and a second change does too.
INSERT INTO auth.users (id, email) VALUES ('00000000-0000-4000-8000-0000000e5a31', 'set-sync@example.invalid');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email)
VALUES ('00000000-0000-4000-8000-0000000e5a30', '00000000-0000-4000-8000-0000000e5a31',
  '00000000-0000-4000-8000-0000000e5a01', 'admin', 'SET-SYNC', 'Sam', 'Sync', 'set-sync@example.invalid');
UPDATE auth.users SET email = 'Set-Sync-New@example.invalid' WHERE id = '00000000-0000-4000-8000-0000000e5a31';
SELECT is((SELECT email FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5a30'), 'set-sync-new@example.invalid', 'a confirmed email change reaches the profile');
UPDATE auth.users SET email = 'set-sync-third@example.invalid' WHERE id = '00000000-0000-4000-8000-0000000e5a31';
SELECT is((SELECT email FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5a30'), 'set-sync-third@example.invalid', 'a second change reaches the profile too');

-- An address already held by another profile does not fail the auth change.
INSERT INTO public.user_profiles (id, school_id, role, kanvise_user_id, first_name, last_name, email)
VALUES ('00000000-0000-4000-8000-0000000e5a40', '00000000-0000-4000-8000-0000000e5a01', 'student', 'SET-TAKEN', 'Tia', 'Taken', 'set-taken@example.invalid');
SELECT lives_ok($$
  UPDATE auth.users SET email = 'Set-Taken@example.invalid' WHERE id = '00000000-0000-4000-8000-0000000e5a31'
$$, 'an email change to an address a roster profile holds still commits');
SELECT is((SELECT email FROM auth.users WHERE id = '00000000-0000-4000-8000-0000000e5a31'), 'Set-Taken@example.invalid', 'the sign-in email changed');
SELECT is((SELECT email FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5a30'), 'set-sync-third@example.invalid', 'the profile keeps its old address');

SELECT * FROM finish();
ROLLBACK;
