-- One device at a time (07 CR-05): a keep-alive for the device that is in the room.
--
-- claim_lesson_connection treats a hold as free once active_connection_seen_at is 90 seconds old, and only the claim wrote
-- that column, so the hold lapsed 90 seconds after connecting. The page now calls this every 20 seconds while the room is
-- open. It only refreshes the hold for the connection that owns it; a device that was replaced finds it is no longer the
-- owner and gets false back.
--
-- Additive only: one new function, nothing rewritten, no table or column change.
--
-- Rollback (deploy the previous API first; without the keep-alive the hold lapses after 90 seconds again):
--   DROP FUNCTION IF EXISTS public.touch_lesson_connection(uuid, uuid);

CREATE OR REPLACE FUNCTION public.touch_lesson_connection(p_link_id uuid, p_connection_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_rows integer;
BEGIN
  UPDATE public.lesson_join_links
  SET active_connection_seen_at = pg_catalog.now()
  WHERE id = p_link_id AND active_connection_id = p_connection_id AND revoked_at IS NULL;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_lesson_connection(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.touch_lesson_connection(uuid, uuid) TO service_role;
