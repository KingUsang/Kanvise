-- Create another account (01 SH-07, 02 ONB-12). A signed-in person starts a
-- second tutoring account with the same login. The account, the person's admin
-- membership and the onboarding answers are written together, so a failure
-- leaves nothing behind. The person's profile and any first account are not
-- touched: the account in use comes from account_memberships.
--
-- The owner of an independent account teaches (can_teach is turned on by the
-- default_independent_admin_can_teach trigger). An agency owner starts as an
-- admin only and adds themselves as a tutor later (19 TM-10).

CREATE OR REPLACE FUNCTION public.create_additional_account(
  p_person_id uuid,
  p_name text,
  p_account_type text,
  p_slug text,
  p_answers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_person public.user_profiles%ROWTYPE;
  v_school public.schools%ROWTYPE;
BEGIN
  IF p_account_type NOT IN ('independent', 'centre') THEN RAISE EXCEPTION 'INVALID_ACCOUNT_TYPE'; END IF;

  SELECT * INTO v_person
  FROM public.user_profiles
  WHERE id = p_person_id
  FOR UPDATE;
  IF NOT FOUND OR v_person.role = 'student' OR v_person.is_active IS NOT TRUE THEN
    RAISE EXCEPTION 'PERSON_NOT_ELIGIBLE';
  END IF;

  INSERT INTO public.schools (name, account_type, slug)
  VALUES (p_name, p_account_type, p_slug)
  RETURNING * INTO v_school;

  INSERT INTO public.account_memberships (person_id, school_id, role, status, source)
  VALUES (p_person_id, v_school.id, 'admin', 'active', 'api');

  INSERT INTO public.account_onboarding_answers
    (school_id, teaching_mode, audience, class_format, subjects, has_students, used_defaults, answered_by)
  VALUES (
    v_school.id,
    COALESCE(p_answers ->> 'teaching_mode', 'solo'),
    COALESCE(p_answers ->> 'audience', 'both'),
    COALESCE(p_answers ->> 'class_format', 'both'),
    COALESCE(ARRAY(SELECT pg_catalog.jsonb_array_elements_text(p_answers -> 'subjects')), '{}'),
    COALESCE((p_answers ->> 'has_students')::boolean, false),
    COALESCE((p_answers ->> 'used_defaults')::boolean, false),
    p_person_id
  );

  RETURN pg_catalog.jsonb_build_object('school', pg_catalog.to_jsonb(v_school));
END;
$$;

REVOKE ALL ON FUNCTION public.create_additional_account(uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_additional_account(uuid, text, text, text, jsonb) TO service_role;
