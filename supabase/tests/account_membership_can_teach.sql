-- Admin who also teaches (20 DM-01, D-30). Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(9);

INSERT INTO public.schools (id, name, slug, account_type)
VALUES
  ('00000000-0000-4000-8000-0000000c7a01', 'Can teach agency', 'can-teach-agency', 'centre'),
  ('00000000-0000-4000-8000-0000000c7a02', 'Can teach independent', 'can-teach-independent', 'independent');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email)
VALUES
  ('00000000-0000-4000-8000-0000000c7a10', '00000000-0000-4000-8000-0000000c7a11',
   '00000000-0000-4000-8000-0000000c7a01', 'admin', 'CAN-TEACH-ADMIN', 'Ada', 'Admin', 'can-teach-admin@example.invalid'),
  ('00000000-0000-4000-8000-0000000c7a20', '00000000-0000-4000-8000-0000000c7a21',
   '00000000-0000-4000-8000-0000000c7a01', 'tutor', 'CAN-TEACH-TUTOR', 'Tom', 'Tutor', 'can-teach-tutor@example.invalid'),
  ('00000000-0000-4000-8000-0000000c7a30', '00000000-0000-4000-8000-0000000c7a31',
   '00000000-0000-4000-8000-0000000c7a02', 'admin', 'CAN-TEACH-OWNER', 'Ivy', 'Owner', 'can-teach-owner@example.invalid'),
  ('00000000-0000-4000-8000-0000000c7a40', '00000000-0000-4000-8000-0000000c7a41',
   '00000000-0000-4000-8000-0000000c7a01', 'student', 'CAN-TEACH-STUDENT', 'Sam', 'Student', 'can-teach-student@example.invalid');
INSERT INTO public.account_memberships (person_id, school_id, role)
VALUES
  ('00000000-0000-4000-8000-0000000c7a10', '00000000-0000-4000-8000-0000000c7a01', 'admin'),
  ('00000000-0000-4000-8000-0000000c7a20', '00000000-0000-4000-8000-0000000c7a01', 'tutor'),
  ('00000000-0000-4000-8000-0000000c7a30', '00000000-0000-4000-8000-0000000c7a02', 'admin'),
  ('00000000-0000-4000-8000-0000000c7a40', '00000000-0000-4000-8000-0000000c7a01', 'learner')
ON CONFLICT (person_id, school_id) DO NOTHING;

SELECT has_column('public', 'account_memberships', 'can_teach', 'memberships have can_teach');
SELECT col_not_null('public', 'account_memberships', 'can_teach', 'can_teach is never null');
SELECT col_default_is('public', 'account_memberships', 'can_teach', 'false', 'can_teach defaults to false');

SELECT is((SELECT can_teach FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000c7a10' AND school_id = '00000000-0000-4000-8000-0000000c7a01'),
  false, 'an agency admin does not teach until they add themselves as a tutor');
SELECT is((SELECT can_teach FROM public.account_memberships
  WHERE person_id = '00000000-0000-4000-8000-0000000c7a30' AND school_id = '00000000-0000-4000-8000-0000000c7a02'),
  true, 'an independent tutor''s owner membership starts with can_teach on');

SELECT lives_ok($$
  UPDATE public.account_memberships SET can_teach = true
  WHERE person_id = '00000000-0000-4000-8000-0000000c7a10' AND school_id = '00000000-0000-4000-8000-0000000c7a01'
$$, 'an admin can be given can_teach');
SELECT throws_ok($$
  UPDATE public.account_memberships SET can_teach = true
  WHERE person_id = '00000000-0000-4000-8000-0000000c7a20' AND school_id = '00000000-0000-4000-8000-0000000c7a01'
$$, '23514', NULL, 'a tutor membership cannot have can_teach');
SELECT throws_ok($$
  UPDATE public.account_memberships SET can_teach = true
  WHERE person_id = '00000000-0000-4000-8000-0000000c7a40' AND school_id = '00000000-0000-4000-8000-0000000c7a01'
$$, '23514', NULL, 'a learner membership cannot have can_teach');
SELECT throws_ok($$
  UPDATE public.account_memberships SET role = 'tutor'
  WHERE person_id = '00000000-0000-4000-8000-0000000c7a30' AND school_id = '00000000-0000-4000-8000-0000000c7a02'
$$, '23514', NULL, 'an admin with can_teach cannot become a tutor row while the flag is on');

SELECT * FROM finish();
ROLLBACK;
