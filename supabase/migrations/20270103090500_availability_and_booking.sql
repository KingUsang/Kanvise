-- Payer picks a time (22 payments and booking, section 4).
--
-- tutor_availability: a tutor's weekly hours, in their own time zone.
-- booking_settings:   notice, gap, how far ahead, and how late a payer may cancel.
-- book_paid_lesson / cancel_paid_booking: the only way a payer's chosen time becomes a lesson.
--
-- Tables are service_role only (RLS on, no policies). Functions are SECURITY DEFINER with an empty search_path.
-- Rollback: DROP both functions, then both tables.

CREATE TABLE public.tutor_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  tutor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  -- 0 = Sunday ... 6 = Saturday, as in JavaScript and extract(dow).
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_local time NOT NULL,
  end_local time NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tutor_availability_range_check CHECK (end_local > start_local)
);
CREATE INDEX tutor_availability_tutor_idx ON public.tutor_availability (school_id, tutor_id, weekday);

CREATE TABLE public.booking_settings (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  tutor_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  timezone text NOT NULL DEFAULT 'Africa/Lagos',
  min_notice_minutes integer NOT NULL DEFAULT 720 CHECK (min_notice_minutes BETWEEN 0 AND 20160),
  buffer_minutes integer NOT NULL DEFAULT 0 CHECK (buffer_minutes IN (0, 15, 30, 45, 60)),
  horizon_days integer NOT NULL DEFAULT 30 CHECK (horizon_days BETWEEN 1 AND 120),
  cancel_notice_hours integer NOT NULL DEFAULT 24 CHECK (cancel_notice_hours BETWEEN 0 AND 168),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, tutor_id)
);

ALTER TABLE public.tutor_availability ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booking_settings ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.book_paid_lesson(p_order_id uuid, p_start timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.payment_orders;
  v_offer public.payment_offers;
  v_settings public.booking_settings;
  v_zone text;
  v_end timestamptz;
  v_local_start timestamp;
  v_local_end timestamp;
  v_course_id uuid;
  v_lesson_id uuid;
BEGIN
  SELECT * INTO v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'successful' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  IF v_order.booking_status <> 'awaiting' THEN RAISE EXCEPTION 'ALREADY_BOOKED'; END IF;
  SELECT * INTO v_offer FROM public.payment_offers WHERE id = v_order.offer_id;
  IF NOT FOUND OR v_offer.booking <> 'payer_picks' THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;

  SELECT * INTO v_settings FROM public.booking_settings WHERE school_id = v_order.school_id AND tutor_id = v_offer.tutor_id;
  v_zone := COALESCE(v_settings.timezone, 'Africa/Lagos');

  -- One booking at a time per tutor, so two payers cannot take the same time.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('book:' || v_offer.tutor_id::text, 0));

  v_end := p_start + pg_catalog.make_interval(mins => v_offer.duration_minutes);
  IF p_start < pg_catalog.now() + pg_catalog.make_interval(mins => COALESCE(v_settings.min_notice_minutes, 720)) THEN RAISE EXCEPTION 'TOO_SOON'; END IF;
  IF p_start > pg_catalog.now() + pg_catalog.make_interval(days => COALESCE(v_settings.horizon_days, 30)) THEN RAISE EXCEPTION 'TOO_FAR'; END IF;

  -- The whole lesson must sit inside one of the tutor's weekly windows, on one day.
  v_local_start := p_start AT TIME ZONE v_zone;
  v_local_end := v_end AT TIME ZONE v_zone;
  IF v_local_start::date <> v_local_end::date OR NOT EXISTS (
    SELECT 1 FROM public.tutor_availability a
    WHERE a.school_id = v_order.school_id AND a.tutor_id = v_offer.tutor_id
      AND a.weekday = pg_catalog.date_part('dow', v_local_start)::smallint
      AND a.start_local <= v_local_start::time AND a.end_local >= v_local_end::time
  ) THEN RAISE EXCEPTION 'OUTSIDE_HOURS'; END IF;

  -- No other lesson of this tutor within the lesson plus the gap.
  IF EXISTS (
    SELECT 1 FROM public.live_classes lc
    WHERE lc.school_id = v_order.school_id AND lc.tutor_id = v_offer.tutor_id AND lc.status IN ('scheduled', 'live')
      AND lc.scheduled_at < v_end + pg_catalog.make_interval(mins => COALESCE(v_settings.buffer_minutes, 0))
      AND lc.scheduled_at + pg_catalog.make_interval(mins => lc.duration_minutes) > p_start - pg_catalog.make_interval(mins => COALESCE(v_settings.buffer_minutes, 0))
  ) THEN RAISE EXCEPTION 'SLOT_TAKEN'; END IF;

  INSERT INTO public.courses (school_id, kind, name, slug, is_published, price, created_by)
  VALUES (v_order.school_id, 'lesson_only', v_offer.title, 'one-off-' || pg_catalog.replace(gen_random_uuid()::text, '-', ''), false, 0, v_offer.created_by)
  RETURNING id INTO v_course_id;
  INSERT INTO public.tutor_course_assignments (school_id, tutor_id, course_id, assigned_by)
  VALUES (v_order.school_id, v_offer.tutor_id, v_course_id, v_offer.created_by);
  INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source)
  VALUES (v_order.school_id, v_order.student_id, v_course_id, v_order.payment_id, 'payment');

  INSERT INTO public.live_classes
    (school_id, course_id, tutor_id, title, scheduled_at, duration_minutes, status, created_by, access_mode,
     timezone, occurrence_date, tutor_overlap_allowed, students_managed)
  VALUES
    (v_order.school_id, v_course_id, v_offer.tutor_id, v_offer.title, p_start, v_offer.duration_minutes, 'scheduled', v_offer.created_by,
     'enrolled_learners', v_zone, v_local_start::date, false, true)
  RETURNING id INTO v_lesson_id;

  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  VALUES (v_order.school_id, v_lesson_id, v_order.student_id, v_offer.created_by);
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (v_order.school_id, v_lesson_id, 'created', NULL, v_order.student_id,
          pg_catalog.jsonb_build_object('one_off', true, 'reason', 'payer_picked'));
  PERFORM public.enqueue_lesson_lifecycle_outbox('lesson_scheduled', v_order.school_id, v_lesson_id, v_order.student_id, NULL);

  UPDATE public.payment_orders SET lesson_id = v_lesson_id, booking_status = 'booked', updated_at = pg_catalog.now() WHERE id = v_order.id;

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('payment_booking_confirmed', 'payment_booking_confirmed:' || v_order.id::text || ':' || v_lesson_id::text,
          pg_catalog.jsonb_build_object('orderId', v_order.id, 'lessonId', v_lesson_id))
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson_id, 'starts_at', p_start);
EXCEPTION WHEN exclusion_violation THEN
  RAISE EXCEPTION 'SLOT_TAKEN';
END;
$$;

-- The payer cancels (or reschedules: cancel, then book again) until the tutor's notice window closes.
CREATE OR REPLACE FUNCTION public.cancel_paid_booking(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order public.payment_orders;
  v_offer public.payment_offers;
  v_lesson public.live_classes;
  v_notice integer;
BEGIN
  SELECT * INTO v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status <> 'successful' OR v_order.booking_status <> 'booked' OR v_order.lesson_id IS NULL THEN RAISE EXCEPTION 'BOOKING_NOT_FOUND'; END IF;
  SELECT * INTO v_offer FROM public.payment_offers WHERE id = v_order.offer_id;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = v_order.lesson_id AND school_id = v_order.school_id FOR UPDATE;
  IF NOT FOUND OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'TOO_LATE'; END IF;
  SELECT cancel_notice_hours INTO v_notice FROM public.booking_settings WHERE school_id = v_order.school_id AND tutor_id = v_offer.tutor_id;
  IF v_lesson.scheduled_at < pg_catalog.now() + pg_catalog.make_interval(hours => COALESCE(v_notice, 24)) THEN RAISE EXCEPTION 'TOO_LATE'; END IF;

  UPDATE public.live_classes SET status = 'cancelled', updated_at = pg_catalog.now() WHERE id = v_lesson.id;
  UPDATE public.payment_orders SET lesson_id = NULL, booking_status = 'awaiting', updated_at = pg_catalog.now() WHERE id = v_order.id;
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
  VALUES (v_order.school_id, v_lesson.id, 'cancelled', NULL, v_order.student_id, pg_catalog.jsonb_build_object('reason', 'payer_cancelled'));

  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES ('payment_booking_cancelled', 'payment_booking_cancelled:' || v_order.id::text || ':' || v_lesson.id::text,
          pg_catalog.jsonb_build_object('orderId', v_order.id, 'lessonId', v_lesson.id))
  ON CONFLICT (dedupe_key) DO NOTHING;

  RETURN pg_catalog.jsonb_build_object('lesson_id', v_lesson.id);
END;
$$;

REVOKE ALL ON FUNCTION public.book_paid_lesson(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_paid_lesson(uuid, timestamptz) TO service_role;
REVOKE ALL ON FUNCTION public.cancel_paid_booking(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_paid_booking(uuid) TO service_role;
