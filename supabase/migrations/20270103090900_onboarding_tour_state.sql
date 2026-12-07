-- Onboarding tour progress (23 onboarding tour). One row per person per account,
-- so progress follows the person across devices. Which steps are done is worked
-- out from real data; this stores only what the person has seen or chosen.
-- Service role only (RLS on, no policies). Rollback: DROP TABLE public.onboarding_tour_state.

CREATE TABLE public.onboarding_tour_state (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  person_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  welcome_seen_at timestamptz,
  hidden_at timestamptz,
  finished_at timestamptz,
  -- This person opened the test classroom (07 CR-10). The owner's tick also stays
  -- on account_onboarding_answers.classroom_checked_at.
  classroom_checked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, person_id)
);

ALTER TABLE public.onboarding_tour_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.onboarding_tour_state FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.onboarding_tour_state TO service_role;
