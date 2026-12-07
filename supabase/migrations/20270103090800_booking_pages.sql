-- Free booking links (22 payments and booking, Free booking links).
--
-- booking_pages:    a tutor's shareable link: one lesson name and length.
-- lesson_bookings:  one person's booking through a link, with the hash of the link that changes it.
-- booking_settings.hours_are_default: the hours were filled in for the tutor, not chosen by them.
--
-- create_booked_lesson holds the rules every self-booked lesson obeys. book_paid_lesson (20270103090500)
-- and book_free_lesson both call it, so they cannot drift apart.
--
-- Tables are service_role only (RLS on, no policies). Functions are SECURITY DEFINER with an empty search_path.
-- Rollback: restore book_paid_lesson from 20270103090500, DROP the other three functions, both tables
-- and the column.

ALTER TABLE public.booking_settings ADD COLUMN hours_are_default boolean NOT NULL DEFAULT false;

CREATE TABLE public.booking_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  tutor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$'),
  title text NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(title)) BETWEEN 1 AND 80),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 15 AND 240),
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.user_profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_pages_tutor_idx ON public.booking_pages (school_id, tutor_id, created_at);

CREATE TABLE public.lesson_bookings (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  page_id uuid NOT NULL REFERENCES public.booking_pages(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  lesson_id uuid REFERENCES public.live_classes(id) ON DELETE SET NULL,
  booker_name text NOT NULL,
  booker_email text NOT NULL,
  -- 'awaiting' after the booker cancels: the same link picks a new time.
  status text NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'awaiting')),
  manage_token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_bookings_page_email_idx ON public.lesson_bookings (page_id, pg_catalog.lower(booker_email));

ALTER TABLE public.booking_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_bookings ENABLE ROW LEVEL SECURITY;

-- The one way a self-chosen time becomes a lesson.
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
  v_end timestamptz;
  v_local_start timestamp;
  v_local_end timestamp;
  v_course_id uuid;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_settings FROM public.booking_settings WHERE school_id = p_school_id AND tutor_id = p_tutor_id;
  v_zone := COALESCE(v_settings.timezone, 'Africa/Lagos');

  -- One booking at a time per tutor, so two people cannot take the same time.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('book:' || p_tutor_id::text, 0));

  v_end := p_start + pg_catalog.make_interval(mins => p_duration);
  IF p_start < pg_catalog.now() + pg_catalog.make_interval(mins => COALESCE(v_settings.min_notice_minutes, 720)) THEN RAISE EXCEPTION 'TOO_SOON'; END IF;
  IF p_start > pg_catalog.now() + pg_catalog.make_interval(days => COALESCE(v_settings.horizon_days, 30)) THEN RAISE EXCEPTION 'TOO_FAR'; END IF;

  -- The whole lesson must sit inside one of the tutor's weekly windows, on one day.
  v_local_start := p_start AT TIME ZONE v_zone;
  v_local_end := v_end AT TIME ZONE v_zone;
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
      AND lc.scheduled_at < v_end + pg_catalog.make_interval(mins => COALESCE(v_settings.buffer_minutes, 0))
      AND lc.scheduled_at + pg_catalog.make_interval(mins => lc.duration_minutes) > p_start - pg_catalog.make_interval(mins => COALESCE(v_settings.buffer_minutes, 0))
  ) THEN RAISE EXCEPTION 'SLOT_TAKEN'; END IF;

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

CREATE OR REPLACE FUNCTION public.book_paid_lesson(p_order_id uuid, p_start timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.payment_orders;
  v_offer public.payment_offers;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'successful' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  IF v_order.booking_status <> 'awaiting' THEN RAISE EXCEPTION 'ALREADY_BOOKED'; END IF;
  SELECT * INTO v_offer FROM public.payment_offers WHERE id = v_order.offer_id;
  IF NOT FOUND OR v_offer.booking <> 'payer_picks' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;

  v_lesson_id := public.create_booked_lesson(v_order.school_id, v_offer.tutor_id, v_offer.title, v_offer.duration_minutes,
    p_start, v_order.student_id, v_offer.created_by, v_order.payment_id, 'payer_picked');

  UPDATE public.payment_orders SET lesson_id = v_lesson_id, booking_status = 'booked', updated_at = pg_catalog.now() WHERE id = v_order.id;

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('payment_booking_confirmed', 'payment_booking_confirmed:' || v_order.id::text || ':' || v_lesson_id::text,
          pg_catalog.jsonb_build_object('orderId', v_order.id, 'lessonId', v_lesson_id))
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id, 'starts_at', p_start);
END;
$$;

-- A new booking, or a new time for one the booker cancelled (same p_booking_id).
CREATE OR REPLACE FUNCTION public.book_free_lesson(
  p_booking_id uuid, p_page_id uuid, p_student_id uuid, p_name text, p_email text, p_token_hash text, p_start timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_page public.booking_pages;
  v_booking public.lesson_bookings;
  v_student uuid;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_page FROM public.booking_pages WHERE id = p_page_id;
  IF NOT FOUND OR NOT public.course_tutor_is_eligible(v_page.school_id, v_page.tutor_id) THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('book:' || v_page.tutor_id::text, 0));

  SELECT * INTO v_booking FROM public.lesson_bookings WHERE id = p_booking_id FOR UPDATE;
  IF FOUND THEN
    IF v_booking.page_id <> v_page.id THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
    IF v_booking.status <> 'awaiting' THEN RAISE EXCEPTION 'ALREADY_BOOKED'; END IF;
    v_student := v_booking.student_id;
  ELSE
    -- A turned-off link takes no new bookings, but an existing one can still move.
    IF NOT v_page.active THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
    IF (
      SELECT pg_catalog.count(*) FROM public.lesson_bookings b
      JOIN public.live_classes lc ON lc.id = b.lesson_id
      WHERE b.page_id = v_page.id AND pg_catalog.lower(b.booker_email) = pg_catalog.lower(p_email)
        AND b.status = 'booked' AND lc.status = 'scheduled' AND lc.scheduled_at > pg_catalog.now()
    ) >= 2 THEN RAISE EXCEPTION 'TOO_MANY'; END IF;
    v_student := p_student_id;
  END IF;

  v_lesson_id := public.create_booked_lesson(v_page.school_id, v_page.tutor_id, v_page.title, v_page.duration_minutes,
    p_start, v_student, v_page.created_by, NULL, 'booking_link');

  IF v_booking.id IS NULL THEN
    INSERT INTO public.lesson_bookings (id, school_id, page_id, student_id, lesson_id, booker_name, booker_email, manage_token_hash)
    VALUES (p_booking_id, v_page.school_id, v_page.id, v_student, v_lesson_id, p_name, pg_catalog.lower(p_email), p_token_hash);
  ELSE
    UPDATE public.lesson_bookings SET lesson_id = v_lesson_id, status = 'booked', updated_at = pg_catalog.now() WHERE id = v_booking.id;
  END IF;

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('free_booking_confirmed', 'free_booking_confirmed:' || p_booking_id::text || ':' || v_lesson_id::text,
          pg_catalog.jsonb_build_object('bookingId', p_booking_id, 'lessonId', v_lesson_id))
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id, 'starts_at', p_start);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_free_booking(p_booking_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_booking public.lesson_bookings;
  v_page public.booking_pages;
  v_lesson public.live_classes;
  v_notice integer;
BEGIN
  SELECT * INTO v_booking FROM public.lesson_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR v_booking.status <> 'booked' OR v_booking.lesson_id IS NULL THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  SELECT * INTO v_page FROM public.booking_pages WHERE id = v_booking.page_id;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = v_booking.lesson_id AND school_id = v_booking.school_id FOR UPDATE;
  IF NOT FOUND OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'TOO_LATE'; END IF;
  SELECT cancel_notice_hours INTO v_notice FROM public.booking_settings WHERE school_id = v_booking.school_id AND tutor_id = v_page.tutor_id;
  IF v_lesson.scheduled_at < pg_catalog.now() + pg_catalog.make_interval(hours => COALESCE(v_notice, 24)) THEN RAISE EXCEPTION 'TOO_LATE'; END IF;

  UPDATE public.live_classes SET status = 'cancelled', updated_at = pg_catalog.now() WHERE id = v_lesson.id;
  UPDATE public.lesson_bookings SET lesson_id = NULL, status = 'awaiting', updated_at = pg_catalog.now() WHERE id = v_booking.id;
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (v_booking.school_id, v_lesson.id, 'cancelled', NULL, v_booking.student_id, pg_catalog.jsonb_build_object('reason', 'booker_cancelled'));

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('free_booking_cancelled', 'free_booking_cancelled:' || v_booking.id::text || ':' || v_lesson.id::text,
          pg_catalog.jsonb_build_object('bookingId', v_booking.id, 'lessonId', v_lesson.id))
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson.id);
END;
$$;

REVOKE ALL ON FUNCTION public.create_booked_lesson(uuid, uuid, text, integer, timestamptz, uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.book_paid_lesson(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_paid_lesson(uuid, timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.book_free_lesson(uuid, uuid, uuid, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_free_lesson(uuid, uuid, uuid, text, text, text, timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.cancel_free_booking(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_free_booking(uuid) TO service_role;
