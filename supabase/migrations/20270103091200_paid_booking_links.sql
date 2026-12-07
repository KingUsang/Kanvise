-- Paid booking links (22 payments and booking). A priced booking page owns one "they pick after paying" offer, so
-- payment, receipt and choosing a time are the existing ones.
--
-- Rollback (deploy the previous API first, and turn priced pages off): recreate confirm_payment_order from
-- 20270103090200_payment_links.sql; DROP TRIGGER lesson_bookings_paid_page ON public.lesson_bookings;
-- DROP FUNCTION public.refuse_free_booking_on_paid_page(); ALTER TABLE public.booking_pages DROP COLUMN offer_id.

ALTER TABLE public.booking_pages ADD COLUMN offer_id uuid UNIQUE REFERENCES public.payment_offers(id);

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
REVOKE ALL ON FUNCTION public.refuse_free_booking_on_paid_page() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lesson_bookings_paid_page BEFORE INSERT ON public.lesson_bookings
  FOR EACH ROW EXECUTE FUNCTION public.refuse_free_booking_on_paid_page();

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
REVOKE ALL ON FUNCTION public.confirm_payment_order(text, text, bigint, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_payment_order(text, text, bigint, uuid, text, text) TO service_role;
