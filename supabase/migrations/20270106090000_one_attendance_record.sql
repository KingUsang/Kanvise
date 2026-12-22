-- One attendance record for everyone in a lesson.
--
-- Until now who was in a lesson's room was kept in two tables: attendance_records for students and lesson_presence
-- for the tutor and admins. From here lesson_presence holds everyone, with role 'student' for a student, so each
-- join and leave is stored once.
--
-- 1. lesson_presence takes students: role 'student', where the row came from (source), when an erased student's
--    name stopped showing (anonymised_at), and the time in the room (duration_seconds, worked out from the times).
-- 2. Every attendance_records row is copied in with the same id. Any row that can't be copied stops the migration.
-- 3. The functions that read or wrote attendance_records use lesson_presence.
-- 4. attendance_records is removed.
--
-- Rollback: not automatic. attendance_records is dropped; its rows are in lesson_presence with role 'student'
-- and the same ids. The function bodies before this migration are in 20261205120000 (erase_student_data),
-- 20261216090000 (lesson_summary_audience) and 20270105090000 (record_telegram_attendance_checkin, mark_lesson_missed).

-- 1. lesson_presence takes students.
ALTER TABLE public.lesson_presence DROP CONSTRAINT lesson_presence_role_check;
ALTER TABLE public.lesson_presence ADD CONSTRAINT lesson_presence_role_check
  CHECK (role = ANY (ARRAY['student'::text, 'tutor'::text, 'admin_lead'::text, 'admin_watch'::text]));
ALTER TABLE public.lesson_presence
  ADD COLUMN source text NOT NULL DEFAULT 'livekit',
  ADD COLUMN anonymised_at timestamptz,
  ADD COLUMN duration_seconds integer GENERATED ALWAYS AS (
    CASE WHEN left_at IS NULL THEN NULL
         ELSE GREATEST(0, ROUND(EXTRACT(EPOCH FROM (left_at - joined_at))))::integer END
  ) STORED;
ALTER TABLE public.lesson_presence ADD CONSTRAINT lesson_presence_source_check
  CHECK (source = ANY (ARRAY['livekit'::text, 'telegram'::text, 'manual'::text]));
-- Only a student's row is ever anonymised.
ALTER TABLE public.lesson_presence ADD CONSTRAINT lesson_presence_anonymised_student
  CHECK (anonymised_at IS NULL OR role = 'student');
CREATE INDEX lesson_presence_person_idx ON public.lesson_presence (person_id, lesson_id);

COMMENT ON TABLE public.lesson_presence IS
  'Who was in a lesson''s room and when: students, the tutor and admins, one row per stay. The only attendance record.';

-- 2. Copy every student row.
DO $copy$
DECLARE
  v_clash integer;
  v_bad integer;
  v_before integer;
  v_after integer;
BEGIN
  SELECT pg_catalog.count(*) INTO v_bad FROM public.attendance_records r
  WHERE r.left_at IS NOT NULL AND r.left_at < r.joined_at;
  IF v_bad > 0 THEN RAISE EXCEPTION 'ATTENDANCE_LEFT_BEFORE_JOINED: % rows', v_bad; END IF;

  -- One person can have only one open stay in a lesson.
  SELECT pg_catalog.count(*) INTO v_clash FROM public.attendance_records r
  JOIN public.lesson_presence p ON p.lesson_id = r.live_class_id AND p.person_id = r.student_id
  WHERE r.left_at IS NULL AND p.left_at IS NULL;
  IF v_clash > 0 THEN RAISE EXCEPTION 'ATTENDANCE_OPEN_IN_BOTH: % rows', v_clash; END IF;

  SELECT pg_catalog.count(*) INTO v_before FROM public.attendance_records;
  INSERT INTO public.lesson_presence (id, school_id, lesson_id, person_id, role, joined_at, left_at, source, anonymised_at)
  SELECT r.id, r.school_id, r.live_class_id, r.student_id, 'student', r.joined_at, r.left_at, r.source, r.student_anonymised_at
  FROM public.attendance_records r;
  SELECT pg_catalog.count(*) INTO v_after FROM public.lesson_presence WHERE role = 'student';
  IF v_after <> v_before THEN RAISE EXCEPTION 'ATTENDANCE_COPY_MISMATCH: % copied of %', v_after, v_before; END IF;
END
$copy$;

-- 3. Functions read and write lesson_presence.

CREATE OR REPLACE FUNCTION public.record_telegram_attendance_checkin(p_window_id uuid, p_telegram_user_id bigint, p_chat_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_window public.telegram_attendance_windows%ROWTYPE;
  v_identity public.telegram_identities%ROWTYPE;
  v_class public.live_classes%ROWTYPE;
  v_course public.courses%ROWTYPE;
  v_checkin_id UUID;
BEGIN
  SELECT * INTO v_window FROM public.telegram_attendance_windows WHERE id = p_window_id FOR UPDATE;
  IF NOT FOUND OR v_window.status <> 'open' OR v_window.closes_at < now() OR v_window.telegram_chat_id <> p_chat_id THEN
    RAISE EXCEPTION 'ATTENDANCE_WINDOW_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_identity FROM public.telegram_identities
  WHERE school_id = v_window.school_id
    AND telegram_user_id = p_telegram_user_id
    AND reminders_enabled = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TELEGRAM_IDENTITY_NOT_LINKED' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_class FROM public.live_classes WHERE id = v_window.live_class_id AND school_id = v_window.school_id;
  SELECT * INTO v_course FROM public.courses WHERE id = v_class.course_id AND school_id = v_window.school_id;
  IF NOT EXISTS (
    SELECT 1 FROM public.lesson_students seat
    WHERE seat.lesson_id = v_class.id AND seat.student_id = v_identity.user_id AND seat.removed_at IS NULL
  ) AND NOT EXISTS (
    SELECT 1 FROM public.enrolments e
    WHERE e.school_id = v_window.school_id
      AND e.student_id = v_identity.user_id
      AND (e.course_id = v_course.id OR e.sub_programme_id = v_course.sub_programme_id OR e.programme_id = v_course.programme_id)
  ) THEN
    RAISE EXCEPTION 'STUDENT_NOT_ENROLLED' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.telegram_attendance_checkins (attendance_window_id, student_id, telegram_user_id)
  VALUES (v_window.id, v_identity.user_id, p_telegram_user_id)
  ON CONFLICT (attendance_window_id, student_id) DO NOTHING
  RETURNING id INTO v_checkin_id;

  IF v_checkin_id IS NOT NULL THEN
    INSERT INTO public.lesson_presence (school_id, lesson_id, person_id, role, joined_at, source)
    VALUES (v_window.school_id, v_window.live_class_id, v_identity.user_id, 'student', now(), 'telegram');
  END IF;

  UPDATE public.telegram_identities SET last_interaction_at = now(), updated_at = now() WHERE id = v_identity.id;
  RETURN jsonb_build_object('checked_in', v_checkin_id IS NOT NULL, 'student_id', v_identity.user_id);
END;
$function$;


CREATE OR REPLACE FUNCTION public.erase_student_data(p_school_id uuid, p_student_id uuid, p_deleted_by uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  target public.user_profiles%ROWTYPE;
  owned constant text[][] := ARRAY[
    ['student_notes', 'student_id'],
    ['student_details', 'student_id'],
    ['pending_student_enrolments', 'student_profile_id'],
    ['enrolments', 'student_id'],
    ['submissions', 'student_id'],
    ['mock_attempts', 'student_id'],
    ['mock_attempt_grants', 'student_id'],
    ['mock_access_offer_students', 'student_id'],
    ['reviews', 'student_id'],
    ['student_programme_subjects', 'student_id'],
    ['telegram_attendance_checkins', 'student_id'],
    ['telegram_identities', 'user_id'],
    ['push_deliveries', 'user_id'],
    ['push_subscriptions', 'user_id'],
    ['notifications', 'user_id'],
    ['avatar_configs', 'user_id'],
    ['account_invitations', 'student_profile_id']
  ];
  counts jsonb := '{}'::jsonb;
  removed integer;
  i integer;
  v_table text;
  v_regclass pg_catalog.regclass;
  v_scoped boolean;
  v_keeps_profile boolean;
  v_remaining uuid;
BEGIN
  -- The student of this account: the person whose home is this account, or
  -- who has a learner membership here (active or paused). Staff of this
  -- account are not found because a person has one membership per account.
  SELECT profile.* INTO target
  FROM public.user_profiles AS profile
  WHERE profile.id = p_student_id
    AND (
      (profile.role = 'student' AND profile.school_id = p_school_id)
      OR EXISTS (
        SELECT 1
        FROM public.account_memberships AS membership
        WHERE membership.person_id = profile.id
          AND membership.school_id = p_school_id
          AND membership.role = 'learner'
          AND membership.status IN ('active', 'suspended')
      )
    )
  FOR UPDATE OF profile;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('found', false);
  END IF;

  -- The profile row is locked, so a membership cannot appear between this
  -- check and the profile change below (accepting an invitation locks the
  -- same row). Revoked memberships do not count.
  v_keeps_profile := EXISTS (
    SELECT 1
    FROM public.account_memberships AS membership
    WHERE membership.person_id = target.id
      AND membership.school_id <> p_school_id
      AND membership.status IN ('active', 'suspended')
  );

  FOR i IN 1 .. pg_catalog.array_length(owned, 1) LOOP
    v_table := owned[i][1];
    v_regclass := pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(v_table));
    -- A table a later release drops is skipped.
    IF v_regclass IS NULL THEN
      CONTINUE;
    END IF;

    IF v_table = 'avatar_configs' THEN
      -- One row per person, shared by every account the person is in.
      -- Not counted: the number would differ by whether the profile is kept.
      IF NOT v_keeps_profile THEN
        DELETE FROM public.avatar_configs WHERE user_id = target.id;
      END IF;
      CONTINUE;
    ELSIF v_table = 'mock_access_offer_students' THEN
      -- No school_id here: the offer carries it.
      DELETE FROM public.mock_access_offer_students AS offer_student
      USING public.mock_access_offers AS offer
      WHERE offer.id = offer_student.offer_id
        AND offer.school_id = p_school_id
        AND offer_student.student_id = target.id;
      GET DIAGNOSTICS removed = ROW_COUNT;
    ELSIF v_table = 'telegram_attendance_checkins' THEN
      -- No school_id here: the attendance window carries it.
      DELETE FROM public.telegram_attendance_checkins AS checkin
      USING public.telegram_attendance_windows AS attendance_window
      WHERE attendance_window.id = checkin.attendance_window_id
        AND attendance_window.school_id = p_school_id
        AND checkin.student_id = target.id;
      GET DIAGNOSTICS removed = ROW_COUNT;
    ELSE
      SELECT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_attribute AS col
        WHERE col.attrelid = v_regclass
          AND col.attname = 'school_id'
          AND NOT col.attisdropped
      ) INTO v_scoped;
      IF NOT v_scoped THEN
        RAISE EXCEPTION 'UNSCOPED_TABLE: %', v_table;
      END IF;
      EXECUTE pg_catalog.format('DELETE FROM public.%I WHERE %I = $1 AND school_id = $2', v_table, owned[i][2])
        USING target.id, p_school_id;
      GET DIAGNOSTICS removed = ROW_COUNT;
    END IF;

    counts := counts || pg_catalog.jsonb_build_object(v_table, removed);
  END LOOP;

  -- Attendance stays (counts, times and durations are unchanged) but this
  -- account's rows for the student stop showing the name. Done for every
  -- delete, so a kept profile and a cleared one read the same. Rows of other
  -- accounts are not touched. Not part of the counts.
  UPDATE public.lesson_presence
  SET anonymised_at = pg_catalog.now()
  WHERE person_id = target.id
    AND role = 'student'
    AND school_id = p_school_id
    AND anonymised_at IS NULL;

  -- End this account's membership only. Memberships of other accounts stay.
  UPDATE public.student_centre_memberships
  SET status = 'revoked',
      revoked_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE student_id = target.id
    AND school_id = p_school_id
    AND status = 'active';

  UPDATE public.account_memberships
  SET status = 'revoked',
      revoked_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE person_id = target.id
    AND school_id = p_school_id
    AND role = 'learner'
    AND status IN ('active', 'suspended');

  IF v_keeps_profile THEN
    -- The person is still in another account. Name, email, phone, timezone,
    -- photo and sign-in stay. Only the home pointer moves, as in
    -- remove_user_from_school.
    UPDATE public.user_profiles
    SET school_id = NULL,
        updated_at = pg_catalog.now()
    WHERE id = target.id
      AND school_id = p_school_id;

    SELECT membership.school_id
    INTO v_remaining
    FROM public.account_memberships AS membership
    JOIN public.schools AS school ON school.id = membership.school_id AND school.is_active IS TRUE
    WHERE membership.person_id = target.id
      AND membership.status = 'active'
      AND membership.school_id <> p_school_id
    ORDER BY membership.joined_at, membership.created_at
    LIMIT 1;
  ELSE
    -- Nothing else depends on the profile: blank it and detach it. The row
    -- stays so attendance and other group records keep working, and shows as
    -- "Deleted student". The photo key is cleared too (the previous body left
    -- it, so the photo kept showing).
    UPDATE public.user_profiles
    SET first_name = 'Deleted',
        last_name = 'student',
        email = 'deleted-' || target.id::text || '@deleted.invalid',
        phone = NULL,
        bio = NULL,
        display_name = NULL,
        whatsapp_number = NULL,
        profile_photo_url = NULL,
        profile_photo_key = NULL,
        timezone = NULL,
        supabase_auth_id = NULL,
        school_id = NULL,
        onboarding_status = 'not_invited',
        updated_at = pg_catalog.now()
    WHERE id = target.id;
  END IF;

  INSERT INTO public.student_data_deletions (school_id, deleted_by, counts)
  VALUES (p_school_id, p_deleted_by, counts);

  RETURN pg_catalog.jsonb_build_object(
    'found', true,
    'supabase_auth_id', CASE WHEN v_keeps_profile THEN NULL ELSE target.supabase_auth_id END,
    'remaining_school_id', v_remaining,
    'counts', counts
  );
END;
$function$;


CREATE OR REPLACE FUNCTION public.lesson_summary_audience(p_school_id uuid, p_lesson_id uuid)
 RETURNS TABLE(student_id uuid, joined boolean, included boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  WITH lesson AS (
    SELECT id, course_id, students_managed FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id
  ), roster AS (
    SELECT member.student_id FROM public.lesson_students member
    JOIN public.account_memberships membership
      ON membership.person_id = member.student_id
     AND membership.school_id = member.school_id
     AND membership.role = 'learner'
     AND membership.status = 'active'
    WHERE member.lesson_id = p_lesson_id AND member.school_id = p_school_id AND member.removed_at IS NULL
    UNION
    SELECT enrolment.student_id FROM public.enrolments enrolment
    JOIN public.account_memberships membership
      ON membership.person_id = enrolment.student_id
     AND membership.school_id = enrolment.school_id
     AND membership.role = 'learner'
     AND membership.status = 'active'
    CROSS JOIN lesson
    WHERE NOT lesson.students_managed AND enrolment.school_id = p_school_id AND enrolment.course_id = lesson.course_id
      AND NOT EXISTS (SELECT 1 FROM public.lesson_students own
                      WHERE own.lesson_id = p_lesson_id AND own.school_id = p_school_id AND own.removed_at IS NULL)
  ), attended AS (
    SELECT DISTINCT record.person_id AS student_id FROM public.lesson_presence record
    WHERE record.lesson_id = p_lesson_id AND record.role = 'student'
  )
  SELECT roster.student_id,
         roster.student_id IN (SELECT attended.student_id FROM attended) AS joined,
         (NOT EXISTS (SELECT 1 FROM attended)
          OR roster.student_id IN (SELECT attended.student_id FROM attended)
          OR COALESCE((SELECT own.include_anyway FROM public.lesson_summary_students own
                       WHERE own.lesson_id = p_lesson_id AND own.student_id = roster.student_id), false)) AS included
  FROM roster;
$function$;


CREATE OR REPLACE FUNCTION public.mark_lesson_missed(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_let_know boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.status NOT IN ('completed', 'interrupted') OR (v_lesson.course_id IS NULL AND NOT v_lesson.students_managed) OR v_lesson.lesson_started_at IS NULL
     OR EXISTS (SELECT 1 FROM public.live_class_recaps recap WHERE recap.live_class_id = p_lesson_id
                AND (recap.published_at IS NOT NULL OR recap.closed_without_summary OR recap.missed_at IS NOT NULL))
     OR EXISTS (SELECT 1 FROM public.lesson_summaries summary WHERE summary.lesson_id = p_lesson_id AND summary.status = 'complete') THEN
    RAISE EXCEPTION 'SUMMARY_NOT_AVAILABLE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.lesson_presence record WHERE record.lesson_id = p_lesson_id AND record.role = 'student') THEN RAISE EXCEPTION 'NOBODY_CAME_REQUIRED'; END IF;
  INSERT INTO public.live_class_recaps (live_class_id, school_id, course_id, tutor_id, status, missed_at, missed_by, missed_let_know)
  VALUES (p_lesson_id, p_school_id, v_lesson.course_id, v_lesson.tutor_id, 'draft', pg_catalog.now(), p_actor_id, COALESCE(p_let_know, false))
  ON CONFLICT (live_class_id) DO UPDATE
    SET missed_at = pg_catalog.now(), missed_by = p_actor_id, missed_let_know = COALESCE(p_let_know, false), updated_at = pg_catalog.now();
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, 'marked_missed', p_actor_id, pg_catalog.jsonb_build_object('let_know', COALESCE(p_let_know, false)));
  RETURN pg_catalog.jsonb_build_object('missed', true, 'let_know', COALESCE(p_let_know, false));
END;
$function$;


-- 4. attendance_records is removed.
DROP TABLE public.attendance_records;
