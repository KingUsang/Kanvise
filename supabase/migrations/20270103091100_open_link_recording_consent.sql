-- Recording a lesson joined by its shared link (22 payments and booking, "A free lesson with nobody on it").
-- The tutor chooses Record this lesson before the link exists. If they did, each person agrees on the name screen,
-- and that is saved as the student's recording consent. A link made without the choice is never recorded, as before.
--
-- The new function arguments have defaults, so the previous API keeps working while it is being replaced.
--
-- Rollback: recreate create_lesson_open_link, join_lesson_by_open_link, lesson_open_link_state and
-- lesson_recording_decision from 20270103090900_open_lesson_link.sql (drop the new signatures first);
-- ALTER TABLE public.lesson_open_links DROP COLUMN record.

ALTER TABLE public.lesson_open_links ADD COLUMN record boolean NOT NULL DEFAULT false;

DROP FUNCTION public.create_lesson_open_link(uuid, uuid, uuid, uuid, text, boolean);
DROP FUNCTION public.join_lesson_by_open_link(text, text, text, uuid, text);

CREATE OR REPLACE FUNCTION public.lesson_open_link_state(p_token_hash text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_link public.lesson_open_links%ROWTYPE;
  v_reason text;
BEGIN
  SELECT * INTO v_link FROM public.lesson_open_links WHERE token_hash = p_token_hash;
  IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('valid', false, 'reason', 'unknown'); END IF;
  v_reason := CASE WHEN v_link.revoked_at IS NOT NULL THEN 'replaced' ELSE public.lesson_open_link_block(v_link.lesson_id) END;
  RETURN pg_catalog.jsonb_build_object('valid', v_reason IS NULL, 'reason', v_reason, 'lesson_id', v_link.lesson_id, 'school_id', v_link.school_id,
    'record', v_link.record AND COALESCE((SELECT school.record_lessons FROM public.schools school WHERE school.id = v_link.school_id), true));
END;
$$;

CREATE OR REPLACE FUNCTION public.create_lesson_open_link(
  p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_link_id uuid, p_token_hash text, p_replace boolean, p_record boolean DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_existing uuid;
  v_record boolean;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_actor = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF public.lesson_open_link_block(p_lesson_id) IS NOT NULL THEN RETURN NULL; END IF;

  SELECT id INTO v_existing FROM public.lesson_open_links WHERE lesson_id = p_lesson_id AND revoked_at IS NULL;
  IF v_existing IS NOT NULL AND NOT COALESCE(p_replace, false) THEN RETURN v_existing; END IF;
  IF v_existing IS NULL AND NOT COALESCE(p_replace, false)
     AND EXISTS (SELECT 1 FROM public.lesson_students WHERE lesson_id = p_lesson_id AND removed_at IS NULL) THEN
    RETURN NULL;
  END IF;

  -- A replacement link keeps the choice made for the one before it.
  v_record := COALESCE(p_record, (SELECT record FROM public.lesson_open_links WHERE lesson_id = p_lesson_id ORDER BY created_at DESC, revoked_at DESC NULLS FIRST LIMIT 1), false);
  UPDATE public.lesson_open_links SET revoked_at = pg_catalog.now() WHERE lesson_id = p_lesson_id AND revoked_at IS NULL;
  INSERT INTO public.lesson_open_links (id, school_id, lesson_id, token_hash, created_by, record)
  VALUES (p_link_id, p_school_id, p_lesson_id, p_token_hash, p_actor_id, v_record);
  RETURN p_link_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_lesson_by_open_link(
  p_token_hash text, p_first_name text, p_last_name text, p_link_id uuid, p_link_token_hash text, p_consent boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_link public.lesson_open_links%ROWTYPE;
  v_lesson public.live_classes%ROWTYPE;
  v_reason text;
  v_first text := pg_catalog.btrim(COALESCE(p_first_name, ''));
  v_student uuid;
  v_next integer;
  v_record boolean;
BEGIN
  IF v_first = '' THEN RAISE EXCEPTION 'NAME_REQUIRED'; END IF;
  SELECT * INTO v_link FROM public.lesson_open_links WHERE token_hash = p_token_hash;
  IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('ok', false, 'reason', 'unknown'); END IF;
  -- One joiner at a time, so the room limit holds.
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = v_link.lesson_id FOR UPDATE;
  SELECT * INTO v_link FROM public.lesson_open_links WHERE id = v_link.id;
  v_reason := CASE WHEN v_link.revoked_at IS NOT NULL THEN 'replaced' ELSE public.lesson_open_link_block(v_lesson.id) END;
  IF v_reason IS NOT NULL THEN RETURN pg_catalog.jsonb_build_object('ok', false, 'reason', v_reason); END IF;
  IF (SELECT pg_catalog.count(*) FROM public.lesson_students WHERE lesson_id = v_lesson.id AND removed_at IS NULL) >= 50 THEN
    RETURN pg_catalog.jsonb_build_object('ok', false, 'reason', 'full');
  END IF;

  v_record := v_link.record AND COALESCE((SELECT school.record_lessons FROM public.schools school WHERE school.id = v_lesson.school_id), true);
  IF v_record AND p_consent IS NOT TRUE THEN RETURN pg_catalog.jsonb_build_object('ok', false, 'reason', 'consent_needed'); END IF;

  v_next := public.increment_user_sequence('student');
  IF v_next IS NULL THEN RAISE EXCEPTION 'ID_ALLOCATION_UNAVAILABLE'; END IF;
  INSERT INTO public.user_profiles
    (supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, onboarding_status, onboarding_source, added_by)
  VALUES
    (NULL, v_lesson.school_id, 'student', 'KNV-STU-' || pg_catalog.lpad(v_next::text, 5, '0'),
     pg_catalog.left(v_first, 80), pg_catalog.left(pg_catalog.btrim(COALESCE(p_last_name, '')), 80), NULL,
     'not_invited', 'admin_import', v_lesson.tutor_id)
  RETURNING id INTO v_student;

  INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
  VALUES (v_student, v_lesson.school_id, 'active', 'admin_import')
  ON CONFLICT (student_id, school_id) DO UPDATE SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now();
  INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source, granted_by, imported_at)
  VALUES (v_lesson.school_id, v_student, v_lesson.course_id, NULL, 'admin_import', v_lesson.tutor_id, pg_catalog.now());
  IF v_record THEN
    -- Ticked on the name screen by the student or their parent; the consent history trigger keeps the date.
    INSERT INTO public.student_details (school_id, student_id, recording_consent, recording_consent_by, recording_consent_at)
    VALUES (v_lesson.school_id, v_student, true, v_student, pg_catalog.now());
  END IF;
  UPDATE public.live_classes SET students_managed = true WHERE id = v_lesson.id AND NOT students_managed;
  INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
  VALUES (v_lesson.school_id, v_lesson.id, v_student, v_lesson.tutor_id);
  INSERT INTO public.lesson_join_links (id, school_id, lesson_id, person_id, role, token_hash, created_by)
  VALUES (p_link_id, v_lesson.school_id, v_lesson.id, v_student, 'student', p_link_token_hash, v_lesson.tutor_id);
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, student_id, details)
  VALUES (v_lesson.school_id, v_lesson.id, 'students_changed', v_student,
          pg_catalog.jsonb_build_object('added', 1, 'removed', 0, 'joined_by_link', true));
  RETURN pg_catalog.jsonb_build_object('ok', true, 'lesson_id', v_lesson.id, 'student_id', v_student);
END;
$$;

CREATE OR REPLACE FUNCTION public.lesson_recording_decision(p_school_id uuid, p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lesson public.live_classes%ROWTYPE;
  v_record boolean;
  v_students uuid[];
  v_missing uuid[];
  v_link_record boolean;
BEGIN
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  SELECT COALESCE(school.record_lessons, true) INTO v_record FROM public.schools school WHERE school.id = p_school_id;
  IF v_record IS NOT TRUE THEN
    RETURN pg_catalog.jsonb_build_object('decision', 'recording_off', 'missing_student_ids', '[]'::jsonb);
  END IF;

  IF v_lesson.students_managed THEN
    v_students := ARRAY(SELECT member.student_id FROM public.lesson_students member
                        WHERE member.lesson_id = p_lesson_id AND member.school_id = p_school_id AND member.removed_at IS NULL);
  ELSE
    v_students := ARRAY(SELECT DISTINCT enrolment.student_id FROM public.enrolments enrolment
                        WHERE enrolment.school_id = p_school_id AND enrolment.course_id = v_lesson.course_id);
  END IF;
  -- NULL when the lesson has no shared link in use.
  SELECT link.record INTO v_link_record FROM public.lesson_open_links link WHERE link.lesson_id = p_lesson_id AND link.revoked_at IS NULL;
  -- Nobody to ask yet. With a recorded link that is fine: everyone who joins by it agrees first.
  IF pg_catalog.cardinality(v_students) = 0 AND v_link_record IS NOT TRUE THEN
    RETURN pg_catalog.jsonb_build_object('decision', 'consent_missing', 'missing_student_ids', '[]'::jsonb);
  END IF;

  v_missing := ARRAY(
    SELECT student FROM pg_catalog.unnest(v_students) AS student
    WHERE NOT EXISTS (SELECT 1 FROM public.student_details details
                      WHERE details.school_id = p_school_id AND details.student_id = student AND details.recording_consent)
    ORDER BY student
  );
  IF pg_catalog.cardinality(v_missing) > 0 OR v_link_record IS FALSE THEN
    RETURN pg_catalog.jsonb_build_object('decision', 'consent_missing', 'missing_student_ids', pg_catalog.to_jsonb(v_missing));
  END IF;
  RETURN pg_catalog.jsonb_build_object('decision', 'recorded', 'missing_student_ids', '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.lesson_open_link_state(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_open_link_state(text) TO service_role;
REVOKE ALL ON FUNCTION public.create_lesson_open_link(uuid, uuid, uuid, uuid, text, boolean, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_lesson_open_link(uuid, uuid, uuid, uuid, text, boolean, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.join_lesson_by_open_link(text, text, text, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.join_lesson_by_open_link(text, text, text, uuid, text, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.lesson_recording_decision(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_recording_decision(uuid, uuid) TO service_role;
