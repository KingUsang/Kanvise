-- Calendly as an optional way for a payer to pick a time (22 payments and booking, section 5).
--
-- calendly_connections:  one per tutor. Tokens are encrypted by the API (AES-256-GCM); the database never sees them in clear.
-- calendly_event_inbox:  verified webhook events, stored once by their Calendly id, then processed.
-- payment_orders gains the Calendly event that became the lesson, so a cancel or reschedule finds it again.
-- book_paid_lesson_external: the same booking as book_paid_lesson, minus Kanvise hours and notice, which Calendly decides.
--
-- Rollback: DROP the function, the column, then both tables.

CREATE TABLE public.calendly_connections (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  tutor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  calendly_user_uri text NOT NULL,
  organization_uri text,
  email text,
  access_token_enc text NOT NULL,
  refresh_token_enc text NOT NULL,
  expires_at timestamptz NOT NULL,
  event_type_uri text,
  event_type_name text,
  webhook_uri text,
  webhook_signing_key_enc text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, tutor_id)
);
CREATE INDEX calendly_connections_user_idx ON public.calendly_connections (calendly_user_uri);

CREATE TABLE public.calendly_event_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_event_id text NOT NULL UNIQUE,
  event text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  outcome text,
  attempts integer NOT NULL DEFAULT 0,
  last_error text
);

ALTER TABLE public.payment_orders ADD COLUMN calendly_event_uri text;
CREATE INDEX payment_orders_calendly_event_idx ON public.payment_orders (calendly_event_uri) WHERE calendly_event_uri IS NOT NULL;

ALTER TABLE public.calendly_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.calendly_event_inbox ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.book_paid_lesson_external(p_order_id uuid, p_start timestamptz, p_event_uri text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.payment_orders;
  v_offer public.payment_offers;
  v_zone text;
  v_course_id uuid;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'successful' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  -- The same Calendly event arriving twice (page and webhook) is one booking.
  IF v_order.calendly_event_uri = p_event_uri AND v_order.lesson_id IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('lesson_id', v_order.lesson_id, 'starts_at', p_start, 'already', true);
  END IF;
  IF v_order.booking_status <> 'awaiting' THEN RAISE EXCEPTION 'ALREADY_BOOKED'; END IF;
  SELECT * INTO v_offer FROM public.payment_offers WHERE id = v_order.offer_id;
  IF NOT FOUND OR v_offer.booking <> 'payer_picks' OR v_offer.booking_source <> 'calendly' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  IF p_start < pg_catalog.now() - interval '5 minutes' THEN RAISE EXCEPTION 'TOO_SOON'; END IF;

  SELECT COALESCE((SELECT timezone FROM public.booking_settings WHERE school_id = v_order.school_id AND tutor_id = v_offer.tutor_id), 'Africa/Lagos') INTO v_zone;

  INSERT INTO public.courses (school_id, kind, name, slug, is_published, price, created_by)
  VALUES (v_order.school_id, 'lesson_only', v_offer.title, 'one-off-' || pg_catalog.replace(gen_random_uuid()::text, '-', ''), false, 0, v_offer.created_by)
  RETURNING id INTO v_course_id;
  INSERT INTO public.tutor_course_assignments (school_id, tutor_id, course_id, assigned_by)
  VALUES (v_order.school_id, v_offer.tutor_id, v_course_id, v_offer.created_by);
  INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source)
  VALUES (v_order.school_id, v_order.student_id, v_course_id, v_order.payment_id, 'payment');

  -- Calendly already agreed this time with the payer, so a clash with a Kanvise lesson is allowed rather than refused.
  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (v_order.school_id, v_course_id, v_offer.tutor_id, v_offer.title, p_start, v_offer.duration_minutes, 'scheduled', v_offer.created_by,
     'enrolled_learners', v_zone, (p_start AT TIME ZONE v_zone)::date, true, true)
  RETURNING id INTO v_lesson_id;

  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  VALUES (v_order.school_id, v_lesson_id, v_order.student_id, v_offer.created_by);
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (v_order.school_id, v_lesson_id, 'created', NULL, v_order.student_id,
          pg_catalog.jsonb_build_object('one_off', true, 'reason', 'payer_picked', 'source', 'calendly'));
  PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', v_order.school_id, v_lesson_id, v_order.student_id, NULL);

  UPDATE public.payment_orders
  SET lesson_id = v_lesson_id, booking_status = 'booked', calendly_event_uri = p_event_uri, updated_at = pg_catalog.now()
  WHERE id = v_order.id;

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('payment_booking_confirmed', 'payment_booking_confirmed:' || v_order.id::text || ':' || v_lesson_id::text,
          pg_catalog.jsonb_build_object('orderId', v_order.id, 'lessonId', v_lesson_id))
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id, 'starts_at', p_start);
END;
$$;

-- The payer cancelled or rescheduled in Calendly: free the order so they can pick again, and cancel the lesson.
CREATE OR REPLACE FUNCTION public.cancel_paid_booking_external(p_event_uri text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.payment_orders;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_order FROM public.payment_orders WHERE calendly_event_uri = p_event_uri AND booking_status = 'booked' FOR UPDATE;
  IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('outcome', 'unknown_event'); END IF;
  v_lesson_id := v_order.lesson_id;
  UPDATE public.live_classes SET status = 'cancelled', updated_at = pg_catalog.now() WHERE id = v_lesson_id AND status = 'scheduled';
  UPDATE public.payment_orders SET lesson_id = NULL, calendly_event_uri = NULL, calendly_link = NULL, booking_status = 'awaiting', updated_at = pg_catalog.now() WHERE id = v_order.id;
  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('payment_booking_cancelled', 'payment_booking_cancelled:' || v_order.id::text || ':' || v_lesson_id::text,
          pg_catalog.jsonb_build_object('orderId', v_order.id, 'lessonId', v_lesson_id))
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN pg_catalog.jsonb_build_object('outcome', 'cancelled', 'order_id', v_order.id);
END;
$$;

REVOKE ALL ON FUNCTION public.book_paid_lesson_external(uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_paid_lesson_external(uuid, timestamptz, text) TO service_role;
REVOKE ALL ON FUNCTION public.cancel_paid_booking_external(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_paid_booking_external(text) TO service_role;
