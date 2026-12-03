-- Product course commands (04 CW-3, CRS-03). Each is one transaction, so the
-- course page never shows a half-made course or loses its last tutor.
--
-- New functions (SECURITY DEFINER, search_path empty, service_role only):
--   public.course_tutor_is_eligible(uuid, uuid)
--       true for a person with an active tutor membership in the account, or an
--       active admin membership with can_teach. The one rule every function here uses.
--   public.create_product_course(uuid, uuid, text, text, text, text, text, text, boolean, uuid[], uuid[])
--       creates the course, its tutors and its students together. Raises
--       TUTOR_REQUIRED, STUDENT_REQUIRED, TUTOR_NOT_ELIGIBLE, STUDENT_NOT_FOUND.
--       A slug already used in the account raises 23505 and nothing is saved.
--   public.delete_product_course(uuid, uuid)
--       deletes a course unless a lesson on it has started or finished, or a
--       lesson summary exists. Returns 'deleted', 'taught' or 'not_found'. The
--       database would otherwise delete the lessons too (every table that
--       points at courses cascades), so the rule is enforced here.
--   public.add_course_tutors(uuid, uuid, uuid, uuid[])
--       adds tutors to an active product course (not the sample). Safe to repeat.
--   public.remove_course_tutor(uuid, uuid, uuid)
--       removes one tutor. Returns 'removed', 'last_tutor', 'has_lessons' or
--       'not_found'. A course keeps at least one tutor, and a tutor with lessons
--       still to teach on it is not removed.
--
-- Rollback (deploy the previous API first):
--   DROP FUNCTION IF EXISTS public.remove_course_tutor(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.add_course_tutors(uuid, uuid, uuid, uuid[]);
--   DROP FUNCTION IF EXISTS public.delete_product_course(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.create_product_course(uuid, uuid, text, text, text, text, text, text, boolean, uuid[], uuid[]);
--   DROP FUNCTION IF EXISTS public.course_tutor_is_eligible(uuid, uuid);
-- Nothing is stored by this migration.

CREATE OR REPLACE FUNCTION public.course_tutor_is_eligible(p_school_id uuid, p_person_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.account_memberships membership
    JOIN public.user_profiles person ON person.id = membership.person_id
    WHERE membership.person_id = p_person_id
      AND membership.school_id = p_school_id
      AND membership.status = 'active'
      AND (membership.role = 'tutor' OR (membership.role = 'admin' AND membership.can_teach))
      AND person.is_active IS TRUE
  );
$$;

REVOKE ALL ON FUNCTION public.course_tutor_is_eligible(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.course_tutor_is_eligible(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.create_product_course(
  p_school_id uuid,
  p_created_by uuid,
  p_name text,
  p_slug text,
  p_subject text,
  p_level text,
  p_colour text,
  p_description text,
  p_is_trial boolean,
  p_tutor_ids uuid[],
  p_student_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_course_id uuid;
  v_tutor uuid;
  v_students jsonb;
BEGIN
  IF p_tutor_ids IS NULL OR pg_catalog.cardinality(p_tutor_ids) = 0 THEN RAISE EXCEPTION 'TUTOR_REQUIRED'; END IF;
  IF p_student_ids IS NULL OR pg_catalog.cardinality(p_student_ids) = 0 THEN RAISE EXCEPTION 'STUDENT_REQUIRED'; END IF;

  FOR v_tutor IN SELECT DISTINCT pg_catalog.unnest(p_tutor_ids) LOOP
    IF NOT public.course_tutor_is_eligible(p_school_id, v_tutor) THEN RAISE EXCEPTION 'TUTOR_NOT_ELIGIBLE'; END IF;
  END LOOP;

  INSERT INTO public.courses
    (school_id, kind, name, slug, subject, level, colour, description, is_trial, is_published, created_by)
  VALUES
    (p_school_id, 'course', pg_catalog.btrim(p_name), p_slug, p_subject, p_level, p_colour, p_description,
     COALESCE(p_is_trial, false), false, p_created_by)
  RETURNING id INTO v_course_id;

  INSERT INTO public.tutor_course_assignments (school_id, tutor_id, course_id, assigned_by)
  SELECT DISTINCT p_school_id, tutor_id, v_course_id, p_created_by
  FROM pg_catalog.unnest(p_tutor_ids) AS tutor_id;

  v_students := public.attach_students_to_course(p_school_id, p_created_by, v_course_id, p_student_ids);
  IF (v_students ->> 'skipped')::integer > 0 THEN RAISE EXCEPTION 'STUDENT_NOT_FOUND'; END IF;

  RETURN pg_catalog.jsonb_build_object(
    'course_id', v_course_id,
    'enrolled', (v_students ->> 'enrolled')::integer,
    'pending', (v_students ->> 'pending')::integer
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_product_course(uuid, uuid, text, text, text, text, text, text, boolean, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_product_course(uuid, uuid, text, text, text, text, text, text, boolean, uuid[], uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.delete_product_course(p_school_id uuid, p_course_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_course public.courses%ROWTYPE;
BEGIN
  SELECT * INTO v_course
  FROM public.courses
  WHERE id = p_course_id AND school_id = p_school_id
  FOR UPDATE;
  IF NOT FOUND OR v_course.kind <> 'course' THEN RETURN 'not_found'; END IF;

  -- Share-lock the lessons first: a lesson that starts at this moment waits
  -- for this transaction, so the check below cannot miss it.
  PERFORM 1 FROM public.live_classes WHERE course_id = p_course_id AND school_id = p_school_id FOR SHARE;

  IF EXISTS (
    SELECT 1 FROM public.live_classes
    WHERE course_id = p_course_id AND school_id = p_school_id
      AND status NOT IN ('scheduled', 'cancelled')
  ) OR EXISTS (
    SELECT 1 FROM public.live_class_recaps
    WHERE course_id = p_course_id AND school_id = p_school_id
  ) THEN
    RETURN 'taught';
  END IF;

  DELETE FROM public.courses WHERE id = p_course_id AND school_id = p_school_id;
  RETURN 'deleted';
END;
$$;

REVOKE ALL ON FUNCTION public.delete_product_course(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_product_course(uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.add_course_tutors(
  p_school_id uuid,
  p_course_id uuid,
  p_assigned_by uuid,
  p_tutor_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_course public.courses%ROWTYPE;
  v_tutor uuid;
  v_added integer;
BEGIN
  IF p_tutor_ids IS NULL OR pg_catalog.cardinality(p_tutor_ids) = 0 THEN RAISE EXCEPTION 'TUTOR_REQUIRED'; END IF;

  SELECT * INTO v_course
  FROM public.courses
  WHERE id = p_course_id AND school_id = p_school_id
  FOR SHARE;
  IF NOT FOUND OR v_course.kind <> 'course' OR v_course.is_sample OR v_course.status <> 'active' THEN
    RAISE EXCEPTION 'COURSE_NOT_AVAILABLE';
  END IF;

  FOR v_tutor IN SELECT DISTINCT pg_catalog.unnest(p_tutor_ids) LOOP
    IF NOT public.course_tutor_is_eligible(p_school_id, v_tutor) THEN RAISE EXCEPTION 'TUTOR_NOT_ELIGIBLE'; END IF;
  END LOOP;

  INSERT INTO public.tutor_course_assignments (school_id, tutor_id, course_id, assigned_by)
  SELECT DISTINCT p_school_id, tutor_id, p_course_id, p_assigned_by
  FROM pg_catalog.unnest(p_tutor_ids) AS tutor_id
  ON CONFLICT (tutor_id, course_id) DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;
  RETURN v_added;
END;
$$;

REVOKE ALL ON FUNCTION public.add_course_tutors(uuid, uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_course_tutors(uuid, uuid, uuid, uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.remove_course_tutor(p_school_id uuid, p_course_id uuid, p_tutor_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_course public.courses%ROWTYPE;
BEGIN
  -- The course row lock makes two removals at once take turns, so the count below is true.
  SELECT * INTO v_course
  FROM public.courses
  WHERE id = p_course_id AND school_id = p_school_id
  FOR UPDATE;
  IF NOT FOUND OR v_course.kind <> 'course' THEN RETURN 'not_found'; END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.tutor_course_assignments
    WHERE school_id = p_school_id AND course_id = p_course_id AND tutor_id = p_tutor_id
  ) THEN
    RETURN 'not_found';
  END IF;

  IF (SELECT pg_catalog.count(*) FROM public.tutor_course_assignments
      WHERE school_id = p_school_id AND course_id = p_course_id) <= 1 THEN
    RETURN 'last_tutor';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.live_classes
    WHERE school_id = p_school_id AND course_id = p_course_id AND tutor_id = p_tutor_id
      AND status = 'scheduled' AND scheduled_at >= pg_catalog.now()
  ) THEN
    RETURN 'has_lessons';
  END IF;

  DELETE FROM public.tutor_course_assignments
  WHERE school_id = p_school_id AND course_id = p_course_id AND tutor_id = p_tutor_id;
  RETURN 'removed';
END;
$$;

REVOKE ALL ON FUNCTION public.remove_course_tutor(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_course_tutor(uuid, uuid, uuid) TO service_role;
