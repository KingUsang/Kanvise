-- PlugNmeet webhook inbox: look up a room's events by room and event name.
--
-- The webhook reads the inbox by room to tell PlugNmeet's End meeting from a room that closed on its own, and by
-- lesson (every room of a lesson is named `<lesson id>-gN`, so a prefix match) to tell whether anyone ever got in.
-- text_pattern_ops serves both the equality and the prefix match.
--
-- Rollback:
--   DROP INDEX IF EXISTS public.idx_plugnmeet_webhook_inbox_room_event;

CREATE INDEX IF NOT EXISTS idx_plugnmeet_webhook_inbox_room_event
  ON public.plugnmeet_webhook_inbox (room_id text_pattern_ops, event_name);
