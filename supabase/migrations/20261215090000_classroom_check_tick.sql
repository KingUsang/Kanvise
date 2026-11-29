-- Check your classroom (07 CR-10, 02 SET-01): when the account owner first opened the private test classroom.
-- It ticks the setup row and stays ticked on another visit. Nothing about the test room itself is stored.
--
-- Additive only: one nullable column on the existing table. No function, policy or grant changes
-- (the table is already service role only).
--
-- Rollback (deploy the previous API first; it never reads or writes the column):
--   ALTER TABLE public.account_onboarding_answers DROP COLUMN IF EXISTS classroom_checked_at;

ALTER TABLE public.account_onboarding_answers
  ADD COLUMN IF NOT EXISTS classroom_checked_at timestamptz;
