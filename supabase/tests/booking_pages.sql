-- Free booking links (20270103090800_booking_pages.sql): booking, double booking, the per-email cap,
-- cancelling and picking again, and who may call the functions. Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(16);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000bb001', 'Booking A', 'bk-a', 'centre');

INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000bb101', '00000000-0000-4000-8000-0000000bb201', '00000000-0000-4000-8000-0000000bb001', 'tutor',   'BK-TESS', 'Tess', 'Tutor',   'bk-tess@example.invalid'),
  ('00000000-0000-4000-8000-0000000bb110', NULL,                                   '00000000-0000-4000-8000-0000000bb001', 'student', 'BK-ADA',  'Ada',  'Obi',     NULL);
INSERT INTO public.student_centre_memberships (student_id, school_id, source) VALUES
  ('00000000-0000-4000-8000-0000000bb110', '00000000-0000-4000-8000-0000000bb001', 'manual');

INSERT INTO public.booking_settings (school_id, tutor_id, timezone, hours_are_default) VALUES
  ('00000000-0000-4000-8000-0000000bb001', '00000000-0000-4000-8000-0000000bb101', 'UTC', true);
INSERT INTO public.tutor_availability (school_id, tutor_id, weekday, start_local, end_local)
SELECT '00000000-0000-4000-8000-0000000bb001', '00000000-0000-4000-8000-0000000bb101', d, '09:00', '18:00' FROM generate_series(0, 6) d;

INSERT INTO public.booking_pages (id, school_id, tutor_id, slug, title, duration_minutes, created_by) VALUES
  ('00000000-0000-4000-8000-0000000bb301', '00000000-0000-4000-8000-0000000bb001', '00000000-0000-4000-8000-0000000bb101', 'bk-tess', 'Trial lesson', 60, '00000000-0000-4000-8000-0000000bb101');

-- d days from today at hour h, UTC.
CREATE FUNCTION pg_temp.fut(d integer, h integer) RETURNS timestamptz LANGUAGE sql AS
  $$ SELECT (date_trunc('day', now() AT TIME ZONE 'UTC') + d * interval '1 day' + h * interval '1 hour') AT TIME ZONE 'UTC' $$;
CREATE FUNCTION pg_temp.book(b integer, s timestamptz) RETURNS jsonb LANGUAGE sql AS
  $$ SELECT public.book_free_lesson(('00000000-0000-4000-8000-0000000bb40' || b)::uuid, '00000000-0000-4000-8000-0000000bb301',
       '00000000-0000-4000-8000-0000000bb110', 'Ada Obi', 'Ada@example.invalid', 'bk-hash-' || b, s) $$;

SELECT lives_ok($$ SELECT pg_temp.book(1, pg_temp.fut(3, 10)) $$, 'a free time can be booked');
SELECT results_eq($$ SELECT lc.status::text, lc.title, lc.duration_minutes FROM public.lesson_bookings b JOIN public.live_classes lc ON lc.id = b.lesson_id
  WHERE b.id = '00000000-0000-4000-8000-0000000bb401' $$, $$ VALUES ('scheduled'::text, 'Trial lesson'::text, 60) $$, 'it is a scheduled lesson');
SELECT is((SELECT booker_email FROM public.lesson_bookings WHERE id = '00000000-0000-4000-8000-0000000bb401'), 'ada@example.invalid', 'the email is stored in lower case');
SELECT is((SELECT count(*)::integer FROM public.durable_jobs WHERE job_type = 'free_booking_confirmed' AND payload ->> 'bookingId' = '00000000-0000-4000-8000-0000000bb401'), 1, 'the emails are queued');

SELECT throws_ok($$ SELECT pg_temp.book(2, pg_temp.fut(3, 10)) $$, 'P0001', 'SLOT_TAKEN', 'the same time cannot be taken twice');
SELECT throws_ok($$ SELECT pg_temp.book(2, pg_temp.fut(3, 20)) $$, 'P0001', 'OUTSIDE_HOURS', 'a time outside the hours is refused');
SELECT throws_ok($$ SELECT pg_temp.book(2, now() + interval '1 hour') $$, 'P0001', 'TOO_SOON', 'short notice is refused');
SELECT lives_ok($$ SELECT pg_temp.book(2, pg_temp.fut(4, 10)) $$, 'a second booking by the same email is allowed');
SELECT throws_ok($$ SELECT pg_temp.book(3, pg_temp.fut(5, 10)) $$, 'P0001', 'TOO_MANY', 'a third upcoming booking is refused');

SELECT lives_ok($$ SELECT public.cancel_free_booking('00000000-0000-4000-8000-0000000bb401') $$, 'the booker can cancel');
SELECT results_eq($$ SELECT status, lesson_id IS NULL FROM public.lesson_bookings WHERE id = '00000000-0000-4000-8000-0000000bb401' $$,
  $$ VALUES ('awaiting'::text, true) $$, 'the booking waits for a new time');

UPDATE public.booking_pages SET active = false WHERE id = '00000000-0000-4000-8000-0000000bb301';
SELECT throws_ok($$ SELECT pg_temp.book(4, pg_temp.fut(6, 10)) $$, 'P0001', 'BOOKING_NOT_FOUND', 'a turned-off link takes no new bookings');
SELECT lives_ok($$ SELECT pg_temp.book(1, pg_temp.fut(3, 14)) $$, 'but a cancelled booking can pick again');
SELECT throws_ok($$ SELECT pg_temp.book(1, pg_temp.fut(3, 16)) $$, 'P0001', 'ALREADY_BOOKED', 'and only once');

SELECT ok(NOT has_function_privilege('anon', 'public.book_free_lesson(uuid,uuid,uuid,text,text,text,timestamptz)', 'EXECUTE'), 'visitors cannot call the booking function directly');
SELECT ok(NOT has_function_privilege('service_role', 'public.create_booked_lesson(uuid,uuid,text,integer,timestamptz,uuid,uuid,uuid,text)', 'EXECUTE'), 'the inner function is not callable from the API');

SELECT * FROM finish();
ROLLBACK;
