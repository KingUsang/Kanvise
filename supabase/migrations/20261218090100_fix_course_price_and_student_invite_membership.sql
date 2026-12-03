-- Fix two staging blockers discovered by E2E testing:
-- 1. create_product_course omitted courses.price (NOT NULL, no default), causing POST /course-hub 503.
-- 2. consume_account_invitation did not create/reactivate student_centre_memberships for accepted
--    student invitations, leaving newly accepted students with no account_memberships row (400 ACCOUNT_CONTEXT_REQUIRED).
--
-- Rollback: restore previous create_product_course (without price) and consume_account_invitation
-- from 20261206090150_product_course_commands.sql / 20261206090100_pending_course_enrolments.sql.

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

  -- Billing is out of the build (00-decisions §19), so new product courses start at price = 0.
  INSERT INTO public.courses
    (school_id, kind, name, slug, subject, level, colour, description, is_trial, is_published, price, created_by)
  VALUES
    (p_school_id, 'course', pg_catalog.btrim(p_name), p_slug, p_subject, p_level, p_colour, p_description,
     COALESCE(p_is_trial, false), false, 0, p_created_by)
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

CREATE OR REPLACE FUNCTION public.consume_account_invitation(
  p_token_hash text,
  p_email text,
  p_supabase_auth_id uuid
)
RETURNS public.account_invitations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  invitation public.account_invitations%ROWTYPE;
BEGIN
  SELECT * INTO invitation
  FROM public.account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_NOT_FOUND'; END IF;
  IF pg_catalog.lower(invitation.email) <> pg_catalog.lower(pg_catalog.btrim(p_email)) THEN
    RAISE EXCEPTION 'INVITATION_EMAIL_MISMATCH';
  END IF;
  IF invitation.status = 'accepted' AND invitation.supabase_auth_id = p_supabase_auth_id THEN
    RETURN invitation;
  END IF;
  IF invitation.status = 'pending' AND invitation.expires_at <= pg_catalog.now() THEN
    UPDATE public.account_invitations
    SET status = 'expired', updated_at = pg_catalog.now()
    WHERE id = invitation.id
    RETURNING * INTO invitation;
    IF invitation.tutor_invite_id IS NOT NULL THEN
      UPDATE public.tutor_invites
      SET status = 'expired', updated_at = pg_catalog.now()
      WHERE id = invitation.tutor_invite_id AND status = 'pending';
    END IF;
    RETURN invitation;
  END IF;
  IF invitation.status <> 'pending' THEN RAISE EXCEPTION 'INVITATION_NOT_PENDING'; END IF;
  IF invitation.supabase_auth_id IS NOT NULL AND invitation.supabase_auth_id <> p_supabase_auth_id THEN
    RAISE EXCEPTION 'INVITATION_AUTH_USER_MISMATCH';
  END IF;

  IF invitation.role = 'student' THEN
    UPDATE public.user_profiles
    SET supabase_auth_id = p_supabase_auth_id
    WHERE id = invitation.student_profile_id
      AND role = 'student'
      AND (supabase_auth_id IS NULL OR supabase_auth_id = p_supabase_auth_id);
    IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_PROFILE_MISMATCH'; END IF;

    -- Ensure the learner membership exists and is active (its trigger syncs account_memberships).
    INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
    VALUES (invitation.student_profile_id, invitation.school_id, 'active', 'admin_import')
    ON CONFLICT (student_id, school_id) DO UPDATE
      SET status = 'active', revoked_at = NULL, joined_at = pg_catalog.now(), updated_at = pg_catalog.now()
      WHERE public.student_centre_memberships.status <> 'active';

    INSERT INTO public.enrolments
      (school_id, student_id, programme_id, payment_id, source, granted_by, imported_at)
    SELECT pending.school_id, pending.student_profile_id, pending.programme_id,
      NULL, 'admin_import', pending.invited_by, pg_catalog.now()
    FROM public.pending_student_enrolments pending
    WHERE pending.student_profile_id = invitation.student_profile_id
      AND pending.school_id = invitation.school_id
      AND pending.programme_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.enrolments enrolled
        WHERE enrolled.student_id = pending.student_profile_id
          AND enrolled.programme_id = pending.programme_id
      );

    INSERT INTO public.enrolments
      (school_id, student_id, course_id, payment_id, source, granted_by, imported_at)
    SELECT pending.school_id, pending.student_profile_id, pending.course_id,
      NULL, 'admin_import', pending.invited_by, pg_catalog.now()
    FROM public.pending_student_enrolments pending
    WHERE pending.student_profile_id = invitation.student_profile_id
      AND pending.school_id = invitation.school_id
      AND pending.course_id IS NOT NULL
    ON CONFLICT (student_id, course_id) WHERE source = 'admin_import' AND course_id IS NOT NULL DO NOTHING;

    DELETE FROM public.pending_student_enrolments
    WHERE student_profile_id = invitation.student_profile_id
      AND school_id = invitation.school_id;
  END IF;

  UPDATE public.account_invitations
  SET status = 'accepted', accepted_at = pg_catalog.now(), updated_at = pg_catalog.now(),
      supabase_auth_id = p_supabase_auth_id
  WHERE id = invitation.id
  RETURNING * INTO invitation;

  IF invitation.tutor_invite_id IS NOT NULL THEN
    UPDATE public.tutor_invites
    SET status = 'accepted', accepted_at = pg_catalog.now(), updated_at = pg_catalog.now(),
        supabase_auth_id = p_supabase_auth_id
    WHERE id = invitation.tutor_invite_id
      AND (status = 'pending' OR (status = 'accepted' AND supabase_auth_id = p_supabase_auth_id));
  END IF;

  RETURN invitation;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_account_invitation(text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_account_invitation(text, text, uuid) TO service_role;

-- Backfill learner memberships for already-accepted student invitations missing a membership row.
INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
SELECT DISTINCT inv.student_profile_id, inv.school_id, 'active', 'admin_import'
FROM public.account_invitations inv
JOIN public.user_profiles up ON up.id = inv.student_profile_id
WHERE inv.role = 'student'
  AND inv.status = 'accepted'
  AND inv.student_profile_id IS NOT NULL
  AND up.is_active IS TRUE
ON CONFLICT (student_id, school_id) DO NOTHING;
