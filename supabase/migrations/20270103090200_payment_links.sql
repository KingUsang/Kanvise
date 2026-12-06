-- Payment links: tutors price a lesson or course in the currency their student
-- thinks in, share a link, and the payer checks out with no account.
-- Paystack only charges NGN to this account (a live test rejected GBP and USD with
-- `unsupported_currency`), so the order stores the price the tutor set AND the
-- naira amount that was charged, with the rate used. The tutor is paid in naira.
--
--   public.payment_offers     one shareable link (a lesson or a course)
--   public.payment_orders     one checkout attempt by one payer
--   public.fx_rates           the cached exchange rate to NGN, refreshed daily
--   public.courses.seat_limit (added in 20270103090100)
--   public.confirm_payment_order  the ONE idempotent confirmation (called by the webhook
--                                 job, the return page and reconciliation)
--
-- Tokens are never stored: only the sha256 of a 32-byte random token (like
-- account_invitations). No Kanvise fee is taken (transaction_charge 0); the payer
-- pays Paystack's card fee on top ("Pass fees to customers" in the Paystack dashboard).
--
-- `billing` and the reusable-card columns leave room for monthly plans later
-- (decision of 6 Dec 2026: monthly course payments are the next build).
--
-- Rollback (deploy the previous API and web first; this drops payment records,
-- so export payment_orders first):
--   DROP FUNCTION IF EXISTS public.confirm_payment_order(text, text, bigint, uuid, text, text);
--   DROP TABLE IF EXISTS public.payment_orders;
--   DROP TABLE IF EXISTS public.payment_offers;
--   DROP TABLE IF EXISTS public.fx_rates;

CREATE TABLE public.fx_rates (
  base text NOT NULL CHECK (base IN ('USD', 'GBP', 'EUR', 'CAD')),
  quote text NOT NULL DEFAULT 'NGN' CHECK (quote = 'NGN'),
  -- Naira per one unit of the base currency.
  rate numeric(18, 6) NOT NULL CHECK (rate > 0),
  source text NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (base, quote)
);

CREATE TABLE public.payment_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.user_profiles(id),
  -- The tutor who teaches it (and whose hours the payer picks from).
  tutor_id uuid NOT NULL REFERENCES public.user_profiles(id),
  target text NOT NULL CHECK (target IN ('lesson', 'course')),
  course_id uuid REFERENCES public.courses(id) ON DELETE SET NULL,
  lesson_id uuid REFERENCES public.live_classes(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  price_minor bigint NOT NULL CHECK (price_minor > 0 AND price_minor <= 100000000000),
  price_currency text NOT NULL CHECK (price_currency IN ('NGN', 'USD', 'GBP', 'EUR', 'CAD')),
  billing text NOT NULL DEFAULT 'once' CHECK (billing IN ('once', 'monthly')),
  client_name text CHECK (client_name IS NULL OR char_length(client_name) <= 120),
  client_email text CHECK (client_email IS NULL OR char_length(client_email) <= 254),
  -- fixed: the tutor set the time. payer_picks: the payer chooses a time after paying.
  booking text NOT NULL DEFAULT 'fixed' CHECK (booking IN ('fixed', 'payer_picks')),
  booking_source text CHECK (booking_source IS NULL OR booking_source IN ('kanvise', 'calendly')),
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 15 AND 240),
  token_hash text NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed', 'revoked')),
  closed_at timestamptz,
  email_sent_at timestamptz,
  CONSTRAINT payment_offers_target_shape_check CHECK (
    (target = 'course' AND course_id IS NOT NULL AND booking = 'fixed')
    OR (target = 'lesson' AND (lesson_id IS NOT NULL OR booking = 'payer_picks'))
  ),
  CONSTRAINT payment_offers_payer_picks_check CHECK (
    booking <> 'payer_picks' OR (duration_minutes IS NOT NULL AND booking_source IS NOT NULL)
  )
);

CREATE INDEX payment_offers_school_idx ON public.payment_offers (school_id, created_at DESC);
CREATE INDEX payment_offers_course_idx ON public.payment_offers (course_id) WHERE course_id IS NOT NULL;
CREATE INDEX payment_offers_lesson_idx ON public.payment_offers (lesson_id) WHERE lesson_id IS NOT NULL;

CREATE TABLE public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  offer_id uuid NOT NULL REFERENCES public.payment_offers(id),
  payer_name text NOT NULL CHECK (char_length(btrim(payer_name)) BETWEEN 1 AND 120),
  payer_email text NOT NULL CHECK (char_length(payer_email) BETWEEN 3 AND 254),
  payer_phone text CHECK (payer_phone IS NULL OR char_length(payer_phone) <= 40),
  -- When someone pays for someone else, the person who will attend.
  student_name text CHECK (student_name IS NULL OR char_length(student_name) <= 120),
  student_email text CHECK (student_email IS NULL OR char_length(student_email) <= 254),
  price_minor bigint NOT NULL CHECK (price_minor > 0),
  price_currency text NOT NULL CHECK (price_currency IN ('NGN', 'USD', 'GBP', 'EUR', 'CAD')),
  -- Naira per unit of price_currency at checkout (1 for NGN).
  fx_rate numeric(18, 6) NOT NULL CHECK (fx_rate > 0),
  amount_kobo bigint NOT NULL CHECK (amount_kobo > 0),
  rate_locked_until timestamptz NOT NULL,
  reference text NOT NULL UNIQUE,
  idempotency_key uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'successful', 'failed', 'expired', 'no_seat', 'needs_review', 'duplicate_payment')),
  authorization_url text,
  access_code text,
  paystack_transaction_id text,
  paid_at timestamptz,
  student_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  payment_id uuid REFERENCES public.payments(id) ON DELETE SET NULL,
  lesson_id uuid REFERENCES public.live_classes(id) ON DELETE SET NULL,
  booking_status text NOT NULL DEFAULT 'not_needed' CHECK (booking_status IN ('not_needed', 'awaiting', 'booked')),
  booking_token_hash text UNIQUE CHECK (booking_token_hash IS NULL OR char_length(booking_token_hash) = 64),
  calendly_link text,
  booking_reminder_sent_at timestamptz,
  -- Kept for monthly plans later.
  authorization_code text,
  card_last4 text CHECK (card_last4 IS NULL OR char_length(card_last4) = 4),
  period_start date,
  period_end date,
  UNIQUE (offer_id, idempotency_key)
);

CREATE INDEX payment_orders_school_idx ON public.payment_orders (school_id, created_at DESC);
CREATE INDEX payment_orders_offer_idx ON public.payment_orders (offer_id, status);
CREATE INDEX payment_orders_pending_idx ON public.payment_orders (created_at) WHERE status = 'pending';
CREATE INDEX payment_orders_awaiting_idx ON public.payment_orders (paid_at) WHERE booking_status = 'awaiting';

ALTER TABLE public.fx_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.fx_rates, public.payment_offers, public.payment_orders FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.fx_rates, public.payment_offers, public.payment_orders TO service_role;

-- ---------------------------------------------------------------------------
-- The one confirmation use case.
-- The API verifies the transaction with Paystack first, finds or creates the
-- payer as a student, then calls this. Everything here happens in one
-- transaction and a repeat is a no-op, so the webhook, the return page and the
-- reconciliation job can all call it for the same reference.
--
-- Outcomes (never raised, so the status change is kept):
--   confirmed, already_processed, needs_review (amount differs), no_seat, duplicate_payment
-- Errors: ORDER_NOT_FOUND
-- ---------------------------------------------------------------------------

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
