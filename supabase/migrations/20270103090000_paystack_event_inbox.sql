-- Paystack webhook inbox (standard 08, INT-008, DEV-PAY-001/002/015).
--
-- Every verified Paystack event is stored here, once, before anything acts on it.
-- The Next.js ingress verifies the signature and forwards the raw event; Hono
-- inserts it (a repeat delivery is a no-op), acknowledges, and a durable job
-- processes it through the one idempotent confirmation use case.
--
-- Rollback (deploy the previous API and web first):
--   DROP TABLE IF EXISTS public.paystack_event_inbox;

CREATE TABLE public.paystack_event_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Paystack's event id when it sends one, otherwise "<event>:<reference>".
  provider_event_id text NOT NULL UNIQUE CHECK (char_length(provider_event_id) BETWEEN 1 AND 200),
  event_name text NOT NULL CHECK (char_length(event_name) BETWEEN 1 AND 100),
  reference text CHECK (reference IS NULL OR char_length(reference) <= 200),
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  -- confirmed, already_processed, failed_recorded, needs_review, ignored, no_seat, duplicate_payment
  outcome text
);

CREATE INDEX paystack_event_inbox_unprocessed_idx
  ON public.paystack_event_inbox (received_at) WHERE processed_at IS NULL;
CREATE INDEX paystack_event_inbox_reference_idx
  ON public.paystack_event_inbox (reference) WHERE reference IS NOT NULL;

ALTER TABLE public.paystack_event_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.paystack_event_inbox FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.paystack_event_inbox TO service_role;
