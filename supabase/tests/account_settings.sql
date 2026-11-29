-- Account settings and student data deletion (12 CFG-L, CFG-A, CFG-D; 06 STU-11). Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(33);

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

-- A student who is also in a second account: erasing from the first account never refuses
-- and never touches the second. The profile and the sign-in stay.
INSERT INTO public.schools (id, name, slug, account_type)
VALUES ('00000000-0000-4000-8000-0000000e5a03', 'Second academy', 'settings-second-academy', 'centre');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, phone)
VALUES
  ('00000000-0000-4000-8000-0000000e5a50', '00000000-0000-4000-8000-0000000e5a51',
   '00000000-0000-4000-8000-0000000e5a01', 'student', 'SET-DANA', 'Dana', 'Dee', 'set-dana@example.invalid', '+2348099999999'),
  ('00000000-0000-4000-8000-0000000e5a60', '00000000-0000-4000-8000-0000000e5a61',
   '00000000-0000-4000-8000-0000000e5a01', 'student', 'SET-EVE', 'Eve', 'Ellis', 'set-eve@example.invalid', NULL);
INSERT INTO public.account_memberships (person_id, school_id, role, status, source)
VALUES
  ('00000000-0000-4000-8000-0000000e5a50', '00000000-0000-4000-8000-0000000e5a01', 'learner', 'active', 'invitation'),
  ('00000000-0000-4000-8000-0000000e5a50', '00000000-0000-4000-8000-0000000e5a03', 'learner', 'active', 'invitation'),
  ('00000000-0000-4000-8000-0000000e5a60', '00000000-0000-4000-8000-0000000e5a01', 'learner', 'active', 'invitation');
INSERT INTO public.account_memberships (person_id, school_id, role, status, source, revoked_at)
VALUES ('00000000-0000-4000-8000-0000000e5a60', '00000000-0000-4000-8000-0000000e5a03', 'learner', 'suspended', 'invitation', now());
INSERT INTO public.student_notes (school_id, student_id, author_id, body)
VALUES
  ('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a50', '00000000-0000-4000-8000-0000000e5a10', 'Dana note in the first account'),
  ('00000000-0000-4000-8000-0000000e5a03', '00000000-0000-4000-8000-0000000e5a50', '00000000-0000-4000-8000-0000000e5a10', 'Dana note in the second account'),
  ('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a60', '00000000-0000-4000-8000-0000000e5a10', 'Eve note in the first account');
CREATE TEMP TABLE erase_result AS
SELECT public.erase_student_data('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a50',
  '00000000-0000-4000-8000-0000000e5a10') AS r;
SELECT is((SELECT (r ->> 'found')::boolean FROM erase_result), true, 'a student active in another account is found and erased here');
SELECT is((SELECT r ? 'blocked' FROM erase_result), false, 'the answer has no blocked key');
SELECT is((SELECT count(*)::int FROM public.student_notes WHERE student_id = '00000000-0000-4000-8000-0000000e5a50' AND school_id = '00000000-0000-4000-8000-0000000e5a01'), 0, 'the first account notes are deleted');
SELECT is((SELECT count(*)::int FROM public.student_notes WHERE student_id = '00000000-0000-4000-8000-0000000e5a50' AND school_id = '00000000-0000-4000-8000-0000000e5a03'), 1, 'the second account notes are kept');
SELECT results_eq($$
  SELECT first_name, last_name, email, phone, supabase_auth_id, school_id FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5a50'
$$, $$ VALUES ('Dana'::text, 'Dee'::text, 'set-dana@example.invalid'::text, '+2348099999999'::text, '00000000-0000-4000-8000-0000000e5a51'::uuid, NULL::uuid) $$,
  'the shared profile and sign-in stay, only the home pointer is cleared');
SELECT is((SELECT r ->> 'supabase_auth_id' IS NULL FROM erase_result), true, 'no sign-in id comes back, so the API keeps the sign-in');
SELECT is((SELECT (r ->> 'remaining_school_id')::uuid FROM erase_result), '00000000-0000-4000-8000-0000000e5a03'::uuid, 'the remaining account comes back for the sign-in hint');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5a50' AND school_id = '00000000-0000-4000-8000-0000000e5a01'), 'revoked', 'the first account membership ends');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5a50' AND school_id = '00000000-0000-4000-8000-0000000e5a03'), 'active', 'the second account membership stays active');
-- A student paused in another account keeps the profile too.
DROP TABLE erase_result;
CREATE TEMP TABLE erase_result AS
SELECT public.erase_student_data('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5a60',
  '00000000-0000-4000-8000-0000000e5a10') AS r;
SELECT results_eq($$
  SELECT first_name, supabase_auth_id FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5a60'
$$, $$ VALUES ('Eve'::text, '00000000-0000-4000-8000-0000000e5a61'::uuid) $$, 'a student paused in another account keeps the profile and sign-in');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5a60' AND school_id = '00000000-0000-4000-8000-0000000e5a03'), 'suspended', 'the paused membership in the other account stays paused');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5a60' AND school_id = '00000000-0000-4000-8000-0000000e5a01'), 'revoked', 'the first account membership ends');
DROP TABLE erase_result;

-- Casey is in a second account whose membership has ended, so nothing else depends on the profile.
INSERT INTO public.account_memberships (person_id, school_id, role, status, source)
VALUES ('00000000-0000-4000-8000-0000000e5a20', '00000000-0000-4000-8000-0000000e5a03', 'learner', 'active', 'invitation');
INSERT INTO public.student_notes (school_id, student_id, author_id, body)
VALUES ('00000000-0000-4000-8000-0000000e5a03', '00000000-0000-4000-8000-0000000e5a20', '00000000-0000-4000-8000-0000000e5a10', 'Second account note');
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
SELECT is((SELECT count(*)::int FROM public.student_data_deletions WHERE school_id = '00000000-0000-4000-8000-0000000e5a01'), 3, 'one log line is kept for each erasure');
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
