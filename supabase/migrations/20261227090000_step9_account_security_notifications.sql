-- Step 9 NTF-115: account-scoped, durable data export requests.
-- The artifact is private storage; the request row binds it to the requester
-- and account, and the opaque token is stored only as a hash.
CREATE TABLE IF NOT EXISTS public.data_export_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  requester_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ready', 'failed')),
  file_key text,
  error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  ready_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '7 days'
);

CREATE INDEX IF NOT EXISTS idx_data_export_requests_requester
  ON public.data_export_requests (school_id, requester_id, created_at DESC);

ALTER TABLE public.data_export_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.data_export_requests FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.data_export_requests TO service_role;

CREATE OR REPLACE FUNCTION public.request_data_export(
  p_school_id uuid,
  p_requester_id uuid,
  p_student_id uuid,
  p_token_hash text,
  p_export_token text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO public.data_export_requests (id, school_id, requester_id, student_id, token_hash)
  VALUES (v_id, p_school_id, p_requester_id, p_student_id, p_token_hash);
  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES (
    'prepare_data_export',
    'prepare_data_export:' || v_id::text,
    jsonb_build_object('exportId', v_id, 'schoolId', p_school_id, 'exportToken', p_export_token)
  );
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_data_export(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_data_export(uuid, uuid, uuid, text, text) TO service_role;
