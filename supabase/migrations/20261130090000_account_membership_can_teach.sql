-- Admin who also teaches (20 DM-01; user-flows D-22, D-29, D-30). One
-- membership per person per account stays. An admin gets a can_teach flag
-- instead of a second role row. The flag only lets the person be chosen as a
-- tutor and use the Tutor view; course access still comes from being the
-- course's tutor. The independent tutor's owner is an admin with can_teach on.

ALTER TABLE public.account_memberships
  ADD COLUMN IF NOT EXISTS can_teach boolean NOT NULL DEFAULT false;

ALTER TABLE public.account_memberships
  DROP CONSTRAINT IF EXISTS account_memberships_can_teach_admin_only;
ALTER TABLE public.account_memberships
  ADD CONSTRAINT account_memberships_can_teach_admin_only
  CHECK (NOT can_teach OR role = 'admin');

-- Existing independent tutors: the owner admin teaches.
UPDATE public.account_memberships AS membership
SET can_teach = true,
    updated_at = now()
FROM public.schools AS school
WHERE school.id = membership.school_id
  AND school.account_type = 'independent'
  AND membership.role = 'admin'
  AND membership.can_teach = false;

-- New independent accounts: whichever path creates the owner's admin
-- membership, it starts with can_teach on.
CREATE OR REPLACE FUNCTION public.default_independent_admin_can_teach()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.role = 'admin' AND NOT NEW.can_teach AND EXISTS (
    SELECT 1
    FROM public.schools AS school
    WHERE school.id = NEW.school_id
      AND school.account_type = 'independent'
  ) THEN
    NEW.can_teach := true;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.default_independent_admin_can_teach() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.default_independent_admin_can_teach() TO service_role;

DROP TRIGGER IF EXISTS default_independent_admin_can_teach
  ON public.account_memberships;
CREATE TRIGGER default_independent_admin_can_teach
BEFORE INSERT ON public.account_memberships
FOR EACH ROW
EXECUTE FUNCTION public.default_independent_admin_can_teach();
