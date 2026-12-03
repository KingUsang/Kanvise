-- Links to send (03 DB-05, 05 LP-05): remember that a tutor pressed Copy, WhatsApp or Email on a student's link.
--
-- Additive only: one nullable column, no new table, no helper function (DEV-DB-018). Nothing is rewritten. A replaced
-- link (Get a new link) is a new row, so it counts as not sent again, which is what the tutor needs.
--
-- Rollback (deploy the previous API first; the column only feeds the Links to send row):
--   ALTER TABLE public.lesson_join_links DROP COLUMN IF EXISTS shared_at;

ALTER TABLE public.lesson_join_links ADD COLUMN IF NOT EXISTS shared_at timestamptz;
