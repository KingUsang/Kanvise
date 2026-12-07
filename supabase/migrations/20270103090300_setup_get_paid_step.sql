-- The setup checklist gains a skippable "Get paid" step (22 payments and booking, SET-01 step 6).
ALTER TABLE public.account_onboarding_answers
  DROP CONSTRAINT IF EXISTS account_onboarding_answers_skipped_steps_check;
ALTER TABLE public.account_onboarding_answers
  ADD CONSTRAINT account_onboarding_answers_skipped_steps_check
  CHECK (skipped_steps <@ ARRAY['course_plan', 'get_paid']::text[]);
