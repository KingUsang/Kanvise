-- Students on a product course (04 CRS-03, 20 DM-03), the second half of the
-- courses data model after 20261206090000_courses_product_model.sql.
--
-- A student who has not accepted an invitation waits on a course as a row in
-- pending_student_enrolments, exactly as they wait on a programme today. That
-- table could only hold a programme (programme_id was NOT NULL), so:
--   * pending_student_enrolments.programme_id may now be null,
--   * pending_student_enrolments.course_id is new (composite foreign key to
--     courses, deleted with the course), and exactly one of the two is set,
--   * one waiting row per student and course.
--
-- Both functions that turn waiting rows into enrolments are replaced, because
-- each inserts pending.programme_id into enrolments and a waiting course row
-- (programme_id null) would have broken invitation acceptance:
--   public.accept_account_invitation_for_person(text, uuid)
--       previous body: 20261204090000_second_invitations.sql
--   public.consume_account_invitation(text, text, uuid)
--       previous body: 20261120090900_atomic_invitations_roster_registration.sql
-- Each change is the same two edits: the programme insert gains
-- "AND pending.programme_id IS NOT NULL", and a second insert turns waiting
-- course rows into enrolments (ON CONFLICT on uq_admin_import_course_enrolment).
-- Nothing else in either body changed.
--
-- New function (service_role only):
--   public.attach_students_to_course(uuid, uuid, uuid, uuid[])
--       Puts students on a product course. A student who can sign in and has not
--       joined waits; anyone else is enrolled at once. Safe to repeat.
--
-- Rollback (deploy the previous API and web first, then run this):
--   DROP FUNCTION IF EXISTS public.attach_students_to_course(uuid, uuid, uuid, uuid[]);
--   DELETE FROM public.pending_student_enrolments WHERE course_id IS NOT NULL;
--   DROP INDEX IF EXISTS public.uq_pending_student_course;
--   ALTER TABLE public.pending_student_enrolments
--     DROP CONSTRAINT IF EXISTS pending_student_enrolments_one_target;
--   ALTER TABLE public.pending_student_enrolments
--     DROP CONSTRAINT IF EXISTS pending_student_enrolments_school_course_fkey;
--   ALTER TABLE public.pending_student_enrolments DROP COLUMN IF EXISTS course_id;
--   ALTER TABLE public.pending_student_enrolments ALTER COLUMN programme_id SET NOT NULL;
--   then run the previous body of accept_account_invitation_for_person from
--   20261204090000_second_invitations.sql and of consume_account_invitation from
--   20261120090900_atomic_invitations_roster_registration.sql.
-- Enrolments already created from waiting course rows stay; they are ordinary rows.

ALTER TABLE public.pending_student_enrolments
  ALTER COLUMN programme_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS course_id uuid;

ALTER TABLE public.pending_student_enrolments
  DROP CONSTRAINT IF EXISTS pending_student_enrolments_school_course_fkey,
  DROP CONSTRAINT IF EXISTS pending_student_enrolments_one_target;

ALTER TABLE public.pending_student_enrolments
  ADD CONSTRAINT pending_student_enrolments_school_course_fkey
    FOREIGN KEY (school_id, course_id) REFERENCES public.courses (school_id, id) ON DELETE CASCADE,
  ADD CONSTRAINT pending_student_enrolments_one_target
    CHECK (num_nonnulls(programme_id, course_id) = 1);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pending_student_course
  ON public.pending_student_enrolments (student_profile_id, course_id)
  WHERE course_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- An existing person accepts an invitation. Previous body: 20261204090000.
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
      AND pending.programme_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.enrolments enrolled
        WHERE enrolled.student_id = pending.student_profile_id
          AND enrolled.programme_id = pending.programme_id
      );

    -- Product courses the student was waiting on (new in this migration).
    INSERT INTO public.enrolments
      (school_id, student_id, course_id, payment_id, source, granted_by, imported_at)
    SELECT pending.school_id, pending.student_profile_id, pending.course_id,
      NULL, 'admin_import', pending.invited_by, pg_catalog.now()
    FROM public.pending_student_enrolments pending
    WHERE pending.student_profile_id = v_person.id
      AND pending.school_id = v_invitation.school_id
      AND pending.course_id IS NOT NULL
    ON CONFLICT (student_id, course_id) WHERE source = 'admin_import' AND course_id IS NOT NULL DO NOTHING;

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
-- A new person accepts an invitation (sign-up or sign-in with the invited
-- address). Previous body: 20261120090900.
-- ---------------------------------------------------------------------------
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

    -- Product courses the student was waiting on (new in this migration).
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

-- ---------------------------------------------------------------------------
-- Put students on a product course. The database decides who is enrolled at
-- once and who waits, so a mistake in the API cannot join a person to an
-- account they have not accepted:
--   * enrolled now: a student with an active learner membership here, or a
--     student of this account with no email (nobody can accept for them);
--   * waiting (pending_student_enrolments.course_id): anyone else who belongs
--     here, that is a profile of this account that has not joined, or a person
--     who has a pending or expired student invitation from this account.
-- Anyone else is skipped. Raises COURSE_NOT_AVAILABLE for a course that is not
-- an active product course of the account, or for the sample course.
-- Safe to repeat: students already on the course are counted as "already".
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.attach_students_to_course(
  p_school_id uuid,
  p_invited_by uuid,
  p_course_id uuid,
  p_student_ids uuid[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_course public.courses%ROWTYPE;
  v_student uuid;
  v_profile public.user_profiles%ROWTYPE;
  v_learner_here boolean;
  v_invited_here boolean;
  v_enrolled integer := 0;
  v_pending integer := 0;
  v_already integer := 0;
  v_skipped integer := 0;
  v_changed integer;
BEGIN
  IF p_student_ids IS NULL OR pg_catalog.cardinality(p_student_ids) > 500 THEN
    RAISE EXCEPTION 'INVALID_STUDENT_BATCH';
  END IF;

  -- FOR SHARE keeps the course from being deleted while students are added.
  SELECT * INTO v_course
  FROM public.courses
  WHERE id = p_course_id AND school_id = p_school_id
  FOR SHARE;
  IF NOT FOUND OR v_course.kind <> 'course' OR v_course.is_sample OR v_course.status <> 'active' THEN
    RAISE EXCEPTION 'COURSE_NOT_AVAILABLE';
  END IF;

  FOR v_student IN SELECT DISTINCT pg_catalog.unnest(p_student_ids) LOOP
    SELECT * INTO v_profile
    FROM public.user_profiles
    WHERE id = v_student AND is_active IS TRUE;
    IF NOT FOUND THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    v_learner_here := EXISTS (
      SELECT 1 FROM public.account_memberships membership
      WHERE membership.person_id = v_student
        AND membership.school_id = p_school_id
        AND membership.role = 'learner'
        AND membership.status = 'active'
    );
    v_invited_here := EXISTS (
      SELECT 1 FROM public.account_invitations invitation
      WHERE invitation.school_id = p_school_id
        AND invitation.role = 'student'
        AND invitation.student_profile_id = v_student
        AND invitation.status IN ('pending', 'expired')
    );

    IF NOT (v_learner_here OR v_invited_here OR (v_profile.role = 'student' AND v_profile.school_id = p_school_id)) THEN
      v_skipped := v_skipped + 1;
      CONTINUE;
    END IF;

    IF v_learner_here OR (v_profile.email IS NULL AND v_profile.role = 'student' AND v_profile.school_id = p_school_id) THEN
      INSERT INTO public.enrolments
        (school_id, student_id, course_id, payment_id, source, granted_by, imported_at)
      VALUES (p_school_id, v_student, p_course_id, NULL, 'admin_import', p_invited_by, pg_catalog.now())
      ON CONFLICT (student_id, course_id) WHERE source = 'admin_import' AND course_id IS NOT NULL DO NOTHING;
      GET DIAGNOSTICS v_changed = ROW_COUNT;
      IF v_changed > 0 THEN v_enrolled := v_enrolled + 1; ELSE v_already := v_already + 1; END IF;
    ELSIF EXISTS (
      SELECT 1 FROM public.enrolments enrolled
      WHERE enrolled.student_id = v_student AND enrolled.course_id = p_course_id
    ) THEN
      v_already := v_already + 1;
    ELSE
      INSERT INTO public.pending_student_enrolments (school_id, student_profile_id, course_id, invited_by)
      VALUES (p_school_id, v_student, p_course_id, p_invited_by)
      ON CONFLICT (student_profile_id, course_id) WHERE course_id IS NOT NULL DO NOTHING;
      GET DIAGNOSTICS v_changed = ROW_COUNT;
      IF v_changed > 0 THEN v_pending := v_pending + 1; ELSE v_already := v_already + 1; END IF;
    END IF;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'enrolled', v_enrolled, 'pending', v_pending, 'already', v_already, 'skipped', v_skipped
  );
END;
$$;

REVOKE ALL ON FUNCTION public.attach_students_to_course(uuid, uuid, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.attach_students_to_course(uuid, uuid, uuid, uuid[]) TO service_role;
