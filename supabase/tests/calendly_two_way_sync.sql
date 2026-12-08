-- Calendly sync (20270103091300): a booking made on Calendly becomes one lesson. Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(4);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000cc001', 'Cal A', 'cal-a', 'centre');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000cc101', '00000000-0000-4000-8000-0000000cc201', '00000000-0000-4000-8000-0000000cc001', 'tutor', 'CAL-TESS', 'Tess', 'Tutor', 'cal-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000cc110', NULL,                                   '00000000-0000-4000-8000-0000000cc001', 'student', 'CAL-SUE', 'Sue', 'Obi', 'cal-sue@example.invalid');
INSERT INTO public.account_memberships (school_id, person_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc101', 'tutor', 'active')
  ON CONFLICT DO NOTHING;

CREATE FUNCTION pg_temp.book(student uuid) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.book_calendly_lesson('00000000-0000-4000-8000-0000000cc001', '00000000-0000-4000-8000-0000000cc101', student,
    'Trial', date_trunc('hour', now()) + interval '3 days', 30, 'https://api.calendly.com/scheduled_events/one')
$$;

SELECT lives_ok($$ SELECT pg_temp.book('00000000-0000-4000-8000-0000000cc110') $$, 'a Calendly booking becomes a lesson');
SELECT is((SELECT source FROM public.calendly_blocks WHERE event_uri = 'https://api.calendly.com/scheduled_events/one'), 'calendly', 'it is remembered as theirs');
SELECT is(pg_temp.book('00000000-0000-4000-8000-0000000cc110') ->> 'already', 'true', 'the same event twice is one lesson');
SELECT is((SELECT count(*)::int FROM public.live_classes WHERE school_id = '00000000-0000-4000-8000-0000000cc001'), 1, 'only one lesson exists');

SELECT * FROM finish();
ROLLBACK;
