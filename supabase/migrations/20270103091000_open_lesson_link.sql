-- New lesson without a student (22 payments and booking, "One link for a free lesson").
--
-- 1. A free one-off lesson with nobody on it gets one shared link. A person opens it, types their name and becomes
--    a name-only student on that lesson, with their own personal link from then on.
-- 2. Students can be added to, or all removed from, a one-off lesson after it is made.
-- 3. Asking for a person's join link twice no longer replaces the first one.
-- 4. A lesson with a shared link is not recorded: whoever joins by it has not consented.
--
-- Rollback: DROP FUNCTION public.join_lesson_by_open_link, public.create_lesson_open_link,
-- public.ensure_lesson_join_link, public.lesson_open_link_state, public.lesson_open_link_block;
-- DROP TABLE public.lesson_open_links; recreate set_lesson_students from 20261209090000_lessons_model.sql and
-- lesson_recording_decision from 20261211090000_classroom_model.sql.

CREATE TABLE public.lesson_open_links (
  id uuid PRIMARY KEY,
  school_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT lesson_open_links_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX lesson_open_links_one_active ON public.lesson_open_links (lesson_id) WHERE revoked_at IS NULL;

ALTER TABLE public.lesson_open_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.lesson_open_links FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.lesson_open_links TO service_role;

-- Why a lesson cannot be joined by a shared link, or NULL when it can. Only a free one-off lesson can, until two
-- hours after it ends.
CREATE OR REPLACE FUNCTION public.lesson_open_link_block(p_lesson_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lesson public.live_classes%ROWTYPE;
BEGIN
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id;
  IF NOT FOUND THEN RETURN 'unknown'; END IF;
  IF v_lesson.status = 'cancelled' THEN RETURN 'cancelled'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.courses course WHERE course.id = v_lesson.course_id AND course.kind = 'lesson_only') THEN
    RETURN 'not_open';
  END IF;
  IF EXISTS (SELECT 1 FROM public.payment_offers offer WHERE offer.lesson_id = p_lesson_id AND offer.status <> 'revoked') THEN
    RETURN 'paid';
  END IF;
  IF NOT (v_lesson.status IN ('starting', 'ready', 'live', 'ending') OR (v_lesson.lesson_started_at IS NOT NULL AND v_lesson.ended_at IS NULL))
     AND pg_catalog.now() > COALESCE(v_lesson.ended_at, v_lesson.scheduled_at + v_lesson.duration_minutes * interval '1 minute') + interval '2 hours' THEN
    RETURN 'expired';
  END IF;
  RETURN NULL;
END;
$$;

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
  RETURN pg_catalog.jsonb_build_object('valid', v_reason IS NULL, 'reason', v_reason, 'lesson_id', v_link.lesson_id, 'school_id', v_link.school_id);
END;
$$;

-- The lesson's shared link. Returns the link id to build the URL from, or NULL when the lesson has none and should
-- not get one by itself (it already has students). p_replace stops the old link and makes a new one.
CREATE OR REPLACE FUNCTION public.create_lesson_open_link(
  p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_link_id uuid, p_token_hash text, p_replace boolean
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

  UPDATE public.lesson_open_links SET revoked_at = pg_catalog.now() WHERE lesson_id = p_lesson_id AND revoked_at IS NULL;
  INSERT INTO public.lesson_open_links (id, school_id, lesson_id, token_hash, created_by)
  VALUES (p_link_id, p_school_id, p_lesson_id, p_token_hash, p_actor_id);
  RETURN p_link_id;
END;
$$;

-- A person joins by the shared link: a new name-only student, on this lesson only, with their own personal link.
CREATE OR REPLACE FUNCTION public.join_lesson_by_open_link(
  p_token_hash text, p_first_name text, p_last_name text, p_link_id uuid, p_link_token_hash text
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

-- The person's link for a lesson, made only when there is none. Two messages about the same lesson can ask at the same
-- moment; issue_lesson_join_link alone would let the second one stop the link the first one is about to send.
CREATE OR REPLACE FUNCTION public.ensure_lesson_join_link(
  p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_person_id uuid, p_role text, p_link_id uuid, p_token_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_existing uuid;
BEGIN
  PERFORM 1 FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  SELECT id INTO v_existing FROM public.lesson_join_links
  WHERE lesson_id = p_lesson_id AND school_id = p_school_id AND person_id = p_person_id AND role = p_role AND revoked_at IS NULL;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;
  RETURN public.issue_lesson_join_link(p_school_id, p_actor_id, p_lesson_id, p_person_id, p_role, p_link_id, p_token_hash);
END;
$$;

-- As before for a course lesson. A one-off lesson has no course page to add people on, so here an admin may add any
-- student of the account, and the lesson may be left with nobody on it.
CREATE OR REPLACE FUNCTION public.set_lesson_students(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_student_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_students uuid[] := ARRAY(SELECT DISTINCT student FROM pg_catalog.unnest(COALESCE(p_student_ids, '{}'::uuid[])) AS student);
  v_student uuid;
  v_one_off boolean;
  v_added integer;
  v_removed integer;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.course_id IS NULL OR v_lesson.status <> 'scheduled' THEN RAISE EXCEPTION 'LESSON_NOT_EDITABLE'; END IF;
  v_one_off := EXISTS (SELECT 1 FROM public.courses course WHERE course.id = v_lesson.course_id AND course.kind = 'lesson_only');

  IF v_one_off AND v_role = 'admin' THEN
    FOREACH v_student IN ARRAY v_students LOOP
      CONTINUE WHEN EXISTS (SELECT 1 FROM public.enrolments WHERE school_id = p_school_id AND course_id = v_lesson.course_id AND student_id = v_student);
      IF NOT EXISTS (
        SELECT 1 FROM public.user_profiles profile
        WHERE profile.id = v_student AND profile.is_active IS TRUE
          AND (
            (profile.role = 'student' AND profile.school_id = p_school_id)
            OR EXISTS (SELECT 1 FROM public.account_memberships membership
                       WHERE membership.person_id = v_student AND membership.school_id = p_school_id
                         AND membership.role = 'learner' AND membership.status = 'active')
          )
      ) THEN
        RAISE EXCEPTION 'STUDENT_NOT_FOUND';
      END IF;
      INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
      VALUES (v_student, p_school_id, 'active', 'admin_import')
      ON CONFLICT (student_id, school_id) DO UPDATE
        SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now()
        WHERE public.student_centre_memberships.status <> 'active';
      INSERT INTO public.enrolments (school_id, student_id, course_id, payment_id, source, granted_by, imported_at)
      VALUES (p_school_id, v_student, v_lesson.course_id, NULL, 'admin_import', p_actor_id, pg_catalog.now());
    END LOOP;
  END IF;

  IF pg_catalog.cardinality(v_students) = 0 AND NOT v_one_off THEN RAISE EXCEPTION 'STUDENT_REQUIRED'; END IF;
  IF (SELECT pg_catalog.count(DISTINCT enrolment.student_id) FROM public.enrolments enrolment
      WHERE enrolment.school_id = p_school_id AND enrolment.course_id = v_lesson.course_id AND enrolment.student_id = ANY (v_students))
     <> pg_catalog.cardinality(v_students) THEN
    RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE';
  END IF;

  UPDATE public.lesson_students SET removed_at = pg_catalog.now()
  WHERE lesson_id = p_lesson_id AND school_id = p_school_id AND removed_at IS NULL AND NOT (student_id = ANY (v_students));
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  UPDATE public.live_classes SET students_managed = true WHERE id = p_lesson_id AND NOT students_managed;

  WITH put AS (
    INSERT INTO public.lesson_students (school_id, lesson_id, student_id, added_by)
    SELECT p_school_id, p_lesson_id, student, p_actor_id FROM pg_catalog.unnest(v_students) AS student
    ON CONFLICT (lesson_id, student_id) DO UPDATE SET removed_at = NULL, added_at = pg_catalog.now(), added_by = p_actor_id
      WHERE public.lesson_students.removed_at IS NOT NULL
    RETURNING 1
  )
  SELECT pg_catalog.count(*) INTO v_added FROM put;

  IF v_added > 0 OR v_removed > 0 THEN
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
    VALUES (p_school_id, p_lesson_id, 'students_changed', p_actor_id, pg_catalog.jsonb_build_object('added', v_added, 'removed', v_removed));
  END IF;
  RETURN pg_catalog.jsonb_build_object('added', v_added, 'removed', v_removed);
END;
$$;

-- As before, plus: a lesson with a shared link is never recorded.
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
  IF pg_catalog.cardinality(v_students) = 0 THEN
    RETURN pg_catalog.jsonb_build_object('decision', 'consent_missing', 'missing_student_ids', '[]'::jsonb);
  END IF;

  v_missing := ARRAY(
    SELECT student FROM pg_catalog.unnest(v_students) AS student
    WHERE NOT EXISTS (SELECT 1 FROM public.student_details details
                      WHERE details.school_id = p_school_id AND details.student_id = student AND details.recording_consent)
    ORDER BY student
  );
  IF pg_catalog.cardinality(v_missing) > 0
     OR EXISTS (SELECT 1 FROM public.lesson_open_links link WHERE link.lesson_id = p_lesson_id AND link.revoked_at IS NULL) THEN
    RETURN pg_catalog.jsonb_build_object('decision', 'consent_missing', 'missing_student_ids', pg_catalog.to_jsonb(v_missing));
  END IF;
  RETURN pg_catalog.jsonb_build_object('decision', 'recorded', 'missing_student_ids', '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.lesson_open_link_block(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_open_link_state(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_lesson_open_link(uuid, uuid, uuid, uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.join_lesson_by_open_link(text, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ensure_lesson_join_link(uuid, uuid, uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_lesson_students(uuid, uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_recording_decision(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_open_link_block(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_open_link_state(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.create_lesson_open_link(uuid, uuid, uuid, uuid, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.join_lesson_by_open_link(text, text, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.ensure_lesson_join_link(uuid, uuid, uuid, uuid, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_lesson_students(uuid, uuid, uuid, uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_recording_decision(uuid, uuid) TO service_role;
