-- Onboarding tour progress (23 onboarding tour). Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(5);

SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid = 'public.onboarding_tour_state'::regclass), 'onboarding_tour_state has RLS on');
SELECT ok(NOT has_table_privilege('authenticated', 'public.onboarding_tour_state', 'SELECT,INSERT,UPDATE,DELETE'), 'authenticated has no access');
SELECT ok(NOT has_table_privilege('anon', 'public.onboarding_tour_state', 'SELECT,INSERT,UPDATE,DELETE'), 'anon has no access');
SELECT ok(has_table_privilege('service_role', 'public.onboarding_tour_state', 'SELECT,INSERT,UPDATE'), 'service_role can read and write');
SELECT col_is_pk('public', 'onboarding_tour_state', ARRAY['school_id', 'person_id'], 'one row per person per account');

SELECT * FROM finish();
ROLLBACK;
