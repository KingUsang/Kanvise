-- Delete a student's data from one account (06 STU-11), scoped to that account.
--
-- Purpose. The first version (20261203090000_account_settings.sql) refused to
-- run when the person was active or paused in another account. The refusal
-- told the admin that the person uses Kanvise elsewhere, and the generic
-- delete it used for tables without school_id (mock_access_offer_students and
-- telegram_attendance_checkins) would have removed the other account's rows
-- if the block were ever lifted. This version never refuses and never reaches
-- into another account:
--   * every delete is limited to p_school_id, either by the table's own
--     school_id or through the parent row that carries it (the offer for
--     mock_access_offer_students, the attendance window for
--     telegram_attendance_checkins);
--   * a table in the list with no school_id and no explicit parent scope
--     raises UNSCOPED_TABLE, so a future table can never delete across
--     accounts without someone writing its scope here;
--   * avatar_configs holds one row per person (UNIQUE (user_id)), so it is
--     deleted only when the person's profile is cleared. It is left out of
--     the returned and stored counts in both cases: its count (0 when the
--     profile is kept, 1 when cleared) would tell the admin whether the
--     person is in another account;
--   * the profile and the sign-in are shared. They are cleared only when no
--     other account (active or paused) still has the person. Otherwise they
--     are left as they are, and only the home pointer is reset when it
--     pointed at this account (what remove_user_from_school does).
-- The answer has the same keys and the same values for the same data in both
-- cases. The function stores nothing
-- new and adds no table, column or constraint.
--
-- Previous body: 20261203090000_account_settings.sql
--
-- Rollback (code before database):
--   1. Deploy the API and web versions from before this change. They expect
--      'blocked' in the answer and stop calling the function for people who
--      belong to another account.
--   2. Re-run the previous body: CREATE OR REPLACE FUNCTION
--      public.erase_student_data(uuid, uuid, uuid) from
--      20261203090000_account_settings.sql (lines 67 to 187), then its
--      REVOKE and GRANT. That body blocks again for people in another
--      account.
--   3. Nothing else needs undoing: no data, table, column, constraint or
--      policy is added here, and rows already erased stay erased.
CREATE OR REPLACE FUNCTION public.erase_student_data(
  p_school_id uuid,
  p_student_id uuid,
  p_deleted_by uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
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
$$;

REVOKE ALL ON FUNCTION public.erase_student_data(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erase_student_data(uuid, uuid, uuid) TO service_role;
