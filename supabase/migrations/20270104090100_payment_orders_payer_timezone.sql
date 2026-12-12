-- Payment orders: keep the time zone of the browser that paid.
--
-- A student who pays through a link has no account, so nothing else tells Kanvise their time zone. The checkout
-- now sends the browser's zone; it is kept on the order and copied to the student once the payment clears, when
-- the payer is the student. Expand only: nothing reads the column yet but the confirmation job.
--
-- Rollback:
--   ALTER TABLE public.payment_orders DROP CONSTRAINT IF EXISTS payment_orders_payer_timezone_length;
--   ALTER TABLE public.payment_orders DROP COLUMN IF EXISTS payer_timezone;

ALTER TABLE public.payment_orders ADD COLUMN IF NOT EXISTS payer_timezone text;

ALTER TABLE public.payment_orders DROP CONSTRAINT IF EXISTS payment_orders_payer_timezone_length;
ALTER TABLE public.payment_orders ADD CONSTRAINT payment_orders_payer_timezone_length
  CHECK (payer_timezone IS NULL OR char_length(payer_timezone) BETWEEN 1 AND 64);
