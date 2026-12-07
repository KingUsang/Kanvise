-- Paid booking links (20270103091200_paid_booking_links.sql): no free booking on a priced page, and paying again for
-- the next lesson. Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(4);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000dd001', 'Paid A', 'pd-a', 'centre');
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000dd101', '00000000-0000-4000-8000-0000000dd201', '00000000-0000-4000-8000-0000000dd001', 'admin',   'PD-ADA', 'Ada', 'Admin', 'pd-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000dd110', NULL,                                   '00000000-0000-4000-8000-0000000dd001', 'student', 'PD-SUE', 'Sue', 'Obi',   NULL);

INSERT INTO public.payment_offers (id, school_id, created_by, tutor_id, target, title, price_minor, price_currency, booking, booking_source, duration_minutes, token_hash)
VALUES ('00000000-0000-4000-8000-0000000dd301', '00000000-0000-4000-8000-0000000dd001', '00000000-0000-4000-8000-0000000dd101', '00000000-0000-4000-8000-0000000dd101',
  'lesson', 'Maths', 500000, 'NGN', 'payer_picks', 'kanvise', 60, repeat('d', 64));
INSERT INTO public.booking_pages (id, school_id, tutor_id, slug, title, duration_minutes, created_by, offer_id)
VALUES ('00000000-0000-4000-8000-0000000dd401', '00000000-0000-4000-8000-0000000dd001', '00000000-0000-4000-8000-0000000dd101',
  'paid-maths', 'Maths', 60, '00000000-0000-4000-8000-0000000dd101', '00000000-0000-4000-8000-0000000dd301');

SELECT throws_ok($$ INSERT INTO public.lesson_bookings (id, school_id, page_id, student_id, booker_name, booker_email, manage_token_hash)
  VALUES (gen_random_uuid(), '00000000-0000-4000-8000-0000000dd001', '00000000-0000-4000-8000-0000000dd401',
    '00000000-0000-4000-8000-0000000dd110', 'Sue', 'sue@example.invalid', repeat('e', 64)) $$, 'P0001', 'PAYMENT_REQUIRED', 'a priced page cannot be booked for free');

CREATE FUNCTION pg_temp.pay(n integer) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.payment_orders (school_id, offer_id, payer_name, payer_email, price_minor, price_currency, fx_rate, amount_kobo, rate_locked_until, reference, idempotency_key)
  VALUES ('00000000-0000-4000-8000-0000000dd001', '00000000-0000-4000-8000-0000000dd301', 'Sue', 'sue@example.invalid',
    500000, 'NGN', 1, 500000, now() + interval '1 hour', 'pd-ref-' || n, gen_random_uuid());
  RETURN public.confirm_payment_order('pd-ref-' || n, 'tx-' || n, 500000, '00000000-0000-4000-8000-0000000dd110', NULL, NULL) ->> 'outcome';
END $$;

SELECT is(pg_temp.pay(1), 'confirmed', 'the first payment goes through');
SELECT is(pg_temp.pay(2), 'duplicate_payment', 'paying again before picking a time is flagged');
UPDATE public.payment_orders SET booking_status = 'booked' WHERE reference = 'pd-ref-1';
SELECT is(pg_temp.pay(3), 'confirmed', 'once it has a time, they can buy the next lesson');

SELECT * FROM finish();
ROLLBACK;
