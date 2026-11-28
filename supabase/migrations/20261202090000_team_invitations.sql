-- Tutors and team (19 TM-03, TM-08, TM-11; user-flows D-23). Team members are
-- invited as admins, and a person can decline an invitation: the admin then
-- sees "Invite declined" on the row with Invite again.

ALTER TABLE public.account_invitations
  DROP CONSTRAINT IF EXISTS account_invitations_role_check;
ALTER TABLE public.account_invitations
  ADD CONSTRAINT account_invitations_role_check
  CHECK (role IN ('tutor', 'student', 'admin'));

ALTER TABLE public.account_invitations
  DROP CONSTRAINT IF EXISTS account_invitations_status_check;
ALTER TABLE public.account_invitations
  ADD CONSTRAINT account_invitations_status_check
  CHECK (status IN ('pending', 'accepted', 'expired', 'revoked', 'declined'));

ALTER TABLE public.account_invitations
  DROP CONSTRAINT IF EXISTS account_invitations_student_profile;
ALTER TABLE public.account_invitations
  ADD CONSTRAINT account_invitations_student_profile CHECK (
    (role = 'student' AND student_profile_id IS NOT NULL)
    OR (role IN ('tutor', 'admin') AND student_profile_id IS NULL)
  );

-- Same body as 20261120090900 with the admin role allowed. Only tutors write
-- the legacy tutor_invites listing row.
CREATE OR REPLACE FUNCTION public.issue_account_invitation(
  p_school_id uuid,
  p_invited_by uuid,
  p_role text,
  p_email text,
  p_token_hash text,
  p_expires_at timestamptz,
  p_student_profile_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := pg_catalog.lower(pg_catalog.btrim(p_email));
  v_tutor_invite_id uuid;
  v_invitation_id uuid;
  v_student public.user_profiles%ROWTYPE;
BEGIN
  IF p_role NOT IN ('tutor', 'student', 'admin') THEN RAISE EXCEPTION 'INVALID_INVITATION_ROLE'; END IF;
  IF v_email IS NULL OR v_email = '' THEN RAISE EXCEPTION 'INVITATION_EMAIL_REQUIRED'; END IF;

  IF p_role = 'student' THEN
    SELECT * INTO v_student
    FROM public.user_profiles
    WHERE id = p_student_profile_id
      AND role = 'student'
      AND (
        school_id = p_school_id
        OR EXISTS (
          SELECT 1 FROM public.student_centre_memberships m
          WHERE m.student_id = p_student_profile_id AND m.school_id = p_school_id AND m.status = 'active'
        )
      )
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'STUDENT_NOT_FOUND'; END IF;
    IF v_student.onboarding_status = 'active' THEN RAISE EXCEPTION 'STUDENT_ACTIVE'; END IF;
    IF v_student.email IS NULL OR pg_catalog.lower(pg_catalog.btrim(v_student.email)) <> v_email THEN
      RAISE EXCEPTION 'INVITATION_EMAIL_MISMATCH';
    END IF;
  ELSIF p_role = 'tutor' THEN
    UPDATE public.tutor_invites
    SET status = CASE WHEN expires_at > pg_catalog.now() THEN 'revoked' ELSE 'expired' END,
        updated_at = pg_catalog.now()
    WHERE school_id = p_school_id AND email = v_email AND status = 'pending';
  END IF;

  UPDATE public.account_invitations
  SET status = 'revoked', updated_at = pg_catalog.now()
  WHERE school_id = p_school_id
    AND role = p_role
    AND pg_catalog.lower(email) = v_email
    AND status = 'pending';

  IF p_role = 'tutor' THEN
    INSERT INTO public.tutor_invites (school_id, email, invited_by, status, expires_at)
    VALUES (p_school_id, v_email, p_invited_by, 'pending', p_expires_at)
    RETURNING id INTO v_tutor_invite_id;
  END IF;

  INSERT INTO public.account_invitations
    (school_id, invited_by, role, email, token_hash, status, expires_at,
     student_profile_id, tutor_invite_id, metadata)
  VALUES
    (p_school_id, p_invited_by, p_role, v_email, p_token_hash, 'pending', p_expires_at,
     CASE WHEN p_role = 'student' THEN p_student_profile_id ELSE NULL END,
     v_tutor_invite_id, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO v_invitation_id;

  IF p_role = 'student' THEN
    UPDATE public.user_profiles SET onboarding_status = 'invited', updated_at = pg_catalog.now()
    WHERE id = p_student_profile_id;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'invitation_id', v_invitation_id,
    'tutor_invite_id', v_tutor_invite_id,
    'email', v_email,
    'expires_at', p_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.issue_account_invitation(uuid, uuid, text, text, text, timestamptz, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_account_invitation(uuid, uuid, text, text, text, timestamptz, uuid, jsonb) TO service_role;

-- A person declines an invitation by its link. Final for that link; the admin
-- can invite again. Returns the resulting status (declined, or the status the
-- link already had).
CREATE OR REPLACE FUNCTION public.decline_account_invitation(p_token_hash text)
RETURNS text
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
  IF invitation.status <> 'pending' THEN RETURN invitation.status; END IF;
  IF invitation.expires_at <= pg_catalog.now() THEN RETURN 'expired'; END IF;
  IF invitation.role = 'student' THEN RETURN 'pending'; END IF;

  UPDATE public.account_invitations
  SET status = 'declined', updated_at = pg_catalog.now()
  WHERE id = invitation.id;
  IF invitation.tutor_invite_id IS NOT NULL THEN
    UPDATE public.tutor_invites
    SET status = 'revoked', updated_at = pg_catalog.now()
    WHERE id = invitation.tutor_invite_id AND status = 'pending';
  END IF;
  RETURN 'declined';
END;
$$;

REVOKE ALL ON FUNCTION public.decline_account_invitation(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.decline_account_invitation(text) TO service_role;

-- An admin invitation (Team member) registers the person into the inviting account, like a tutor.
CREATE OR REPLACE FUNCTION public.register_user_profile(
  p_role text,
  p_supabase_auth_id uuid,
  p_email text,
  p_first_name text,
  p_last_name text,
  p_invitation_token_hash text DEFAULT NULL,
  p_intent_token_hash text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation public.account_invitations%ROWTYPE;
  v_school_id uuid;
  v_profile public.user_profiles%ROWTYPE;
  v_next integer;
  v_code text;
  v_constraint text;
  v_attempt integer := 0;
BEGIN
  IF p_role NOT IN ('admin', 'tutor', 'student') THEN RAISE EXCEPTION 'INVALID_ROLE'; END IF;
  v_code := CASE p_role WHEN 'admin' THEN 'ADM' WHEN 'tutor' THEN 'TUT' ELSE 'STU' END;

  IF p_invitation_token_hash IS NOT NULL THEN
    v_invitation := public.consume_account_invitation(p_invitation_token_hash, p_email, p_supabase_auth_id);
    IF v_invitation.status <> 'accepted' THEN
      RETURN pg_catalog.jsonb_build_object('status', v_invitation.status);
    END IF;
    IF v_invitation.role <> p_role THEN RAISE EXCEPTION 'INVITATION_ROLE_MISMATCH'; END IF;
    IF p_role IN ('tutor', 'admin') THEN v_school_id := v_invitation.school_id; END IF;
  END IF;

  IF p_role = 'tutor' AND v_school_id IS NULL THEN RAISE EXCEPTION 'TUTOR_INVITATION_REQUIRED'; END IF;

  IF p_intent_token_hash IS NOT NULL THEN
    UPDATE public.registration_intents
    SET consumed_at = pg_catalog.now(), consumed_by = p_supabase_auth_id
    WHERE token_hash = p_intent_token_hash
      AND kind = 'student'
      AND consumed_at IS NULL
      AND expires_at > pg_catalog.now();
    IF NOT FOUND THEN RAISE EXCEPTION 'REGISTRATION_INTENT_INVALID'; END IF;
  END IF;

  LOOP
    v_attempt := v_attempt + 1;
    IF v_attempt > 10 THEN RAISE EXCEPTION 'ID_ALLOCATION_UNAVAILABLE'; END IF;
    v_next := public.increment_user_sequence(p_role);
    IF v_next IS NULL THEN RAISE EXCEPTION 'ID_ALLOCATION_UNAVAILABLE'; END IF;
    BEGIN
      INSERT INTO public.user_profiles
        (supabase_auth_id, role, school_id, kanvise_user_id, first_name, last_name, email)
      VALUES
        (p_supabase_auth_id, p_role, v_school_id,
         'KNV-' || v_code || '-' || pg_catalog.lpad(v_next::text, 5, '0'),
         p_first_name, p_last_name, p_email)
      RETURNING * INTO v_profile;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint IS NULL OR v_constraint NOT LIKE '%kanvise_user_id%' THEN RAISE; END IF;
    END;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object('status', 'created', 'profile', pg_catalog.to_jsonb(v_profile));
END;
$$;

REVOKE ALL ON FUNCTION public.register_user_profile(text, uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_user_profile(text, uuid, text, text, text, text, text) TO service_role;

-- Staff memberships follow the staff profile: joining an account (an accepted
-- tutor or team invitation, or a first account) creates or reopens the active
-- membership, and leaving it (school_id cleared by remove_user_from_school)
-- revokes the membership and the teaching flag. Idempotent, so it is safe when
-- another path already wrote the row.
CREATE OR REPLACE FUNCTION public.sync_staff_membership_from_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.school_id IS NOT NULL
     AND OLD.role IN ('admin', 'tutor')
     AND (NEW.school_id IS DISTINCT FROM OLD.school_id OR NEW.is_active IS NOT TRUE) THEN
    UPDATE public.account_memberships
    SET status = 'revoked', can_teach = false, revoked_at = pg_catalog.now(), updated_at = pg_catalog.now()
    WHERE person_id = OLD.id AND school_id = OLD.school_id
      AND role IN ('admin', 'tutor') AND status = 'active';
  END IF;

  IF NEW.school_id IS NOT NULL AND NEW.role IN ('admin', 'tutor') AND NEW.is_active IS TRUE THEN
    INSERT INTO public.account_memberships (person_id, school_id, role, status, source, joined_at, updated_at)
    VALUES (NEW.id, NEW.school_id, NEW.role, 'active', 'invitation', pg_catalog.now(), pg_catalog.now())
    ON CONFLICT (person_id, school_id) DO UPDATE
    SET role = EXCLUDED.role,
        status = 'active',
        revoked_at = NULL,
        updated_at = pg_catalog.now()
    WHERE public.account_memberships.status <> 'active'
       OR (public.account_memberships.role <> EXCLUDED.role
           -- An active admin membership is never downgraded by a stale tutor profile role.
           AND NOT (public.account_memberships.role = 'admin' AND EXCLUDED.role = 'tutor'));
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_staff_membership_from_profile() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_staff_membership_from_profile() TO service_role;

DROP TRIGGER IF EXISTS sync_staff_membership_from_profile ON public.user_profiles;
CREATE TRIGGER sync_staff_membership_from_profile
AFTER INSERT OR UPDATE OF school_id, role, is_active ON public.user_profiles
FOR EACH ROW
EXECUTE FUNCTION public.sync_staff_membership_from_profile();
