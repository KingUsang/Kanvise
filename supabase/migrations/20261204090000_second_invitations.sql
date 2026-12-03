-- One person, several accounts: invitations for people who already have a
-- Kanvise sign-in (tutor, team and second-tutor student invitations).
--
-- Accepting as an existing person adds or reopens a membership for the
-- person's existing profile. The profile itself (role, school_id,
-- onboarding_status) is never written by the new function, so nothing in the
-- person's other accounts changes. A student who already joined another
-- tutor's account is no longer attached silently: the roster import stages the
-- class and the person answers an invitation first.
--
-- Function-only migration. No table, column, constraint or trigger changes.
-- An invitation record whose metadata says "not_sent": true is a held record
-- (the API writes one for a person who must accept when invitations are off,
-- so the person shows in Students). The accept function refuses it. The marker
-- lives only in invitation metadata, so there is nothing to undo.
--
-- New function:
--   public.accept_account_invitation_for_person(text, uuid)
--
-- Replaced functions (same signatures, same SECURITY mode, same grants), with
-- the migration that holds the previous body:
--   public.import_roster_students      20261120090900_atomic_invitations_roster_registration.sql
--   public.issue_account_invitation    20261202090000_team_invitations.sql
--   public.cancel_student_invitation   20261120090900_atomic_invitations_roster_registration.sql
--   public.remove_user_from_school     20261104215120_atomic_account_removal_revocation.sql
--
-- Rollback: re-run the previous body of each replaced function from the
-- migration named above, then drop the new function with
--   DROP FUNCTION public.accept_account_invitation_for_person(text, uuid);
-- Nothing is stored by this migration, so no data needs to be undone.

-- ---------------------------------------------------------------------------
-- An existing person accepts an invitation. The person id comes from the
-- verified sign-in, never from the request body. Raises plain codes the API
-- maps; returns a status object for expired, declined and revoked links.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_account_invitation_for_person(
  p_token_hash text,
  p_person_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation public.account_invitations%ROWTYPE;
  v_person public.user_profiles%ROWTYPE;
  v_school public.schools%ROWTYPE;
  v_membership public.account_memberships%ROWTYPE;
  v_has_membership boolean;
  v_remaining uuid;
BEGIN
  SELECT * INTO v_invitation
  FROM public.account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVITATION_NOT_FOUND'; END IF;

  -- A record kept only so the person shows in the inviting account's list
  -- (invitations switched off at import). Nobody has its link, and it can
  -- never be accepted; sending an invitation later issues a new record.
  IF COALESCE(v_invitation.metadata ->> 'not_sent', '') = 'true' THEN
    RAISE EXCEPTION 'INVITATION_NOT_FOUND';
  END IF;

  SELECT * INTO v_person
  FROM public.user_profiles
  WHERE id = p_person_id
  FOR UPDATE;
  IF NOT FOUND
     OR v_person.is_active IS NOT TRUE
     OR v_person.supabase_auth_id IS NULL
     OR (v_person.role = 'student' AND v_person.onboarding_status <> 'active') THEN
    RAISE EXCEPTION 'PERSON_NOT_FOUND';
  END IF;

  IF v_person.email IS NULL
     OR pg_catalog.lower(pg_catalog.btrim(v_person.email)) <> pg_catalog.lower(pg_catalog.btrim(v_invitation.email)) THEN
    RAISE EXCEPTION 'INVITATION_EMAIL_MISMATCH';
  END IF;

  SELECT * INTO v_membership
  FROM public.account_memberships
  WHERE person_id = v_person.id AND school_id = v_invitation.school_id
  FOR UPDATE;
  v_has_membership := FOUND;

  IF v_invitation.status = 'accepted' THEN
    -- Replay: the same person answering the same link again changes nothing.
    IF v_invitation.supabase_auth_id IS NOT DISTINCT FROM v_person.supabase_auth_id
       AND v_has_membership AND v_membership.status = 'active' THEN
      SELECT * INTO v_school FROM public.schools WHERE id = v_invitation.school_id;
      SELECT membership.school_id INTO v_remaining
      FROM public.account_memberships membership
      JOIN public.schools school ON school.id = membership.school_id AND school.is_active IS TRUE
      WHERE membership.person_id = v_person.id
        AND membership.status = 'active'
        AND membership.school_id <> v_invitation.school_id
      ORDER BY membership.joined_at, membership.created_at
      LIMIT 1;
      RETURN pg_catalog.jsonb_build_object(
        'status', 'accepted',
        'role', v_invitation.role,
        'school_id', v_invitation.school_id,
        'school_name', v_school.name,
        'membership_id', v_membership.id,
        'remaining_school_id', v_remaining,
        'invited_by', v_invitation.invited_by,
        'metadata', v_invitation.metadata
      );
    END IF;
    RAISE EXCEPTION 'INVITATION_NOT_PENDING';
  END IF;

  IF v_invitation.status = 'pending' AND v_invitation.expires_at <= pg_catalog.now() THEN
    UPDATE public.account_invitations
    SET status = 'expired', updated_at = pg_catalog.now()
    WHERE id = v_invitation.id;
    IF v_invitation.tutor_invite_id IS NOT NULL THEN
      UPDATE public.tutor_invites
      SET status = 'expired', updated_at = pg_catalog.now()
      WHERE id = v_invitation.tutor_invite_id AND status = 'pending';
    END IF;
    RETURN pg_catalog.jsonb_build_object('status', 'expired');
  END IF;

  IF v_invitation.status <> 'pending' THEN
    -- declined, revoked or expired: report it, change nothing.
    RETURN pg_catalog.jsonb_build_object('status', v_invitation.status);
  END IF;

  IF v_invitation.supabase_auth_id IS NOT NULL
     AND v_invitation.supabase_auth_id <> v_person.supabase_auth_id THEN
    RAISE EXCEPTION 'INVITATION_AUTH_USER_MISMATCH';
  END IF;

  SELECT * INTO v_school FROM public.schools WHERE id = v_invitation.school_id;
  IF NOT FOUND OR v_school.is_active IS NOT TRUE THEN RAISE EXCEPTION 'ACCOUNT_UNAVAILABLE'; END IF;

  IF v_has_membership AND v_membership.status = 'suspended' THEN
    RAISE EXCEPTION 'MEMBERSHIP_SUSPENDED';
  END IF;

  IF v_invitation.role = 'student' THEN
    IF v_invitation.student_profile_id IS DISTINCT FROM v_person.id THEN
      RAISE EXCEPTION 'INVITATION_PROFILE_MISMATCH';
    END IF;
    -- One membership per person per account: a staff member here cannot also be a student here.
    IF v_has_membership AND v_membership.status = 'active' AND v_membership.role <> 'learner' THEN
      RAISE EXCEPTION 'INVITATION_ROLE_CONFLICT';
    END IF;

    -- A revoked staff row may carry no teaching flag into a learner row.
    IF v_has_membership AND v_membership.role <> 'learner' THEN
      UPDATE public.account_memberships
      SET can_teach = false, updated_at = pg_catalog.now()
      WHERE id = v_membership.id AND can_teach;
    END IF;

    -- The compatibility table is the write surface for learners; its trigger
    -- creates or reopens the account_memberships row.
    INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
    VALUES (v_person.id, v_invitation.school_id, 'active', 'admin_import')
    ON CONFLICT (student_id, school_id) DO UPDATE
      SET status = 'active', revoked_at = NULL, joined_at = pg_catalog.now(), updated_at = pg_catalog.now()
      WHERE public.student_centre_memberships.status <> 'active';

    INSERT INTO public.enrolments
      (school_id, student_id, programme_id, payment_id, source, granted_by, imported_at)
    SELECT pending.school_id, pending.student_profile_id, pending.programme_id,
      NULL, 'admin_import', pending.invited_by, pg_catalog.now()
    FROM public.pending_student_enrolments pending
    WHERE pending.student_profile_id = v_person.id
      AND pending.school_id = v_invitation.school_id
      AND NOT EXISTS (
        SELECT 1 FROM public.enrolments enrolled
        WHERE enrolled.student_id = pending.student_profile_id
          AND enrolled.programme_id = pending.programme_id
      );

    DELETE FROM public.pending_student_enrolments
    WHERE student_profile_id = v_person.id
      AND school_id = v_invitation.school_id;
  ELSIF v_invitation.role = 'tutor' THEN
    IF v_has_membership AND v_membership.status = 'active' AND v_membership.role = 'learner' THEN
      RAISE EXCEPTION 'INVITATION_ROLE_CONFLICT';
    END IF;

    IF NOT v_has_membership THEN
      INSERT INTO public.account_memberships (person_id, school_id, role, status, source, joined_at, updated_at)
      VALUES (v_person.id, v_invitation.school_id, 'tutor', 'active', 'invitation', pg_catalog.now(), pg_catalog.now());
    ELSIF v_membership.status = 'revoked' THEN
      UPDATE public.account_memberships
      SET role = 'tutor', status = 'active', can_teach = false, revoked_at = NULL,
          source = 'invitation', joined_at = pg_catalog.now(), updated_at = pg_catalog.now()
      WHERE id = v_membership.id;
    ELSIF v_membership.role = 'admin' THEN
      -- An admin invited to teach keeps the admin role and gains the teaching flag.
      UPDATE public.account_memberships
      SET can_teach = true, updated_at = pg_catalog.now()
      WHERE id = v_membership.id AND NOT can_teach;
    END IF;
  ELSIF v_invitation.role = 'admin' THEN
    IF v_has_membership AND v_membership.status = 'active' AND v_membership.role = 'learner' THEN
      RAISE EXCEPTION 'INVITATION_ROLE_CONFLICT';
    END IF;

    IF NOT v_has_membership THEN
      INSERT INTO public.account_memberships (person_id, school_id, role, status, source, joined_at, updated_at)
      VALUES (v_person.id, v_invitation.school_id, 'admin', 'active', 'invitation', pg_catalog.now(), pg_catalog.now());
    ELSIF v_membership.status = 'revoked' THEN
      UPDATE public.account_memberships
      SET role = 'admin', status = 'active', can_teach = false, revoked_at = NULL,
          source = 'invitation', joined_at = pg_catalog.now(), updated_at = pg_catalog.now()
      WHERE id = v_membership.id;
    ELSIF v_membership.role = 'tutor' THEN
      UPDATE public.account_memberships
      SET role = 'admin', can_teach = false, updated_at = pg_catalog.now()
      WHERE id = v_membership.id;
    END IF;
  ELSE
    RAISE EXCEPTION 'INVALID_INVITATION_ROLE';
  END IF;

  SELECT * INTO v_membership
  FROM public.account_memberships
  WHERE person_id = v_person.id AND school_id = v_invitation.school_id;

  UPDATE public.account_invitations
  SET status = 'accepted', accepted_at = pg_catalog.now(), updated_at = pg_catalog.now(),
      supabase_auth_id = v_person.supabase_auth_id
  WHERE id = v_invitation.id
  RETURNING * INTO v_invitation;

  IF v_invitation.tutor_invite_id IS NOT NULL THEN
    UPDATE public.tutor_invites
    SET status = 'accepted', accepted_at = pg_catalog.now(), updated_at = pg_catalog.now(),
        supabase_auth_id = v_person.supabase_auth_id
    WHERE id = v_invitation.tutor_invite_id
      AND (status = 'pending' OR (status = 'accepted' AND supabase_auth_id = v_person.supabase_auth_id));
  END IF;

  SELECT membership.school_id INTO v_remaining
  FROM public.account_memberships membership
  JOIN public.schools school ON school.id = membership.school_id AND school.is_active IS TRUE
  WHERE membership.person_id = v_person.id
    AND membership.status = 'active'
    AND membership.school_id <> v_invitation.school_id
  ORDER BY membership.joined_at, membership.created_at
  LIMIT 1;

  RETURN pg_catalog.jsonb_build_object(
    'status', 'accepted',
    'role', v_invitation.role,
    'school_id', v_invitation.school_id,
    'school_name', v_school.name,
    'membership_id', v_membership.id,
    'remaining_school_id', v_remaining,
    'invited_by', v_invitation.invited_by,
    'metadata', v_invitation.metadata
  );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_account_invitation_for_person(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_account_invitation_for_person(text, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Roster import. Previous body: 20261120090900. A person who already joined
-- another account is no longer attached here without an answer: the class is
-- staged as a pending enrolment and the row reports needs_acceptance, so the
-- API sends an invitation. The person's name is not echoed to this account.
-- Staff profiles of other accounts are allowed the same way. A staff member of
-- this account cannot also be a student of it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.import_roster_students(
  p_school_id uuid,
  p_invited_by uuid,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row jsonb;
  v_results jsonb := '[]'::jsonb;
  v_index integer;
  v_email text;
  v_programme uuid;
  v_profile public.user_profiles%ROWTYPE;
  v_created boolean;
  v_enrolled boolean;
  v_pending boolean;
  v_needs_acceptance boolean;
  v_joined boolean;
  v_learner_here boolean;
  v_next integer;
  v_inserted integer;
BEGIN
  IF p_rows IS NULL OR pg_catalog.jsonb_typeof(p_rows) <> 'array' OR pg_catalog.jsonb_array_length(p_rows) > 500 THEN
    RAISE EXCEPTION 'INVALID_IMPORT_BATCH';
  END IF;

  FOR v_index IN 0 .. pg_catalog.jsonb_array_length(p_rows) - 1 LOOP
    v_row := p_rows -> v_index;
    v_created := false;
    v_enrolled := false;
    v_pending := false;
    v_needs_acceptance := false;
    BEGIN
      v_email := pg_catalog.lower(pg_catalog.btrim(v_row ->> 'email'));
      v_programme := NULLIF(v_row ->> 'programme_id', '')::uuid;
      IF v_email IS NULL OR v_email = '' THEN RAISE EXCEPTION 'EMAIL_REQUIRED'; END IF;

      IF v_programme IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.programmes WHERE id = v_programme AND school_id = p_school_id
      ) THEN
        RAISE EXCEPTION 'PROGRAMME_NOT_FOUND';
      END IF;

      SELECT * INTO v_profile
      FROM public.user_profiles
      WHERE pg_catalog.lower(email) = v_email
      ORDER BY created_at
      LIMIT 1
      FOR UPDATE;

      IF FOUND THEN
        IF v_profile.role NOT IN ('student', 'admin', 'tutor') OR v_profile.is_active IS NOT TRUE THEN
          RAISE EXCEPTION 'NOT_ELIGIBLE';
        END IF;
        -- One membership per person per account: staff here cannot be a student here.
        IF EXISTS (
          SELECT 1 FROM public.account_memberships membership
          WHERE membership.person_id = v_profile.id
            AND membership.school_id = p_school_id
            AND membership.status = 'active'
            AND membership.role IN ('admin', 'tutor')
        ) OR (v_profile.role IN ('admin', 'tutor') AND v_profile.school_id IS NOT DISTINCT FROM p_school_id) THEN
          RAISE EXCEPTION 'NOT_ELIGIBLE';
        END IF;

        v_joined := v_profile.supabase_auth_id IS NOT NULL AND v_profile.onboarding_status = 'active';
        v_learner_here := EXISTS (
          SELECT 1 FROM public.account_memberships membership
          WHERE membership.person_id = v_profile.id
            AND membership.school_id = p_school_id
            AND membership.status = 'active'
            AND membership.role = 'learner'
        ) OR EXISTS (
          SELECT 1 FROM public.student_centre_memberships legacy
          WHERE legacy.student_id = v_profile.id
            AND legacy.school_id = p_school_id
            AND legacy.status = 'active'
        );

        IF v_profile.role <> 'student' THEN
          -- A staff profile has a sign-in and its own accounts. It becomes a
          -- student here only by accepting an invitation.
          IF NOT v_joined THEN RAISE EXCEPTION 'NOT_ELIGIBLE'; END IF;
          v_needs_acceptance := NOT v_learner_here;
        ELSIF v_joined
              AND NOT v_learner_here
              AND v_profile.school_id IS DISTINCT FROM p_school_id THEN
          v_needs_acceptance := true;
        ELSIF v_profile.school_id IS NULL THEN
          UPDATE public.user_profiles SET school_id = p_school_id, updated_at = pg_catalog.now()
          WHERE id = v_profile.id
          RETURNING * INTO v_profile;
        ELSIF v_profile.school_id <> p_school_id THEN
          INSERT INTO public.student_centre_memberships (student_id, school_id, status, source)
          VALUES (v_profile.id, p_school_id, 'active', 'admin_import')
          ON CONFLICT (student_id, school_id) DO UPDATE
            SET status = 'active', revoked_at = NULL, updated_at = pg_catalog.now()
            WHERE public.student_centre_memberships.status <> 'active';
        END IF;
      ELSE
        v_next := public.increment_user_sequence('student');
        IF v_next IS NULL THEN RAISE EXCEPTION 'ID_ALLOCATION_UNAVAILABLE'; END IF;
        INSERT INTO public.user_profiles
          (supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, phone,
           onboarding_status, onboarding_source, added_by)
        VALUES
          (NULL, p_school_id, 'student', 'KNV-STU-' || pg_catalog.lpad(v_next::text, 5, '0'),
           COALESCE(v_row ->> 'first_name', ''), COALESCE(v_row ->> 'last_name', ''), v_email,
           NULLIF(v_row ->> 'phone', ''), 'not_invited', 'admin_import', p_invited_by)
        RETURNING * INTO v_profile;
        v_created := true;
      END IF;

      IF v_programme IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.enrolments
        WHERE school_id = p_school_id AND student_id = v_profile.id AND programme_id = v_programme
      ) THEN
        IF v_profile.onboarding_status = 'active' AND NOT v_needs_acceptance THEN
          INSERT INTO public.enrolments
            (school_id, student_id, programme_id, source, granted_by, imported_at)
          VALUES (p_school_id, v_profile.id, v_programme, 'admin_import', p_invited_by, pg_catalog.now());
          v_enrolled := true;
        ELSE
          INSERT INTO public.pending_student_enrolments
            (school_id, student_profile_id, programme_id, invited_by)
          VALUES (p_school_id, v_profile.id, v_programme, p_invited_by)
          ON CONFLICT (student_profile_id, programme_id) DO NOTHING;
          GET DIAGNOSTICS v_inserted = ROW_COUNT;
          v_pending := v_inserted > 0;
        END IF;
      END IF;

      IF v_needs_acceptance THEN
        -- Nothing from the person's profile goes back to this account.
        v_results := v_results || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
          'row', COALESCE((v_row ->> 'row')::integer, v_index + 1),
          'ok', true,
          'student_profile_id', v_profile.id,
          'created', false,
          'enrolled', false,
          'pending', v_pending,
          'needs_acceptance', true,
          'onboarding_status', 'active'
        ));
      ELSE
        v_results := v_results || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
          'row', COALESCE((v_row ->> 'row')::integer, v_index + 1),
          'ok', true,
          'student_profile_id', v_profile.id,
          'created', v_created,
          'enrolled', v_enrolled,
          'pending', v_pending,
          'onboarding_status', v_profile.onboarding_status,
          'first_name', v_profile.first_name,
          'last_name', v_profile.last_name
        ));
      END IF;
    EXCEPTION WHEN OTHERS THEN
      v_results := v_results || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'row', COALESCE((v_row ->> 'row')::integer, v_index + 1),
        'ok', false
      ));
    END;
  END LOOP;

  RETURN v_results;
END;
$$;

REVOKE ALL ON FUNCTION public.import_roster_students(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_roster_students(uuid, uuid, jsonb) TO service_role;

-- ---------------------------------------------------------------------------
-- Issue an invitation. Previous body: 20261202090000. Student branch only:
-- a person who already joined another account can be invited by a second
-- tutor, and the profile is never marked 'invited' while it is 'active'.
-- Tutor and team branches are unchanged.
-- ---------------------------------------------------------------------------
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
  v_home boolean;
  v_learner_here boolean;
  v_joined boolean;
BEGIN
  IF p_role NOT IN ('tutor', 'student', 'admin') THEN RAISE EXCEPTION 'INVALID_INVITATION_ROLE'; END IF;
  IF v_email IS NULL OR v_email = '' THEN RAISE EXCEPTION 'INVITATION_EMAIL_REQUIRED'; END IF;

  IF p_role = 'student' THEN
    SELECT * INTO v_student
    FROM public.user_profiles
    WHERE id = p_student_profile_id
      AND role IN ('student', 'admin', 'tutor')
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'STUDENT_NOT_FOUND'; END IF;

    -- One membership per person per account: staff here cannot be a student here.
    IF EXISTS (
      SELECT 1 FROM public.account_memberships membership
      WHERE membership.person_id = p_student_profile_id
        AND membership.school_id = p_school_id
        AND membership.status = 'active'
        AND membership.role IN ('admin', 'tutor')
    ) THEN
      RAISE EXCEPTION 'INVITATION_ROLE_CONFLICT';
    END IF;

    v_home := v_student.role = 'student' AND v_student.school_id = p_school_id;
    v_learner_here := EXISTS (
      SELECT 1 FROM public.student_centre_memberships m
      WHERE m.student_id = p_student_profile_id AND m.school_id = p_school_id AND m.status = 'active'
    ) OR EXISTS (
      SELECT 1 FROM public.account_memberships membership
      WHERE membership.person_id = p_student_profile_id
        AND membership.school_id = p_school_id
        AND membership.status = 'active'
        AND membership.role = 'learner'
    );
    v_joined := v_student.is_active IS TRUE
      AND v_student.supabase_auth_id IS NOT NULL
      AND v_student.onboarding_status = 'active';

    -- Home or member here (today's rule), or a joined person of another
    -- account who has to accept.
    IF NOT (v_home OR v_learner_here OR v_joined) THEN RAISE EXCEPTION 'STUDENT_NOT_FOUND'; END IF;
    IF v_student.onboarding_status = 'active' AND (v_home OR v_learner_here) THEN
      RAISE EXCEPTION 'STUDENT_ACTIVE';
    END IF;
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

  -- Never mark a joined profile 'invited': that would lock the person out of
  -- every account they already use.
  IF p_role = 'student' AND v_student.onboarding_status <> 'active' THEN
    UPDATE public.user_profiles SET onboarding_status = 'invited', updated_at = pg_catalog.now()
    WHERE id = p_student_profile_id AND onboarding_status <> 'active';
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

-- ---------------------------------------------------------------------------
-- Cancel a student invitation. Previous body: 20261120090900. A joined person
-- who is only waiting for this account (invited, not accepted) has this
-- account's pending links and class targets removed and the profile left
-- alone. A member of this account is reported as active, as before.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_student_invitation(
  p_school_id uuid,
  p_student_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_student public.user_profiles%ROWTYPE;
  v_member boolean;
BEGIN
  SELECT * INTO v_student
  FROM public.user_profiles
  WHERE id = p_student_id
    AND (
      (role = 'student' AND school_id = p_school_id)
      OR EXISTS (
        SELECT 1 FROM public.student_centre_memberships m
        WHERE m.student_id = p_student_id AND m.school_id = p_school_id AND m.status = 'active'
      )
      OR (
        onboarding_status = 'active'
        AND EXISTS (
          SELECT 1 FROM public.account_invitations invitation
          WHERE invitation.school_id = p_school_id
            AND invitation.student_profile_id = p_student_id
            AND invitation.role = 'student'
            AND invitation.status IN ('pending', 'expired')
        )
      )
    )
  FOR UPDATE;
  IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('found', false); END IF;

  IF v_student.onboarding_status = 'active' THEN
    v_member := (v_student.role = 'student' AND v_student.school_id = p_school_id)
      OR EXISTS (
        SELECT 1 FROM public.student_centre_memberships m
        WHERE m.student_id = p_student_id AND m.school_id = p_school_id AND m.status = 'active'
      );
    IF v_member THEN
      RETURN pg_catalog.jsonb_build_object('found', true, 'cancelled', false, 'status', 'active');
    END IF;

    -- Waiting for this account only: the profile is the person's own.
    UPDATE public.account_invitations
    SET status = 'revoked', updated_at = pg_catalog.now()
    WHERE school_id = p_school_id
      AND student_profile_id = p_student_id
      AND role = 'student'
      AND status IN ('pending', 'expired');

    DELETE FROM public.pending_student_enrolments
    WHERE school_id = p_school_id AND student_profile_id = p_student_id;

    RETURN pg_catalog.jsonb_build_object('found', true, 'cancelled', true, 'status', 'waiting');
  END IF;

  UPDATE public.account_invitations
  SET status = 'revoked', updated_at = pg_catalog.now()
  WHERE school_id = p_school_id AND student_profile_id = p_student_id AND status = 'pending';

  DELETE FROM public.pending_student_enrolments
  WHERE school_id = p_school_id AND student_profile_id = p_student_id;

  UPDATE public.user_profiles
  SET onboarding_status = 'not_invited', updated_at = pg_catalog.now()
  WHERE id = p_student_id;

  RETURN pg_catalog.jsonb_build_object('found', true, 'cancelled', true, 'status', 'not_invited');
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_student_invitation(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_student_invitation(uuid, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Remove a person from one account. Previous body: 20261104215120. Finds the
-- person by profile home or by an active membership, so staff and learners
-- whose home is another account can be removed too. Only this account's
-- membership ends. Also returns the earliest remaining active account, which
-- the API uses for the sign-in hint.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.remove_user_from_school(
  p_target_user_id uuid,
  p_school_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  target_profile public.user_profiles%ROWTYPE;
  v_membership_role text;
  v_remaining uuid;
BEGIN
  SELECT *
  INTO target_profile
  FROM public.user_profiles
  WHERE id = p_target_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('found', false);
  END IF;

  SELECT membership.role
  INTO v_membership_role
  FROM public.account_memberships membership
  WHERE membership.person_id = target_profile.id
    AND membership.school_id = p_school_id
    AND membership.status = 'active';

  IF target_profile.school_id IS DISTINCT FROM p_school_id AND v_membership_role IS NULL THEN
    RETURN pg_catalog.jsonb_build_object('found', false);
  END IF;

  IF target_profile.school_id = p_school_id THEN
    UPDATE public.user_profiles
    SET school_id = NULL,
        updated_at = pg_catalog.now()
    WHERE id = target_profile.id
      AND school_id = p_school_id;
  END IF;

  UPDATE public.student_centre_memberships
  SET status = 'revoked',
      revoked_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE student_id = target_profile.id
    AND school_id = p_school_id
    AND status = 'active';

  -- Staff whose home is another account, and learners. Idempotent with the
  -- staff trigger and the learner sync trigger.
  UPDATE public.account_memberships
  SET status = 'revoked',
      can_teach = false,
      revoked_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE person_id = target_profile.id
    AND school_id = p_school_id
    AND status = 'active';

  UPDATE public.account_invitations
  SET status = 'revoked',
      updated_at = pg_catalog.now()
  WHERE school_id = p_school_id
    AND (
      student_profile_id = target_profile.id
      OR pg_catalog.lower(email) = pg_catalog.lower(target_profile.email)
    )
    AND status = 'pending';

  SELECT membership.school_id
  INTO v_remaining
  FROM public.account_memberships membership
  JOIN public.schools school ON school.id = membership.school_id AND school.is_active IS TRUE
  WHERE membership.person_id = target_profile.id
    AND membership.status = 'active'
    AND membership.school_id <> p_school_id
  ORDER BY membership.joined_at, membership.created_at
  LIMIT 1;

  RETURN pg_catalog.jsonb_build_object(
    'found', true,
    'role', COALESCE(v_membership_role, target_profile.role),
    'supabase_auth_id', target_profile.supabase_auth_id,
    'remaining_school_id', v_remaining
  );
END;
$$;

REVOKE ALL ON FUNCTION public.remove_user_from_school(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.remove_user_from_school(uuid, uuid) TO service_role;
