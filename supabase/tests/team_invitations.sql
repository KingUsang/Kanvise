-- Tutors and team (19): admin invitations, declined status, staff membership
-- sync. Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(8);

INSERT INTO public.schools (id, name, slug, account_type)
VALUES ('00000000-0000-4000-8000-0000000d7a01', 'Team agency', 'team-agency', 'centre');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email)
VALUES
  ('00000000-0000-4000-8000-0000000d7a10', '00000000-0000-4000-8000-0000000d7a11',
   '00000000-0000-4000-8000-0000000d7a01', 'admin', 'TEAM-ADMIN', 'Ada', 'Admin', 'team-admin@example.invalid'),
  ('00000000-0000-4000-8000-0000000d7a20', '00000000-0000-4000-8000-0000000d7a21',
   '00000000-0000-4000-8000-0000000d7a01', 'tutor', 'TEAM-TUTOR', 'Tom', 'Tutor', 'team-tutor@example.invalid');

SELECT is(
  (SELECT status FROM public.account_memberships
   WHERE person_id = '00000000-0000-4000-8000-0000000d7a20' AND school_id = '00000000-0000-4000-8000-0000000d7a01'),
  'active',
  'a new tutor profile gets an active membership'
);

SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000d7a01', '00000000-0000-4000-8000-0000000d7a10',
  'admin', 'new-admin@example.invalid', 'team-hash-1', now() + interval '7 days'
);
SELECT is(
  (SELECT role FROM public.account_invitations WHERE token_hash = 'team-hash-1'),
  'admin',
  'an admin invitation can be issued'
);
SELECT is(
  (SELECT count(*)::int FROM public.tutor_invites WHERE email = 'new-admin@example.invalid'),
  0,
  'an admin invitation writes no tutor_invites row'
);

SELECT is(public.decline_account_invitation('team-hash-1'), 'declined', 'a pending invitation can be declined');
SELECT is(public.decline_account_invitation('team-hash-1'), 'declined', 'declining again reports the same status');

SELECT public.issue_account_invitation(
  '00000000-0000-4000-8000-0000000d7a01', '00000000-0000-4000-8000-0000000d7a10',
  'tutor', 'new-tutor@example.invalid', 'team-hash-2', now() + interval '7 days'
);
SELECT is(public.decline_account_invitation('team-hash-2'), 'declined', 'a tutor invitation can be declined');
SELECT is(
  (SELECT status FROM public.tutor_invites WHERE email = 'new-tutor@example.invalid'),
  'revoked',
  'declining closes the tutor listing row'
);

SELECT public.remove_user_from_school('00000000-0000-4000-8000-0000000d7a20', '00000000-0000-4000-8000-0000000d7a01');
SELECT is(
  (SELECT status FROM public.account_memberships
   WHERE person_id = '00000000-0000-4000-8000-0000000d7a20' AND school_id = '00000000-0000-4000-8000-0000000d7a01'),
  'revoked',
  'removing a tutor revokes the membership'
);

SELECT * FROM finish();
ROLLBACK;
