-- One person, several accounts: invitations for people who already have a
-- Kanvise sign-in (20261204090000_second_invitations.sql). Runs with
-- `supabase test db` in CI.
BEGIN;

SELECT plan(110);

-- Accounts: A to E are active, F is switched off.
INSERT INTO public.schools (id, name, slug, account_type, is_active) VALUES
  ('00000000-0000-4000-8000-0000000e5a01', 'Agency A', 'si-agency-a', 'centre', true),
  ('00000000-0000-4000-8000-0000000e5a02', 'Agency B', 'si-agency-b', 'centre', true),
  ('00000000-0000-4000-8000-0000000e5a03', 'Agency C', 'si-agency-c', 'centre', true),
  ('00000000-0000-4000-8000-0000000e5a04', 'Agency D', 'si-agency-d', 'centre', true),
  ('00000000-0000-4000-8000-0000000e5a05', 'Agency E', 'si-agency-e', 'centre', true),
  ('00000000-0000-4000-8000-0000000e5a06', 'Agency F', 'si-agency-f', 'centre', false);

-- People. Each has a sign-in and is joined (onboarding_status defaults to active).
--   Ada   admin of A          Tess  tutor of A        Sam   student of A (home A)
--   Dana  student of D        Tara  tutor of C        Inviters: admins of B, C, D, E, F
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000e5b01', '00000000-0000-4000-8000-0000000e5c01', '00000000-0000-4000-8000-0000000e5a01', 'admin',   'SI-ADA',    'Ada',   'Admin',  'ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b02', '00000000-0000-4000-8000-0000000e5c02', '00000000-0000-4000-8000-0000000e5a02', 'admin',   'SI-ADM-B',  'Bea',   'Boss',   'admin-b@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b03', '00000000-0000-4000-8000-0000000e5c03', '00000000-0000-4000-8000-0000000e5a03', 'admin',   'SI-ADM-C',  'Cal',   'Boss',   'admin-c@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b04', '00000000-0000-4000-8000-0000000e5c04', '00000000-0000-4000-8000-0000000e5a04', 'admin',   'SI-ADM-D',  'Dee',   'Boss',   'admin-d@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b05', '00000000-0000-4000-8000-0000000e5c05', '00000000-0000-4000-8000-0000000e5a05', 'admin',   'SI-ADM-E',  'Eli',   'Boss',   'admin-e@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b06', '00000000-0000-4000-8000-0000000e5c06', '00000000-0000-4000-8000-0000000e5a06', 'admin',   'SI-ADM-F',  'Fay',   'Boss',   'admin-f@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b10', '00000000-0000-4000-8000-0000000e5c10', '00000000-0000-4000-8000-0000000e5a01', 'tutor',   'SI-TESS',   'Tess',  'Tutor',  'tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b11', '00000000-0000-4000-8000-0000000e5c11', '00000000-0000-4000-8000-0000000e5a03', 'tutor',   'SI-TARA',   'Tara',  'Tutor',  'tara@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b20', '00000000-0000-4000-8000-0000000e5c20', '00000000-0000-4000-8000-0000000e5a01', 'student', 'SI-SAM',    'Sam',   'Student','sam@example.invalid'),
  ('00000000-0000-4000-8000-0000000e5b30', '00000000-0000-4000-8000-0000000e5c30', '00000000-0000-4000-8000-0000000e5a04', 'student', 'SI-DANA',   'Dana',  'Student','dana@example.invalid');
-- A student of another account who has not signed in yet (invited, not accepted).
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, onboarding_status) VALUES
  ('00000000-0000-4000-8000-0000000e5b40', NULL, '00000000-0000-4000-8000-0000000e5a04', 'student', 'SI-NOTYET', 'Nia', 'Notyet', 'notyet@example.invalid', 'invited');

INSERT INTO public.programmes (id, school_id, name, slug, created_by) VALUES
  ('00000000-0000-4000-8000-0000000e5d01', '00000000-0000-4000-8000-0000000e5a01', 'Programme A', 'si-prog-a', '00000000-0000-4000-8000-0000000e5b01'),
  ('00000000-0000-4000-8000-0000000e5d02', '00000000-0000-4000-8000-0000000e5a02', 'Programme B', 'si-prog-b', '00000000-0000-4000-8000-0000000e5b02'),
  ('00000000-0000-4000-8000-0000000e5d03', '00000000-0000-4000-8000-0000000e5a02', 'Programme B2', 'si-prog-b2', '00000000-0000-4000-8000-0000000e5b02');

-- Sam and Dana are learners in their own accounts.
INSERT INTO public.enrolments (school_id, student_id, programme_id, source)
VALUES ('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5b20', '00000000-0000-4000-8000-0000000e5d01', 'admin_import');
INSERT INTO public.student_centre_memberships (student_id, school_id, source)
VALUES ('00000000-0000-4000-8000-0000000e5b30', '00000000-0000-4000-8000-0000000e5a04', 'manual');

-- The new function never writes the person's profile, and only the service role can call it.
SELECT ok(
  pg_get_functiondef('public.accept_account_invitation_for_person(text, uuid)'::regprocedure)
    !~* '(update\s+public\.user_profiles|insert\s+into\s+public\.user_profiles|delete\s+from\s+public\.user_profiles)',
  'the accept function has no write to user_profiles'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.accept_account_invitation_for_person(text, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.accept_account_invitation_for_person(text, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.accept_account_invitation_for_person(text, uuid)', 'EXECUTE'),
  'only service_role can run the accept function'
);

-- ---------------------------------------------------------------------------
-- 1. Ada (admin of A) accepts a tutor invitation from B.
-- ---------------------------------------------------------------------------
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
  'tutor', 'ada@example.invalid', 'si-ada-b', now() + interval '7 days', NULL,
  '{"course_ids": []}'::jsonb
);
CREATE TEMP TABLE si_accept_1 AS
  SELECT public.accept_account_invitation_for_person('si-ada-b', '00000000-0000-4000-8000-0000000e5b01') AS res;

SELECT is((SELECT res ->> 'status' FROM si_accept_1), 'accepted', 'an existing admin accepts a tutor invitation from another agency');
SELECT is((SELECT res ->> 'school_name' FROM si_accept_1), 'Agency B', 'the result names the agency');
SELECT is((SELECT res ->> 'remaining_school_id' FROM si_accept_1), '00000000-0000-4000-8000-0000000e5a01', 'the result names the earliest other account');
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND status = 'active'),
  2, 'Ada now has two active memberships'
);
SELECT results_eq($$
  SELECT role, status, can_teach FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND school_id = '00000000-0000-4000-8000-0000000e5a02'
$$, $$ VALUES ('tutor'::text, 'active'::text, false) $$, 'Ada is a tutor in B');
SELECT results_eq($$
  SELECT role, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND school_id = '00000000-0000-4000-8000-0000000e5a01'
$$, $$ VALUES ('admin'::text, 'active'::text) $$, 'Ada stays an active admin in A');
SELECT results_eq($$
  SELECT school_id, role, onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b01'
$$, $$ VALUES ('00000000-0000-4000-8000-0000000e5a01'::uuid, 'admin'::text, 'active'::text) $$, 'Ada''s profile is unchanged');
SELECT is((SELECT status FROM public.account_invitations WHERE token_hash = 'si-ada-b'), 'accepted', 'the invitation is accepted');
SELECT is(
  (SELECT t.status FROM public.tutor_invites t JOIN public.account_invitations i ON i.tutor_invite_id = t.id WHERE i.token_hash = 'si-ada-b'),
  'accepted', 'the tutor listing row is accepted'
);
SELECT is(
  (SELECT supabase_auth_id FROM public.account_invitations WHERE token_hash = 'si-ada-b'),
  '00000000-0000-4000-8000-0000000e5c01'::uuid, 'the invitation records the person''s sign-in'
);
SELECT is(
  public.accept_account_invitation_for_person('si-ada-b', '00000000-0000-4000-8000-0000000e5b01') ->> 'status',
  'accepted', 'accepting again is a success'
);
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  1, 'accepting again creates no second row'
);

-- ---------------------------------------------------------------------------
-- 2. Ada accepts a team (admin) invitation from C.
-- ---------------------------------------------------------------------------
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a03', '00000000-0000-4000-8000-0000000e5b03',
  'admin', 'ada@example.invalid', 'si-ada-c', now() + interval '7 days'
);
SELECT is(
  public.accept_account_invitation_for_person('si-ada-c', '00000000-0000-4000-8000-0000000e5b01') ->> 'role',
  'admin', 'a team invitation is accepted'
);
SELECT results_eq($$
  SELECT role, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND school_id = '00000000-0000-4000-8000-0000000e5a03'
$$, $$ VALUES ('admin'::text, 'active'::text) $$, 'Ada is an admin in C');
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b01'),
  3, 'Ada has three memberships'
);

-- Ada is an admin of A and is invited to teach by A: same row, teaching flag on.
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5b01',
  'tutor', 'ada@example.invalid', 'si-ada-a-teach', now() + interval '7 days'
);
SELECT public.accept_account_invitation_for_person('si-ada-a-teach', '00000000-0000-4000-8000-0000000e5b01');
SELECT results_eq($$
  SELECT role, can_teach FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND school_id = '00000000-0000-4000-8000-0000000e5a01'
$$, $$ VALUES ('admin'::text, true) $$, 'an admin invited to teach keeps the admin role and gains the teaching flag');

-- ---------------------------------------------------------------------------
-- 3. Tess (tutor of A) is invited as admin of B; A stays tutor.
-- ---------------------------------------------------------------------------
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
  'admin', 'tess@example.invalid', 'si-tess-b', now() + interval '7 days'
);
SELECT public.accept_account_invitation_for_person('si-tess-b', '00000000-0000-4000-8000-0000000e5b10');
SELECT is(
  (SELECT role FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b10' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  'admin', 'Tess is an admin in B'
);
SELECT is(
  (SELECT role FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b10' AND school_id = '00000000-0000-4000-8000-0000000e5a01'),
  'tutor', 'Tess stays a tutor in A'
);
SELECT results_eq($$
  SELECT school_id, role FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b10'
$$, $$ VALUES ('00000000-0000-4000-8000-0000000e5a01'::uuid, 'tutor'::text) $$, 'Tess''s profile is unchanged');

-- A tutor invited as admin to the same account is upgraded in place.
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5b01',
  'admin', 'tess@example.invalid', 'si-tess-a-admin', now() + interval '7 days'
);
SELECT public.accept_account_invitation_for_person('si-tess-a-admin', '00000000-0000-4000-8000-0000000e5b10');
SELECT results_eq($$
  SELECT role, can_teach, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b10' AND school_id = '00000000-0000-4000-8000-0000000e5a01'
$$, $$ VALUES ('admin'::text, false, 'active'::text) $$, 'a tutor invited as admin of the same agency is upgraded');
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b10'),
  2, 'the upgrade created no second row'
);

-- ---------------------------------------------------------------------------
-- 4. Wrong person, unknown link, switched-off agency, suspended membership.
-- ---------------------------------------------------------------------------
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a05', '00000000-0000-4000-8000-0000000e5b05',
  'tutor', 'someone-else@example.invalid', 'si-mismatch', now() + interval '7 days'
);
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-mismatch', '00000000-0000-4000-8000-0000000e5b01')
$$, 'P0001', 'INVITATION_EMAIL_MISMATCH', 'a link for another email is refused');
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE school_id = '00000000-0000-4000-8000-0000000e5a05' AND person_id = '00000000-0000-4000-8000-0000000e5b01'),
  0, 'the refused link wrote no membership'
);
SELECT is((SELECT status FROM public.account_invitations WHERE token_hash = 'si-mismatch'), 'pending', 'the refused link stays pending');

SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a05', '00000000-0000-4000-8000-0000000e5b05',
  'tutor', 'ada@example.invalid', 'si-ada-e-other', now() + interval '7 days'
);
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-ada-e-other', '00000000-0000-4000-8000-0000000e5b10')
$$, 'P0001', 'INVITATION_EMAIL_MISMATCH', 'another person''s id with a valid link for a different email is refused');
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE school_id = '00000000-0000-4000-8000-0000000e5a05'
    AND person_id <> '00000000-0000-4000-8000-0000000e5b05'),
  0, 'nobody but E''s own admin has a membership in E'
);
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-no-such-link', '00000000-0000-4000-8000-0000000e5b01')
$$, 'P0001', 'INVITATION_NOT_FOUND', 'an unknown link is refused');
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-ada-e-other', '00000000-0000-4000-8000-0000000e5bff')
$$, 'P0001', 'PERSON_NOT_FOUND', 'a person without a profile is refused');
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-ada-e-other', '00000000-0000-4000-8000-0000000e5b40')
$$, 'P0001', 'PERSON_NOT_FOUND', 'a student who has not joined is refused');

SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a06', '00000000-0000-4000-8000-0000000e5b06',
  'tutor', 'ada@example.invalid', 'si-ada-f', now() + interval '7 days'
);
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-ada-f', '00000000-0000-4000-8000-0000000e5b01')
$$, 'P0001', 'ACCOUNT_UNAVAILABLE', 'a switched-off agency cannot be joined');

INSERT INTO public.account_memberships (person_id, school_id, role, status, source, revoked_at)
VALUES ('00000000-0000-4000-8000-0000000e5b10', '00000000-0000-4000-8000-0000000e5a03', 'tutor', 'suspended', 'api', now());
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a03', '00000000-0000-4000-8000-0000000e5b03',
  'tutor', 'tess@example.invalid', 'si-tess-c', now() + interval '7 days'
);
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-tess-c', '00000000-0000-4000-8000-0000000e5b10')
$$, 'P0001', 'MEMBERSHIP_SUSPENDED', 'a suspended membership is not reopened by an invitation');

-- ---------------------------------------------------------------------------
-- 5. Expired, declined and revoked links.
-- ---------------------------------------------------------------------------
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a05', '00000000-0000-4000-8000-0000000e5b05',
  'tutor', 'ada@example.invalid', 'si-ada-e-exp', now() - interval '1 day'
);
SELECT is(
  public.accept_account_invitation_for_person('si-ada-e-exp', '00000000-0000-4000-8000-0000000e5b01') ->> 'status',
  'expired', 'an expired link reports expired'
);
SELECT is((SELECT status FROM public.account_invitations WHERE token_hash = 'si-ada-e-exp'), 'expired', 'the expiry is saved on the invitation');
SELECT is(
  (SELECT t.status FROM public.tutor_invites t JOIN public.account_invitations i ON i.tutor_invite_id = t.id WHERE i.token_hash = 'si-ada-e-exp'),
  'expired', 'the expiry is saved on the tutor listing row'
);

SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a05', '00000000-0000-4000-8000-0000000e5b05',
  'admin', 'ada@example.invalid', 'si-ada-e-dec', now() + interval '7 days'
);
SELECT public.decline_account_invitation('si-ada-e-dec');
SELECT is(
  public.accept_account_invitation_for_person('si-ada-e-dec', '00000000-0000-4000-8000-0000000e5b01') ->> 'status',
  'declined', 'a declined link reports declined'
);

SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a05', '00000000-0000-4000-8000-0000000e5b05',
  'tutor', 'ada@example.invalid', 'si-ada-e-rev-1', now() + interval '7 days'
);
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a05', '00000000-0000-4000-8000-0000000e5b05',
  'tutor', 'ada@example.invalid', 'si-ada-e-rev-2', now() + interval '7 days'
);
SELECT is(
  public.accept_account_invitation_for_person('si-ada-e-rev-1', '00000000-0000-4000-8000-0000000e5b01') ->> 'status',
  'revoked', 'a replaced link reports revoked'
);
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE school_id = '00000000-0000-4000-8000-0000000e5a05'
    AND person_id <> '00000000-0000-4000-8000-0000000e5b05'),
  0, 'expired, declined and revoked links created no membership in E'
);

-- ---------------------------------------------------------------------------
-- 6. One membership per person per account: Dana is a student of D.
-- ---------------------------------------------------------------------------
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a04', '00000000-0000-4000-8000-0000000e5b04',
  'tutor', 'dana@example.invalid', 'si-dana-d', now() + interval '7 days'
);
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-dana-d', '00000000-0000-4000-8000-0000000e5b30')
$$, 'P0001', 'INVITATION_ROLE_CONFLICT', 'a student of D cannot also be a tutor of D');
SELECT results_eq($$
  SELECT role, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b30' AND school_id = '00000000-0000-4000-8000-0000000e5a04'
$$, $$ VALUES ('learner'::text, 'active'::text) $$, 'the conflict left Dana a learner in D');
SELECT is((SELECT status FROM public.account_invitations WHERE token_hash = 'si-dana-d'), 'pending', 'the conflicting link stays pending');

SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a05', '00000000-0000-4000-8000-0000000e5b05',
  'tutor', 'dana@example.invalid', 'si-dana-e', now() + interval '7 days'
);
SELECT public.accept_account_invitation_for_person('si-dana-e', '00000000-0000-4000-8000-0000000e5b30');
SELECT results_eq($$
  SELECT school_id, role FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b30' AND status = 'active' ORDER BY school_id
$$, $$ VALUES
  ('00000000-0000-4000-8000-0000000e5a04'::uuid, 'learner'::text),
  ('00000000-0000-4000-8000-0000000e5a05'::uuid, 'tutor'::text)
$$, 'Dana is a student in D and a tutor in E');
SELECT results_eq($$
  SELECT role, onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b30'
$$, $$ VALUES ('student'::text, 'active'::text) $$, 'Dana''s profile is unchanged');

-- Staff of an account cannot be invited as a student of it.
SELECT throws_ok($$
  SELECT public.issue_account_invitation(
    '00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5b01',
    'student', 'tess@example.invalid', 'si-tess-student', now() + interval '7 days',
    '00000000-0000-4000-8000-0000000e5b10')
$$, 'P0001', 'INVITATION_ROLE_CONFLICT', 'a tutor of A cannot be invited as a student of A');

-- ---------------------------------------------------------------------------
-- 7. A joined student (Sam, student of A) and a second tutor (B).
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE si_import_sam AS
  SELECT public.import_roster_students(
    '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
    '[{"row": 1, "email": "sam@example.invalid", "programme_id": "00000000-0000-4000-8000-0000000e5d02"}]'::jsonb
  ) AS res;

SELECT is((SELECT res -> 0 ->> 'ok' FROM si_import_sam), 'true', 'importing a joined student of another account is accepted');
SELECT is((SELECT res -> 0 ->> 'needs_acceptance' FROM si_import_sam), 'true', 'the row reports needs_acceptance');
SELECT is((SELECT res -> 0 ->> 'created' FROM si_import_sam), 'false', 'no profile was created');
SELECT is((SELECT res -> 0 ->> 'pending' FROM si_import_sam), 'true', 'the class was staged');
SELECT ok((SELECT res -> 0 ->> 'first_name' FROM si_import_sam) IS NULL, 'the result does not carry the person''s first name');
SELECT ok((SELECT res -> 0 ->> 'last_name' FROM si_import_sam) IS NULL, 'the result does not carry the person''s last name');
SELECT is(
  (SELECT count(*)::int FROM public.student_centre_memberships WHERE student_id = '00000000-0000-4000-8000-0000000e5b20' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  0, 'no learner membership was created in B'
);
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b20' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  0, 'no account membership was created in B'
);
SELECT is(
  (SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id = '00000000-0000-4000-8000-0000000e5b20' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  1, 'B has one waiting class for Sam'
);
SELECT is(
  (SELECT count(*)::int FROM public.enrolments WHERE student_id = '00000000-0000-4000-8000-0000000e5b20' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  0, 'B has no enrolment for Sam yet'
);
SELECT is((SELECT onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b20'), 'active', 'Sam stays active after the import');

-- Inviting Sam from B works and never marks the profile invited.
SELECT lives_ok($$
  SELECT public.issue_account_invitation(
    '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
    'student', 'sam@example.invalid', 'si-sam-b', now() + interval '7 days',
    '00000000-0000-4000-8000-0000000e5b20')
$$, 'a second tutor can invite a joined student');
SELECT is((SELECT onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b20'), 'active', 'Sam stays active after the invitation');
SELECT throws_ok($$
  SELECT public.issue_account_invitation(
    '00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5b01',
    'student', 'sam@example.invalid', 'si-sam-a', now() + interval '7 days',
    '00000000-0000-4000-8000-0000000e5b20')
$$, 'P0001', 'STUDENT_ACTIVE', 'a student who is already a learner here is still refused');
SELECT throws_ok($$
  SELECT public.issue_account_invitation(
    '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
    'student', 'wrong@example.invalid', 'si-sam-wrong', now() + interval '7 days',
    '00000000-0000-4000-8000-0000000e5b20')
$$, 'P0001', 'INVITATION_EMAIL_MISMATCH', 'the invitation email must match the student');
SELECT throws_ok($$
  SELECT public.issue_account_invitation(
    '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
    'student', 'notyet@example.invalid', 'si-notyet-b', now() + interval '7 days',
    '00000000-0000-4000-8000-0000000e5b40')
$$, 'P0001', 'STUDENT_NOT_FOUND', 'a student of another account who has not joined cannot be invited');

-- A link for Sam is useless to someone else.
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-sam-b', '00000000-0000-4000-8000-0000000e5b30')
$$, 'P0001', 'INVITATION_EMAIL_MISMATCH', 'Dana cannot use Sam''s student link');

SELECT is(
  public.accept_account_invitation_for_person('si-sam-b', '00000000-0000-4000-8000-0000000e5b20') ->> 'status',
  'accepted', 'Sam accepts the invitation from B'
);
SELECT results_eq($$
  SELECT role, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b20' AND school_id = '00000000-0000-4000-8000-0000000e5a02'
$$, $$ VALUES ('learner'::text, 'active'::text) $$, 'Sam is a learner in B');
SELECT is(
  (SELECT count(*)::int FROM public.enrolments WHERE student_id = '00000000-0000-4000-8000-0000000e5b20' AND school_id = '00000000-0000-4000-8000-0000000e5a02' AND programme_id = '00000000-0000-4000-8000-0000000e5d02'),
  1, 'the waiting class became an enrolment in B'
);
SELECT is(
  (SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id = '00000000-0000-4000-8000-0000000e5b20'),
  0, 'nothing is left waiting'
);
SELECT is(
  (SELECT count(*)::int FROM public.enrolments WHERE student_id = '00000000-0000-4000-8000-0000000e5b20' AND school_id = '00000000-0000-4000-8000-0000000e5a01'),
  1, 'A''s enrolment for Sam is unchanged'
);
SELECT results_eq($$
  SELECT school_id, role, onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b20'
$$, $$ VALUES ('00000000-0000-4000-8000-0000000e5a01'::uuid, 'student'::text, 'active'::text) $$, 'Sam''s profile is unchanged and still active');
SELECT is(
  public.accept_account_invitation_for_person('si-sam-b', '00000000-0000-4000-8000-0000000e5b20') ->> 'status',
  'accepted', 'Sam answering the same link again is a success'
);
SELECT is(
  (SELECT count(*)::int FROM public.enrolments WHERE student_id = '00000000-0000-4000-8000-0000000e5b20' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  1, 'answering again adds no second enrolment'
);

-- A tutor of another account (Tara, tutor of C) is invited as a student by B.
CREATE TEMP TABLE si_import_tara AS
  SELECT public.import_roster_students(
    '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
    '[{"row": 1, "email": "tara@example.invalid"}]'::jsonb
  ) AS res;
SELECT is((SELECT res -> 0 ->> 'ok' FROM si_import_tara), 'true', 'a tutor profile of another agency is accepted by the import');
SELECT is((SELECT res -> 0 ->> 'needs_acceptance' FROM si_import_tara), 'true', 'a tutor profile needs to accept');
SELECT is(
  (SELECT count(*)::int FROM public.student_centre_memberships WHERE student_id = '00000000-0000-4000-8000-0000000e5b11'),
  0, 'the import gave the tutor no direct membership'
);
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
  'student', 'tara@example.invalid', 'si-tara-b', now() + interval '7 days',
  '00000000-0000-4000-8000-0000000e5b11'
);
SELECT public.accept_account_invitation_for_person('si-tara-b', '00000000-0000-4000-8000-0000000e5b11');
SELECT results_eq($$
  SELECT school_id, role FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b11' AND status = 'active' ORDER BY school_id
$$, $$ VALUES
  ('00000000-0000-4000-8000-0000000e5a02'::uuid, 'learner'::text),
  ('00000000-0000-4000-8000-0000000e5a03'::uuid, 'tutor'::text)
$$, 'Tara is a tutor in C and a student in B');
SELECT results_eq($$
  SELECT school_id, role, onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b11'
$$, $$ VALUES ('00000000-0000-4000-8000-0000000e5a03'::uuid, 'tutor'::text, 'active'::text) $$, 'Tara''s profile is unchanged');

-- Other import cases keep their old result.
CREATE TEMP TABLE si_import_other AS
  SELECT public.import_roster_students(
    '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
    '[
      {"row": 1, "email": "brand-new@example.invalid", "first_name": "Bo", "last_name": "New", "programme_id": "00000000-0000-4000-8000-0000000e5d03"},
      {"row": 2, "email": "admin-b@example.invalid"},
      {"row": 3, "email": "notyet@example.invalid"}
    ]'::jsonb
  ) AS res;
SELECT results_eq($$
  SELECT (res -> 0 ->> 'ok'), (res -> 0 ->> 'created'), (res -> 0 ->> 'pending'), (res -> 0 ->> 'onboarding_status'),
         (res -> 0 ->> 'first_name'), (res -> 0 ->> 'needs_acceptance') IS NULL
  FROM si_import_other
$$, $$ VALUES ('true'::text, 'true'::text, 'true'::text, 'not_invited'::text, 'Bo'::text, true) $$, 'a brand new email is created and staged as before');
SELECT is((SELECT res -> 1 ->> 'ok' FROM si_import_other), 'false', 'a staff member of this agency cannot be imported as its student');
SELECT results_eq($$
  SELECT (res -> 2 ->> 'ok'), (res -> 2 ->> 'needs_acceptance') IS NULL FROM si_import_other
$$, $$ VALUES ('true'::text, true) $$, 'a student of another account who has not joined is handled as before');
SELECT results_eq($$
  SELECT status, source FROM public.student_centre_memberships
  WHERE student_id = '00000000-0000-4000-8000-0000000e5b40' AND school_id = '00000000-0000-4000-8000-0000000e5a02'
$$, $$ VALUES ('active'::text, 'admin_import'::text) $$, 'a student who has not joined still gets the membership row as before');

-- ---------------------------------------------------------------------------
-- 8. Cancelling a waiting invitation leaves the person alone.
-- ---------------------------------------------------------------------------
SELECT public.import_roster_students(
  '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
  '[{"row": 1, "email": "dana@example.invalid", "programme_id": "00000000-0000-4000-8000-0000000e5d02"}]'::jsonb
);
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b02',
  'student', 'dana@example.invalid', 'si-dana-b', now() + interval '7 days',
  '00000000-0000-4000-8000-0000000e5b30'
);
SELECT is(
  (SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id = '00000000-0000-4000-8000-0000000e5b30' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  1, 'B has a waiting class for Dana'
);
CREATE TEMP TABLE si_cancel_dana AS
  SELECT public.cancel_student_invitation('00000000-0000-4000-8000-0000000e5a02', '00000000-0000-4000-8000-0000000e5b30') AS res;
SELECT results_eq($$
  SELECT res ->> 'found', res ->> 'cancelled', res ->> 'status' FROM si_cancel_dana
$$, $$ VALUES ('true'::text, 'true'::text, 'waiting'::text) $$, 'cancelling a waiting invitation reports waiting');
SELECT is((SELECT status FROM public.account_invitations WHERE token_hash = 'si-dana-b'), 'revoked', 'the invitation is revoked');
SELECT is(
  (SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id = '00000000-0000-4000-8000-0000000e5b30'),
  0, 'the waiting classes are gone'
);
SELECT is((SELECT onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b30'), 'active', 'Dana stays active after the cancel');
SELECT results_eq($$
  SELECT school_id, role, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b30' AND school_id = '00000000-0000-4000-8000-0000000e5a04'
$$, $$ VALUES ('00000000-0000-4000-8000-0000000e5a04'::uuid, 'learner'::text, 'active'::text) $$, 'Dana''s membership in D is untouched');
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b30' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  0, 'Dana never joined B'
);
SELECT results_eq($$
  SELECT public.cancel_student_invitation('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5b20') ->> 'status',
         public.cancel_student_invitation('00000000-0000-4000-8000-0000000e5a01', '00000000-0000-4000-8000-0000000e5b20') ->> 'cancelled'
$$, $$ VALUES ('active'::text, 'false'::text) $$, 'a student who is a member here is reported active and left alone');
SELECT is(
  public.cancel_student_invitation('00000000-0000-4000-8000-0000000e5a05', '00000000-0000-4000-8000-0000000e5b20') ->> 'found',
  'false', 'a person with no link to this account is not found');

-- ---------------------------------------------------------------------------
-- 9. Removal works per account.
-- ---------------------------------------------------------------------------
-- Ada: home A, tutor in B, admin in C.
CREATE TEMP TABLE si_remove_ada_b AS
  SELECT public.remove_user_from_school('00000000-0000-4000-8000-0000000e5b01', '00000000-0000-4000-8000-0000000e5a02') AS res;
SELECT is((SELECT res ->> 'found' FROM si_remove_ada_b), 'true', 'a tutor whose home is another account can be removed');
SELECT is((SELECT res ->> 'role' FROM si_remove_ada_b), 'tutor', 'the result names the role in this account');
SELECT is(
  (SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND school_id = '00000000-0000-4000-8000-0000000e5a02'),
  'revoked', 'B''s membership is revoked'
);
SELECT results_eq($$
  SELECT school_id, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND status = 'active' ORDER BY school_id
$$, $$ VALUES
  ('00000000-0000-4000-8000-0000000e5a01'::uuid, 'active'::text),
  ('00000000-0000-4000-8000-0000000e5a03'::uuid, 'active'::text)
$$, 'A and C stay active');
SELECT is(
  (SELECT school_id FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b01'),
  '00000000-0000-4000-8000-0000000e5a01'::uuid, 'Ada''s home is unchanged'
);

CREATE TEMP TABLE si_remove_ada_a AS
  SELECT public.remove_user_from_school('00000000-0000-4000-8000-0000000e5b01', '00000000-0000-4000-8000-0000000e5a01') AS res;
SELECT is((SELECT res ->> 'found' FROM si_remove_ada_a), 'true', 'removal from the home account is found');
SELECT is((SELECT res ->> 'remaining_school_id' FROM si_remove_ada_a), '00000000-0000-4000-8000-0000000e5a03', 'the result names the remaining account');
SELECT ok((SELECT school_id FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b01') IS NULL, 'the home is cleared');
SELECT results_eq($$
  SELECT school_id, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b01' AND status = 'active' ORDER BY school_id
$$, $$ VALUES ('00000000-0000-4000-8000-0000000e5a03'::uuid, 'active'::text) $$, 'only C is left active');
SELECT is(
  public.remove_user_from_school('00000000-0000-4000-8000-0000000e5b01', '00000000-0000-4000-8000-0000000e5a05') ->> 'found',
  'false', 'a person with no link to the account is not found'
);

-- Sam: home A, learner in B.
SELECT is(
  public.remove_user_from_school('00000000-0000-4000-8000-0000000e5b20', '00000000-0000-4000-8000-0000000e5a02') ->> 'found',
  'true', 'a learner whose home is another account can be removed'
);
SELECT results_eq($$
  SELECT school_id, status FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b20' ORDER BY school_id
$$, $$ VALUES
  ('00000000-0000-4000-8000-0000000e5a01'::uuid, 'active'::text),
  ('00000000-0000-4000-8000-0000000e5a02'::uuid, 'revoked'::text)
$$, 'Sam stays active in A and is revoked in B');
SELECT is((SELECT onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e5b20'), 'active', 'Sam stays active after the removal');

-- ---------------------------------------------------------------------------
-- 9b. A held record (not_sent) keeps a waiting person in the list and can
-- never be accepted. Dana (joined in D and E) is held by C.
-- ---------------------------------------------------------------------------
SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000e5a03', '00000000-0000-4000-8000-0000000e5b03',
  'student', 'dana@example.invalid', 'si-dana-c-held', now() + interval '7 days',
  '00000000-0000-4000-8000-0000000e5b30', '{"first_name": "Dana", "last_name": "Typed", "not_sent": true}'::jsonb
);
SELECT is(
  (SELECT status FROM public.account_invitations WHERE token_hash = 'si-dana-c-held'),
  'pending', 'the held record is a pending invitation for Dana in C'
);
SELECT throws_ok($$
  SELECT public.accept_account_invitation_for_person('si-dana-c-held', '00000000-0000-4000-8000-0000000e5b30')
$$, 'P0001', 'INVITATION_NOT_FOUND', 'a held record cannot be accepted, even by the right person');
SELECT is(
  (SELECT count(*)::int FROM public.account_memberships WHERE school_id = '00000000-0000-4000-8000-0000000e5a03' AND person_id = '00000000-0000-4000-8000-0000000e5b30'),
  0, 'the refused held record wrote no membership'
);
SELECT is(
  public.cancel_student_invitation('00000000-0000-4000-8000-0000000e5a03', '00000000-0000-4000-8000-0000000e5b30') ->> 'status',
  'waiting', 'removing a person who is only held reports waiting'
);
SELECT is(
  (SELECT status FROM public.account_invitations WHERE token_hash = 'si-dana-c-held'),
  'revoked', 'removing the person revokes the held record'
);

-- ---------------------------------------------------------------------------
-- 10. Nothing leaked between accounts.
-- ---------------------------------------------------------------------------
SELECT results_eq($$
  SELECT school_id, count(*)::int FROM public.enrolments
  WHERE student_id = '00000000-0000-4000-8000-0000000e5b20' GROUP BY school_id ORDER BY school_id
$$, $$ VALUES
  ('00000000-0000-4000-8000-0000000e5a01'::uuid, 1),
  ('00000000-0000-4000-8000-0000000e5a02'::uuid, 1)
$$, 'Sam has exactly one enrolment in each account');
SELECT is(
  (SELECT count(*)::int FROM public.pending_student_enrolments WHERE student_profile_id IN (
    '00000000-0000-4000-8000-0000000e5b20', '00000000-0000-4000-8000-0000000e5b30')),
  0, 'no waiting classes are left for Sam or Dana'
);
SELECT results_eq($$
  SELECT school_id, role FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000e5b30' ORDER BY school_id
$$, $$ VALUES
  ('00000000-0000-4000-8000-0000000e5a04'::uuid, 'learner'::text),
  ('00000000-0000-4000-8000-0000000e5a05'::uuid, 'tutor'::text)
$$, 'Dana has exactly her two memberships');
SELECT is(
  (SELECT count(*)::int FROM public.user_profiles WHERE onboarding_status = 'invited' AND supabase_auth_id IS NOT NULL),
  0, 'no joined profile was ever marked invited'
);

SELECT * FROM finish();
ROLLBACK;
