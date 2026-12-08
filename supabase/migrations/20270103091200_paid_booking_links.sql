-- Paid booking links (22 payments and booking). A priced booking page owns one "they pick after paying" offer, so
-- payment and receipt are the existing ones. On the page the visitor picks a time first: it is held while they pay and
-- booked by confirm_payment_order. If it is gone by then, they pick another with the existing booking page.
--
-- Rollback (deploy the previous API first, and turn priced pages off): recreate create_booked_lesson from
-- 20270103090800_booking_pages.sql and confirm_payment_order from 20270103090200_payment_links.sql;
-- DROP FUNCTION public.hold_booking_time(uuid, timestamptz), public.assert_bookable_time(uuid, uuid, integer, timestamptz, integer);
-- DROP TRIGGER lesson_bookings_paid_page ON public.lesson_bookings; DROP FUNCTION public.refuse_free_booking_on_paid_page();
-- ALTER TABLE public.payment_orders DROP COLUMN requested_start, DROP COLUMN held_until;
-- ALTER TABLE public.booking_pages DROP COLUMN offer_id.

ALTER TABLE public.booking_pages ADD COLUMN offer_id uuid UNIQUE REFERENCES public.payment_offers(id);

ALTER TABLE public.payment_orders ADD COLUMN requested_start timestamptz, ADD COLUMN held_until timestamptz;
CREATE INDEX payment_orders_held_idx ON public.payment_orders (offer_id, held_until) WHERE status = 'pending' AND held_until IS NOT NULL;

-- A priced page can never be booked for free, whatever calls book_free_lesson.
CREATE OR REPLACE FUNCTION public.refuse_free_booking_on_paid_page()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.booking_pages page WHERE page.id = NEW.page_id AND page.offer_id IS NOT NULL) THEN
    RAISE EXCEPTION 'PAYMENT_REQUIRED';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER lesson_bookings_paid_page BEFORE INSERT ON public.lesson_bookings
  FOR EACH ROW EXECUTE FUNCTION public.refuse_free_booking_on_paid_page();

-- The rules for a bookable time, in one place. The caller holds the tutor's booking lock.
CREATE OR REPLACE FUNCTION public.assert_bookable_time(
  p_school_id uuid, p_tutor_id uuid, p_duration integer, p_start timestamptz, p_extra_notice_minutes integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_settings public.booking_settings;
  v_end timestamptz := p_start + pg_catalog.make_interval(mins => p_duration);
  v_gap interval;
  v_local_start timestamp;
  v_local_end timestamp;
BEGIN
  SELECT * INTO v_settings FROM public.booking_settings WHERE school_id = p_school_id AND tutor_id = p_tutor_id;
  v_gap := pg_catalog.make_interval(mins => COALESCE(v_settings.buffer_minutes, 0));
  IF p_start < pg_catalog.now() + pg_catalog.make_interval(mins => COALESCE(v_settings.min_notice_minutes, 720) + p_extra_notice_minutes) THEN RAISE EXCEPTION 'TOO_SOON'; END IF;
  IF p_start > pg_catalog.now() + pg_catalog.make_interval(days => COALESCE(v_settings.horizon_days, 30)) THEN RAISE EXCEPTION 'TOO_FAR'; END IF;

  -- The whole lesson must sit inside one of the tutor's weekly windows, on one day.
  v_local_start := p_start AT TIME ZONE COALESCE(v_settings.timezone, 'Africa/Lagos');
  v_local_end := v_end AT TIME ZONE COALESCE(v_settings.timezone, 'Africa/Lagos');
  IF v_local_start::date <> v_local_end::date OR NOT EXISTS (
    SELECT 1 FROM public.tutor_availability a
    WHERE a.school_id = p_school_id AND a.tutor_id = p_tutor_id
      AND a.weekday = pg_catalog.date_part('dow', v_local_start)::smallint
      AND a.start_local <= v_local_start::time AND a.end_local >= v_local_end::time
  ) THEN RAISE EXCEPTION 'OUTSIDE_HOURS'; END IF;

  -- No other lesson of this tutor within the lesson plus the gap.
  IF EXISTS (
    SELECT 1 FROM public.live_classes lc
    WHERE lc.school_id = p_school_id AND lc.tutor_id = p_tutor_id AND lc.status IN ('scheduled', 'live')
      AND lc.scheduled_at < v_end + v_gap
      AND lc.scheduled_at + pg_catalog.make_interval(mins => lc.duration_minutes) > p_start - v_gap
  ) THEN RAISE EXCEPTION 'SLOT_TAKEN'; END IF;

  -- Nor a time someone else is paying for right now.
  IF EXISTS (
    SELECT 1 FROM public.payment_orders held
    JOIN public.payment_offers offer ON offer.id = held.offer_id
    WHERE held.school_id = p_school_id AND offer.tutor_id = p_tutor_id AND held.status = 'pending'
      AND held.held_until > pg_catalog.now()
      AND held.requested_start < v_end + v_gap
      AND held.requested_start + pg_catalog.make_interval(mins => offer.duration_minutes) > p_start - v_gap
  ) THEN RAISE EXCEPTION 'SLOT_TAKEN'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_booked_lesson(
  p_school_id uuid, p_tutor_id uuid, p_title text, p_duration integer, p_start timestamptz,
  p_student_id uuid, p_actor_id uuid, p_payment_id uuid, p_reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_settings public.booking_settings;
  v_zone text;
  v_local_start timestamp;
  v_course_id uuid;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_settings FROM public.booking_settings WHERE school_id = p_school_id AND tutor_id = p_tutor_id;
  v_zone := COALESCE(v_settings.timezone, 'Africa/Lagos');

  -- One booking at a time per tutor, so two people cannot take the same time.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('book:' || p_tutor_id::text, 0));

  PERFORM public.assert_bookable_time(p_school_id, p_tutor_id, p_duration, p_start, 0);
  v_local_start := p_start AT TIME ZONE v_zone;

  INSERT INTO public.courses (school_id, kind, name, slug, is_published, price, created_by)
  VALUES (p_school_id, 'lesson_only', p_title, 'one-off-' || pg_catalog.replace(gen_random_uuid()::text, '-', ''), false, 0, p_actor_id)
  RETURNING id INTO v_course_id;
  INSERT INTO public.tutor_course_assignments (school_id, tutor_id, course_id, assigned_by)
  VALUES (p_school_id, p_tutor_id, v_course_id, p_actor_id);
  IF p_payment_id IS NULL THEN
    INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source, granted_by, imported_at)
    VALUES (p_school_id, p_student_id, v_course_id, NULL, 'admin_import', p_actor_id, pg_catalog.now());
  ELSE
    INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source)
    VALUES (p_school_id, p_student_id, v_course_id, p_payment_id, 'payment');
  END IF;

  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (p_school_id, v_course_id, p_tutor_id, p_title, p_start, p_duration, 'scheduled', p_actor_id,
     'enrolled_learners', v_zone, v_local_start::date, false, true)
  RETURNING id INTO v_lesson_id;

  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  VALUES (p_school_id, v_lesson_id, p_student_id, p_actor_id);
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (p_school_id, v_lesson_id, 'created', NULL, p_student_id,
          pg_catalog.jsonb_build_object('one_off', true, 'reason', p_reason));
  PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', p_school_id, v_lesson_id, p_student_id, NULL);

  RETURN v_lesson_id;
EXCEPTION WHEN exclusion_violation THEN
  RAISE EXCEPTION 'SLOT_TAKEN';
END;
$$;

-- Keeps the chosen time for 20 minutes while the payer is on the payment page.
CREATE OR REPLACE FUNCTION public.hold_booking_time(p_order_id uuid, p_start timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.payment_orders;
  v_offer public.payment_offers;
BEGIN
  SELECT * INTO v_order FROM public.payment_orders WHERE id = p_order_id AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  SELECT * INTO v_offer FROM public.payment_offers WHERE id = v_order.offer_id;
  IF NOT FOUND OR v_offer.booking <> 'payer_picks' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('book:' || v_offer.tutor_id::text, 0));

  -- Someone starting again does not collide with their own earlier try.
  UPDATE public.payment_orders SET held_until = pg_catalog.now()
  WHERE id IN (
    SELECT id FROM public.payment_orders
    WHERE offer_id = v_order.offer_id AND id <> v_order.id AND status = 'pending' AND held_until > pg_catalog.now()
      AND pg_catalog.lower(payer_email) = pg_catalog.lower(v_order.payer_email)
    FOR UPDATE SKIP LOCKED
  );

  -- The extra notice keeps the time bookable when the payment lands a few minutes from now.
  PERFORM public.assert_bookable_time(v_order.school_id, v_offer.tutor_id, v_offer.duration_minutes, p_start, 20);
  UPDATE public.payment_orders
  SET requested_start = p_start, held_until = pg_catalog.now() + interval '20 minutes', updated_at = pg_catalog.now()
  WHERE id = v_order.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_payment_order(
  p_reference text,
  p_transaction_id text,
  p_requested_kobo bigint,
  p_student_id uuid,
  p_authorization_code text,
  p_card_last4 text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_offer public.payment_offers%ROWTYPE;
  v_course public.courses%ROWTYPE;
  v_lesson public.live_classes%ROWTYPE;
  v_course_id uuid;
  v_lesson_id uuid;
  v_payment_id uuid;
  v_taken integer;
  v_already_enrolled boolean := false;
  v_booking_status text := 'not_needed';
  v_booked jsonb;
BEGIN
  SELECT * INTO v_order FROM public.payment_orders WHERE reference = p_reference FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ORDER_NOT_FOUND'; END IF;

  IF v_order.status IN ('successful', 'no_seat', 'duplicate_payment', 'needs_review') THEN
    RETURN pg_catalog.jsonb_build_object(
      'outcome', CASE WHEN v_order.status = 'successful' THEN 'already_processed' ELSE v_order.status END,
      'order_id', v_order.id, 'student_id', v_order.student_id, 'payment_id', v_order.payment_id,
      'lesson_id', v_order.lesson_id, 'booking_status', v_order.booking_status
    );
  END IF;

  -- The amount Paystack was asked to charge must be the amount on the order.
  IF p_requested_kobo IS DISTINCT FROM v_order.amount_kobo THEN
    UPDATE public.payment_orders SET status = 'needs_review', paystack_transaction_id = p_transaction_id, updated_at = pg_catalog.now()
    WHERE id = v_order.id;
    RETURN pg_catalog.jsonb_build_object('outcome', 'needs_review', 'order_id', v_order.id);
  END IF;

  SELECT * INTO v_offer FROM public.payment_offers WHERE id = v_order.offer_id FOR SHARE;

  -- The same payer paying twice for the same link: keep the first, flag the second for a manual refund.
  IF EXISTS (
    SELECT 1 FROM public.payment_orders other
    WHERE other.offer_id = v_order.offer_id AND other.id <> v_order.id AND other.status = 'successful'
      AND pg_catalog.lower(other.payer_email) = pg_catalog.lower(v_order.payer_email)
      -- A booking link is bought again for each lesson: only a second payment while the first still has no time is one too many.
      AND (other.booking_status = 'awaiting' OR NOT EXISTS (SELECT 1 FROM public.booking_pages page WHERE page.offer_id = v_order.offer_id))
  ) THEN
    UPDATE public.payment_orders
    SET status = 'duplicate_payment', paid_at = pg_catalog.now(), paystack_transaction_id = p_transaction_id, updated_at = pg_catalog.now()
    WHERE id = v_order.id;
    RETURN pg_catalog.jsonb_build_object('outcome', 'duplicate_payment', 'order_id', v_order.id);
  END IF;

  IF v_offer.target = 'course' THEN
    v_course_id := v_offer.course_id;
  ELSIF v_offer.lesson_id IS NOT NULL THEN
    SELECT * INTO v_lesson FROM public.live_classes WHERE id = v_offer.lesson_id AND school_id = v_order.school_id;
    v_lesson_id := v_lesson.id;
    v_course_id := v_lesson.course_id;
  END IF;

  IF v_course_id IS NOT NULL THEN
    -- Lock the course so two payers cannot both take the last seat.
    SELECT * INTO v_course FROM public.courses WHERE id = v_course_id AND school_id = v_order.school_id FOR UPDATE;
    v_already_enrolled := EXISTS (
      SELECT 1 FROM public.enrolments WHERE school_id = v_order.school_id AND course_id = v_course_id AND student_id = p_student_id
    );
    IF v_course.seat_limit IS NOT NULL AND NOT v_already_enrolled THEN
      SELECT pg_catalog.count(DISTINCT student_id) INTO v_taken
      FROM public.enrolments WHERE school_id = v_order.school_id AND course_id = v_course_id;
      IF v_taken >= v_course.seat_limit THEN
        UPDATE public.payment_orders
        SET status = 'no_seat', paid_at = pg_catalog.now(), paystack_transaction_id = p_transaction_id, updated_at = pg_catalog.now()
        WHERE id = v_order.id;
        RETURN pg_catalog.jsonb_build_object('outcome', 'no_seat', 'order_id', v_order.id);
      END IF;
    END IF;
  END IF;

  -- The payer is now a learner of this account.
  INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
  VALUES (p_student_id, v_order.school_id, 'active', 'enrolment')
  ON CONFLICT (student_id, school_id) DO UPDATE
    SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now()
    WHERE public.student_centre_memberships.status <> 'active';

  INSERT INTO public.payments
    (school_id, student_id, course_id, amount, kanvise_fee, centre_amount, currency,
     paystack_reference, paystack_transaction_id, status, paid_at)
  VALUES
    (v_order.school_id, p_student_id, v_course_id,
     v_order.amount_kobo / 100.0, 0, v_order.amount_kobo / 100.0, 'NGN',
     v_order.reference, p_transaction_id, 'successful', pg_catalog.now())
  RETURNING id INTO v_payment_id;

  IF v_course_id IS NOT NULL AND NOT v_already_enrolled THEN
    INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source)
    VALUES (v_order.school_id, p_student_id, v_course_id, v_payment_id, 'payment');
  END IF;

  IF v_lesson_id IS NOT NULL THEN
    INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
    VALUES (v_order.school_id, v_lesson_id, p_student_id, v_offer.created_by)
    ON CONFLICT (lesson_id, student_id) DO UPDATE SET removed_at = NULL;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
    VALUES (v_order.school_id, v_lesson_id, 'students_changed', NULL, p_student_id,
            pg_catalog.jsonb_build_object('reason', 'payment'));
    PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', v_order.school_id, v_lesson_id, p_student_id, NULL);
  END IF;

  IF v_offer.booking = 'payer_picks' THEN v_booking_status := 'awaiting'; END IF;

  UPDATE public.payment_orders
  SET status = 'successful', paid_at = pg_catalog.now(), paystack_transaction_id = p_transaction_id,
      student_id = p_student_id, payment_id = v_payment_id, lesson_id = v_lesson_id,
      booking_status = v_booking_status, authorization_code = p_authorization_code,
      card_last4 = p_card_last4, updated_at = pg_catalog.now()
  WHERE id = v_order.id;

  -- They chose a time before paying: book it now. If it has gone meanwhile, the payment stands and they pick another.
  IF v_offer.booking = 'payer_picks' AND v_order.requested_start IS NOT NULL THEN
    BEGIN
      v_booked := public.book_paid_lesson(v_order.id, v_order.requested_start);
      v_lesson_id := (v_booked ->> 'lesson_id')::uuid;
      v_booking_status := 'booked';
    EXCEPTION WHEN raise_exception THEN
      v_booking_status := 'awaiting';
    END;
  END IF;

  -- Receipt, tutor notification and invitation are sent by a job, so a failure there never undoes the payment.
  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('payment_order_confirmed', 'payment_order_confirmed:' || v_order.id::text,
          pg_catalog.jsonb_build_object('orderId', v_order.id, 'schoolId', v_order.school_id))
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN pg_catalog.jsonb_build_object(
    'outcome', 'confirmed', 'order_id', v_order.id, 'student_id', p_student_id, 'payment_id', v_payment_id,
    'lesson_id', v_lesson_id, 'booking_status', v_booking_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refuse_free_booking_on_paid_page() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.assert_bookable_time(uuid, uuid, integer, timestamptz, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.create_booked_lesson(uuid, uuid, text, integer, timestamptz, uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.hold_booking_time(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hold_booking_time(uuid, timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.confirm_payment_order(text, text, bigint, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_payment_order(text, text, bigint, uuid, text, text) TO service_role;
