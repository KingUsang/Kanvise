-- NTF-04: keep provider acceptance separate from inbox delivery truth.
-- Provider APIs acknowledge submission; delivered/bounced/suppressed states may
-- only be written from an authenticated provider event.

ALTER TABLE public.email_deliveries
  ADD COLUMN IF NOT EXISTS delivery_state text;

UPDATE public.email_deliveries
SET delivery_state = CASE status
  WHEN 'sent' THEN 'accepted'
  WHEN 'failed' THEN 'failed'
  ELSE 'pending'
END
WHERE delivery_state IS NULL;

ALTER TABLE public.email_deliveries
  ALTER COLUMN delivery_state SET DEFAULT 'pending',
  ALTER COLUMN delivery_state SET NOT NULL;

ALTER TABLE public.email_deliveries
  DROP CONSTRAINT IF EXISTS email_deliveries_delivery_state_check;
ALTER TABLE public.email_deliveries
  ADD CONSTRAINT email_deliveries_delivery_state_check
  CHECK (delivery_state IN ('pending', 'accepted', 'delivered', 'bounced', 'suppressed', 'failed'));

ALTER TABLE public.email_deliveries
  ADD COLUMN IF NOT EXISTS delivery_state_at timestamptz,
  ADD COLUMN IF NOT EXISTS delivery_error text;

CREATE TABLE IF NOT EXISTS public.email_delivery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  provider_event_id text NOT NULL,
  provider_message_id text,
  state text NOT NULL CHECK (state IN ('accepted', 'delivered', 'bounced', 'suppressed')),
  occurred_at timestamptz NOT NULL,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT email_delivery_events_provider_event_key UNIQUE (provider, provider_event_id)
);

CREATE INDEX IF NOT EXISTS idx_email_delivery_events_message
  ON public.email_delivery_events(provider, provider_message_id, occurred_at);

ALTER TABLE public.email_delivery_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_delivery_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.email_delivery_events TO service_role;

COMMENT ON COLUMN public.email_deliveries.status IS
  'Legacy workflow status: sent means the provider accepted submission, not inbox delivery.';
COMMENT ON COLUMN public.email_deliveries.delivery_state IS
  'Truth boundary: accepted is provider acknowledgement; delivered, bounced, and suppressed require provider events.';

CREATE OR REPLACE FUNCTION public.record_email_delivery_event(
  p_provider text,
  p_provider_event_id text,
  p_provider_message_id text,
  p_state text,
  p_occurred_at timestamptz,
  p_reason text DEFAULT NULL
) RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_inserted integer;
BEGIN
  IF p_provider IS NULL OR length(trim(p_provider)) = 0
     OR p_provider_event_id IS NULL OR length(trim(p_provider_event_id)) = 0
     OR p_state NOT IN ('accepted', 'delivered', 'bounced', 'suppressed') THEN
    RAISE EXCEPTION 'INVALID_EMAIL_DELIVERY_EVENT';
  END IF;

  INSERT INTO public.email_delivery_events
    (provider, provider_event_id, provider_message_id, state, occurred_at, reason)
  VALUES
    (trim(p_provider), trim(p_provider_event_id), NULLIF(trim(p_provider_message_id), ''),
     p_state, COALESCE(p_occurred_at, pg_catalog.now()), NULLIF(pg_catalog.left(p_reason, 500), ''))
  ON CONFLICT (provider, provider_event_id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  IF v_inserted = 0 THEN
    RETURN false;
  END IF;

  -- A terminal provider outcome is not overwritten by a later contradictory
  -- event. Unmatched events remain durable for reconciliation when a provider
  -- event races the initial ledger write.
  UPDATE public.email_deliveries
  SET delivery_state = p_state,
      delivery_state_at = COALESCE(p_occurred_at, pg_catalog.now()),
      delivery_error = CASE WHEN p_state IN ('bounced', 'suppressed') THEN NULLIF(pg_catalog.left(p_reason, 500), '') ELSE NULL END,
      updated_at = pg_catalog.now()
  WHERE provider_message_id = NULLIF(trim(p_provider_message_id), '')
    AND delivery_state NOT IN ('delivered', 'bounced', 'suppressed');

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_email_delivery_event(text, text, text, text, timestamptz, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_email_delivery_event(text, text, text, text, timestamptz, text)
  TO service_role;
