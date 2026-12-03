-- Create another account (01 SH-07, 02 ONB-12). Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(7);

INSERT INTO public.schools (id, name, slug, account_type)
VALUES ('00000000-0000-4000-8000-0000000e7a01', 'First agency', 'first-agency-e7', 'centre');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email)
VALUES
  ('00000000-0000-4000-8000-0000000e7a10', '00000000-0000-4000-8000-0000000e7a11',
   '00000000-0000-4000-8000-0000000e7a01', 'admin', 'ANOTHER-ADMIN', 'Ada', 'Admin', 'another-admin@example.invalid'),
  ('00000000-0000-4000-8000-0000000e7a40', '00000000-0000-4000-8000-0000000e7a41',
   '00000000-0000-4000-8000-0000000e7a01', 'student', 'ANOTHER-STUDENT', 'Sam', 'Student', 'another-student@example.invalid');

SELECT public.create_additional_account(
  '00000000-0000-4000-8000-0000000e7a10', 'Ada Admin', 'independent', 'ada-admin-e7',
  '{"teaching_mode":"solo","audience":"adults","subjects":["Physics"],"has_students":true,"used_defaults":false}'::jsonb
);

SELECT is(
  (SELECT account_type FROM public.schools WHERE slug = 'ada-admin-e7'), 'independent', 'the new account is created');
SELECT is(
  (SELECT role FROM public.account_memberships m JOIN public.schools s ON s.id = m.school_id
   WHERE s.slug = 'ada-admin-e7' AND m.person_id = '00000000-0000-4000-8000-0000000e7a10'), 'admin', 'the person owns it as admin');
SELECT is(
  (SELECT can_teach FROM public.account_memberships m JOIN public.schools s ON s.id = m.school_id
   WHERE s.slug = 'ada-admin-e7' AND m.person_id = '00000000-0000-4000-8000-0000000e7a10'), true, 'the owner of an independent account teaches');
SELECT is(
  (SELECT subjects FROM public.account_onboarding_answers a JOIN public.schools s ON s.id = a.school_id WHERE s.slug = 'ada-admin-e7'),
  ARRAY['Physics'], 'the answers are saved with the account');
SELECT is(
  (SELECT school_id FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000e7a10'),
  '00000000-0000-4000-8000-0000000e7a01'::uuid, 'the first account is untouched');
SELECT throws_ok(
  $$SELECT public.create_additional_account('00000000-0000-4000-8000-0000000e7a40', 'Nope', 'independent', 'nope-e7', '{}'::jsonb)$$,
  'PERSON_NOT_ELIGIBLE', 'a student cannot create an account');
SELECT throws_ok(
  $$SELECT public.create_additional_account('00000000-0000-4000-8000-0000000e7a10', 'Bad', 'team', 'bad-e7', '{}'::jsonb)$$,
  'INVALID_ACCOUNT_TYPE', 'the account type must be independent or centre');

SELECT * FROM finish();
ROLLBACK;
