-- Settings (12 CFG-P, CFG-L, CFG-A, CFG-D; 20 DM-14).
-- Account settings are columns on schools. Personal settings are columns on
-- user_profiles. Student data deletion (06 STU-11) is one function, so it
-- either all happens or none of it does.

ALTER TABLE public.schools
  ADD COLUMN IF NOT EXISTS default_lesson_minutes integer,
  ADD COLUMN IF NOT EXISTS classroom_opens_minutes integer NOT NULL DEFAULT 15,
  ADD COLUMN IF NOT EXISTS remind_students_24h boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS end_lessons_automatically boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_end_minutes integer NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS record_lessons boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS students_can_watch_recordings boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS keep_recordings_days integer NOT NULL DEFAULT 90,
  ADD COLUMN IF NOT EXISTS timezone text,
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS currency text;

ALTER TABLE public.schools
  ADD CONSTRAINT schools_default_lesson_minutes_values
    CHECK (default_lesson_minutes IS NULL OR default_lesson_minutes IN (30, 45, 60, 90)),
  ADD CONSTRAINT schools_classroom_opens_minutes_values
    CHECK (classroom_opens_minutes IN (5, 10, 15, 30)),
  ADD CONSTRAINT schools_auto_end_minutes_values
    CHECK (auto_end_minutes IN (5, 10, 15, 30)),
  ADD CONSTRAINT schools_keep_recordings_days_values
    CHECK (keep_recordings_days IN (30, 90, 365)),
  ADD CONSTRAINT schools_timezone_length
    CHECK (timezone IS NULL OR char_length(timezone) BETWEEN 1 AND 64),
  ADD CONSTRAINT schools_country_length
    CHECK (country IS NULL OR char_length(country) = 2),
  ADD CONSTRAINT schools_currency_length
    CHECK (currency IS NULL OR char_length(currency) = 3);

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS whatsapp_number text;

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_display_name_length
    CHECK (display_name IS NULL OR char_length(display_name) BETWEEN 1 AND 60),
  ADD CONSTRAINT user_profiles_whatsapp_number_length
    CHECK (whatsapp_number IS NULL OR char_length(whatsapp_number) BETWEEN 7 AND 20);

-- A short log line for each deletion: who, when and how much, never who the
-- student was (06 STU-11).
CREATE TABLE IF NOT EXISTS public.student_data_deletions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  deleted_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  deleted_at timestamptz NOT NULL DEFAULT now(),
  counts jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.student_data_deletions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_data_deletions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.student_data_deletions TO service_role;

-- Deletes what belongs to the student alone and blanks the profile row. The
-- row stays so attendance and other group records keep working, and shows as
-- "Deleted student". Tables that a later release drops are skipped. A student
-- can belong to more than one account, and the sign-in and profile are shared,
-- so the function does nothing when the student is active or paused (suspended) in another
-- account (an account_memberships row has no invited status)
-- ('blocked' = 'other_accounts'). Tables that carry school_id are only cleared
-- for p_school_id.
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
  scoped boolean;
BEGIN
  SELECT * INTO target
  FROM public.user_profiles
  WHERE id = p_student_id
    AND role = 'student'
    AND school_id = p_school_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('found', false);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.account_memberships AS membership
    WHERE membership.person_id = p_student_id
      AND membership.school_id <> p_school_id
      AND membership.status IN ('active', 'suspended')
  ) THEN
    RETURN pg_catalog.jsonb_build_object('found', true, 'blocked', 'other_accounts');
  END IF;

  FOR i IN 1 .. pg_catalog.array_length(owned, 1) LOOP
    IF pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(owned[i][1])) IS NOT NULL THEN
      SELECT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_attribute AS col
        WHERE col.attrelid = pg_catalog.to_regclass('public.' || pg_catalog.quote_ident(owned[i][1]))
          AND col.attname = 'school_id'
          AND NOT col.attisdropped
      ) INTO scoped;
      IF scoped THEN
        EXECUTE pg_catalog.format('DELETE FROM public.%I WHERE %I = $1 AND school_id = $2', owned[i][1], owned[i][2])
          USING p_student_id, p_school_id;
      ELSE
        EXECUTE pg_catalog.format('DELETE FROM public.%I WHERE %I = $1', owned[i][1], owned[i][2])
          USING p_student_id;
      END IF;
      GET DIAGNOSTICS removed = ROW_COUNT;
      counts := counts || pg_catalog.jsonb_build_object(owned[i][1], removed);
    END IF;
  END LOOP;

  UPDATE public.student_centre_memberships
  SET status = 'revoked',
      revoked_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE student_id = p_student_id
    AND school_id = p_school_id
    AND status = 'active';

  UPDATE public.account_memberships
  SET status = 'revoked',
      revoked_at = pg_catalog.now(),
      updated_at = pg_catalog.now()
  WHERE person_id = p_student_id
    AND school_id = p_school_id
    AND role = 'learner'
    AND status = 'active';

  UPDATE public.user_profiles
  SET first_name = 'Deleted',
      last_name = 'student',
      email = 'deleted-' || target.id::text || '@deleted.invalid',
      phone = NULL,
      bio = NULL,
      display_name = NULL,
      whatsapp_number = NULL,
      profile_photo_url = NULL,
      timezone = NULL,
      supabase_auth_id = NULL,
      school_id = NULL,
      onboarding_status = 'not_invited',
      updated_at = pg_catalog.now()
  WHERE id = p_student_id;

  INSERT INTO public.student_data_deletions (school_id, deleted_by, counts)
  VALUES (p_school_id, p_deleted_by, counts);

  RETURN pg_catalog.jsonb_build_object(
    'found', true,
    'supabase_auth_id', target.supabase_auth_id,
    'counts', counts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.erase_student_data(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erase_student_data(uuid, uuid, uuid) TO service_role;

-- A confirmed email change lives in auth.users. Copy it to the profile so the
-- app, the roster and the next password check use the new address.
CREATE OR REPLACE FUNCTION public.sync_profile_email_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.email IS NOT NULL
     AND NEW.email IS DISTINCT FROM OLD.email THEN
    BEGIN
      UPDATE public.user_profiles
      SET email = pg_catalog.lower(NEW.email),
          updated_at = pg_catalog.now()
      WHERE supabase_auth_id = NEW.id
        AND email IS DISTINCT FROM pg_catalog.lower(NEW.email);
    EXCEPTION WHEN unique_violation THEN
      -- Another profile (for example a roster student with no sign-in) holds
      -- this address. The sign-in change still goes through; the profile keeps
      -- its old address instead of failing the confirmation.
      RAISE WARNING 'sync_profile_email_from_auth: profile email not updated for auth user %', NEW.id;
    END;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_profile_email_from_auth() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS sync_profile_email_from_auth ON auth.users;
CREATE TRIGGER sync_profile_email_from_auth
  AFTER UPDATE OF email ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_email_from_auth();
