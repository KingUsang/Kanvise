-- Files for students on homework (10 HW-01, 15, 20 DM-12).
--
-- Owner decision 2026-12-04: homework files live in the resource library.
-- "Upload files" in Set homework saves the file to the tutor's library (a
-- `notes` row, as Resources does) and "Choose from resources" picks an existing
-- one; either way the homework only links to library files. Up to 10 per
-- homework, in the order the tutor added them.
--
-- Uploaded objects are owned by their `notes` row, so the unregistered-intent
-- sweep (round 10B) needs no change. Deleting a library file soft-deletes it
-- (30 days); a soft-deleted file is hidden from students and the link goes when
-- the file is purged (ON DELETE CASCADE). Deleting the homework removes its links,
-- never the library files.
--
-- Rollback:
--   DROP TABLE IF EXISTS public.assignment_resources;

CREATE TABLE public.assignment_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL,
  note_id uuid NOT NULL,
  position smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9),
  attached_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assignment_resources_assignment_fkey FOREIGN KEY (school_id, assignment_id)
    REFERENCES public.assignments (school_id, id) ON DELETE CASCADE,
  CONSTRAINT assignment_resources_note_fkey FOREIGN KEY (school_id, note_id)
    REFERENCES public.notes (school_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX assignment_resources_note_once_idx ON public.assignment_resources (assignment_id, note_id);
CREATE INDEX assignment_resources_assignment_idx ON public.assignment_resources (school_id, assignment_id, position);
CREATE INDEX assignment_resources_note_idx ON public.assignment_resources (school_id, note_id);

-- Lockdown, as for every table: the API is the only door.
ALTER TABLE public.assignment_resources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assignment_resources FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.assignment_resources TO service_role;
