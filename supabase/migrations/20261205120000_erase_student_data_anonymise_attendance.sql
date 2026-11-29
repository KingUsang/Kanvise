-- Delete a student's data: also anonymise this account's attendance (06 STU-11).
--
-- Decision (owner, PR #84 question 3, option B). Every "Delete a student's
-- data" marks this account's attendance rows for the student as anonymised,
-- whether or not the person keeps a profile because they belong to another
-- account. Before, the rows stayed linked to the profile. A kept profile kept
-- its real name, so an old lesson's attendance list showed a real name where a
-- fully deleted student showed "Deleted student". That let an admin tell the
-- two cases apart, which the owner rule (nobody is told whether a person uses
-- Kanvise elsewhere) forbids.
--
-- Approach: mark, do not detach or overwrite.
--   * attendance_records has no name column. The name comes from the profile
--     (user_profiles) through student_id, and the profile is shared, so it
--     cannot be overwritten here. student_id is NOT NULL and part of the open
--     row unique index, so it cannot be detached either.
--   * New column attendance_records.student_anonymised_at (timestamptz, null
--     means not anonymised). The function sets it on this account's rows
--     (school_id = p_school_id) for the deleted student. Reads show
--     "Deleted student" for marked rows and never join them to the profile.
--   * Rows are not deleted and nothing else on them changes, so attendance
--     counts (rows, joined_at, left_at, duration_seconds) stay exactly as
--     they were. Billing can keep counting completed lessons (00-decisions
--     section 14, 20 DM-31).
--   * Other accounts' attendance rows and the profile are not touched.
--   * The update is not added to the returned or stored counts, so the answer
--     keeps the same keys and values as before.
--   * Backfill: attendance rows of profiles already cleared by the earlier
--     versions of this function (email deleted-<id>@deleted.invalid) are
--     marked too, so old and new deletes read the same.
--
-- Everything else in the function is as in 20261205090000_erase_student_data_scoped.sql
-- (same name, arguments, answer, scoping and UNSCOPED_TABLE guard).
--
-- Previous body: 20261205090000_erase_student_data_scoped.sql
--
-- Rollback (code before database):
--   1. Deploy the API version from before this change. It reads attendance
--      without the column.
--   2. Re-run the previous body: the CREATE OR REPLACE FUNCTION
--      public.erase_student_data(uuid, uuid, uuid) statement from
--      20261205090000_erase_student_data_scoped.sql, then its REVOKE and
--      GRANT.
--   3. Optional: ALTER TABLE public.attendance_records
--      DROP COLUMN student_anonymised_at. Do this only after step 1, and know
--      that it loses which rows were anonymised; the rows themselves and the
--      names already blanked stay as they are. Skipping it is harmless: an
--      unused nullable column.
ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS student_anonymised_at timestamptz;

UPDATE public.attendance_records AS attendance
SET student_anonymised_at = pg_catalog.now()
FROM public.user_profiles AS profile
WHERE profile.id = attendance.student_id
  AND profile.email LIKE 'deleted-%@deleted.invalid'
  AND attendance.student_anonymised_at IS NULL;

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

  -- Attendance stays (counts, times and durations are unchanged) but this
  -- account's rows for the student stop showing the name. Done for every
  -- delete, so a kept profile and a cleared one read the same. Rows of other
  -- accounts are not touched. Not part of the counts.
  UPDATE public.attendance_records
  SET student_anonymised_at = pg_catalog.now()
  WHERE student_id = target.id
    AND school_id = p_school_id
    AND student_anonymised_at IS NULL;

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
