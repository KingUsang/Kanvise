-- Students (06 STU-03, STU-05, STU-06; 20 DM-01, DM-09). A tutor enters a
-- timezone for a student, and each tutoring account keeps its own goal and
-- recording consent for the student (one person can be a student in more
-- than one account). Consent starts off: lessons are recorded only when
-- every student in them has consent (00 section 14d).

ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS timezone text;

ALTER TABLE public.user_profiles
  DROP CONSTRAINT IF EXISTS user_profiles_timezone_length;
ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_timezone_length
  CHECK (timezone IS NULL OR char_length(timezone) BETWEEN 1 AND 64);

-- One row per student per account, created on first use. A person who is a
-- student in two accounts has separate details in each. Rows exist even
-- before the student accepts their invitation, so they key on the profile.
CREATE TABLE IF NOT EXISTS public.student_details (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  goal text,
  recording_consent boolean NOT NULL DEFAULT false,
  recording_consent_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  recording_consent_at timestamptz,
  can_watch_recordings boolean NOT NULL DEFAULT true,
  PRIMARY KEY (school_id, student_id),
  CONSTRAINT student_details_goal_length CHECK (goal IS NULL OR char_length(goal) <= 300)
);

ALTER TABLE public.student_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_details FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.student_details TO service_role;

-- Student notes (06 STU-06): private notes about the student overall.
CREATE TABLE IF NOT EXISTS public.student_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  author_id uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  body text NOT NULL,
  pinned boolean NOT NULL DEFAULT false,
  edited_at timestamptz,
  CONSTRAINT student_notes_body_length CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000)
);

CREATE INDEX IF NOT EXISTS student_notes_student_idx
  ON public.student_notes (school_id, student_id, pinned DESC, created_at DESC);

ALTER TABLE public.student_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.student_notes FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.student_notes TO service_role;
