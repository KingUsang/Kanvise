-- Resources and the library (15 RS-01 to RS-06, 20 DM-18).
--
-- DM-18 says "existing, extended", so the file table stays `notes` (course
-- files today) and grows a library around it. One constraint is replaced (the course foreign key, below); no table or column is dropped:
--   * notes.course_id becomes optional. A file now belongs to its owner's
--     library (tutor_id is the owner) and is shared to courses through the new
--     course_resources table. Every existing note is backfilled as one
--     attachment to its course, so what students and tutors see today does not
--     change. The course foreign key now sets course_id to NULL when a course is
--     deleted (it deleted the note before): the file stays in the library.
--   * New columns on notes: folder_id, team_shared, deleted_at (soft delete,
--     30 days, RS-06), origin ('course_upload' for rows that exist today,
--     'library' for rows made through the library, which carry the 20 MB and
--     no-video limits as CHECKs).
--   * file_type accepts the legacy Word and PowerPoint types: doc, ppt.
--   * resource_folders: flat folders per owner, optionally shared with the team
--     (agency admins only, enforced by the API).
--   * course_resources: a file or a folder attached to a course. Attaching a
--     folder attaches the files in it, including files added later.
--   * resource_usage(): storage used and library uploads today for the
--     account (5 GB and 200 a day, 15 Upload limits).
--   * purge_deleted_resources(): hard-deletes files deleted more than 30 days
--     ago and queues the object deletions in the same transaction.
-- Every table carries school_id and points at its parents with composite
-- foreign keys, so a row can never sit under another account's parent. All
-- tables are service_role only; the API is the only door.
--
-- Rollback (deploy the previous API and web first). Files uploaded through the
-- library have no course, so remove them from the table before restoring the
-- NOT NULL on course_id, and queue their objects for deletion if they should go:
--   DROP FUNCTION IF EXISTS public.purge_deleted_resources(integer);
--   DROP FUNCTION IF EXISTS public.resource_usage(uuid);
--   DROP TABLE IF EXISTS public.course_resources;
--   ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_folder_fkey;
--   DROP TABLE IF EXISTS public.resource_folders;
--   DROP FUNCTION IF EXISTS public.resource_folders_set_updated_at();
--   ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_library_limits_check;
--   ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_file_type_check;
--   ALTER TABLE public.notes ADD CONSTRAINT notes_file_type_check
--     CHECK (file_type IN ('pdf', 'docx', 'pptx', 'jpg', 'png', 'mp4', 'webm', 'mov'));  -- after deleting doc and ppt rows
--   -- Files whose course was deleted after this migration have course_id NULL too. They
--   -- are kept in storage; decide per file whether to delete them or to attach them to a
--   -- course before running the next line, because the old cascade removed them with the course.
--   DELETE FROM public.notes WHERE course_id IS NULL;                                  -- library-only files
--   ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_course_id_fkey;
--   ALTER TABLE public.notes ADD CONSTRAINT notes_course_id_fkey
--     FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE CASCADE;
--   ALTER TABLE public.notes ALTER COLUMN course_id SET NOT NULL;
--   DROP INDEX IF EXISTS public.idx_upload_intents_library_day;
--   DROP INDEX IF EXISTS public.idx_notes_owner_library;
--   DROP INDEX IF EXISTS public.idx_notes_folder;
--   ALTER TABLE public.notes DROP CONSTRAINT IF EXISTS notes_school_id_id_key;
--   ALTER TABLE public.notes DROP COLUMN IF EXISTS origin, DROP COLUMN IF EXISTS deleted_at,
--     DROP COLUMN IF EXISTS team_shared, DROP COLUMN IF EXISTS folder_id;
-- Files that were attached to a second course lose that attachment on rollback;
-- the course each file was first uploaded to is still in notes.course_id when
-- the file was an existing note.

-- ---------------------------------------------------------------------------
-- Folders
-- ---------------------------------------------------------------------------

CREATE TABLE public.resource_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  -- Agency admins only (enforced by the API): every tutor of the agency can see the folder.
  team_shared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resource_folders_school_id_id_key UNIQUE (school_id, id)
);

CREATE UNIQUE INDEX resource_folders_owner_name_idx
  ON public.resource_folders (school_id, owner_id, lower(btrim(name)));

-- Local to this migration on purpose: public.update_modified_column() comes
-- from an early migration and is missing on the staging database (schema
-- drift), so nothing here depends on it. Same behaviour: set NEW.updated_at.
CREATE OR REPLACE FUNCTION public.resource_folders_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = pg_catalog.now();
  RETURN NEW;
END;
$$;

-- Invoked only by the trigger below; not callable as an RPC.
REVOKE EXECUTE ON FUNCTION public.resource_folders_set_updated_at() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resource_folders_set_updated_at() TO service_role;

CREATE TRIGGER trg_update_timestamp BEFORE UPDATE ON public.resource_folders
  FOR EACH ROW EXECUTE FUNCTION public.resource_folders_set_updated_at();

-- ---------------------------------------------------------------------------
-- Files (notes)
-- ---------------------------------------------------------------------------

ALTER TABLE public.notes
  ADD COLUMN folder_id uuid,
  ADD COLUMN team_shared boolean NOT NULL DEFAULT false,
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN origin text NOT NULL DEFAULT 'course_upload' CHECK (origin IN ('course_upload', 'library'));

ALTER TABLE public.notes ALTER COLUMN course_id DROP NOT NULL;

ALTER TABLE public.notes DROP CONSTRAINT notes_course_id_fkey;
ALTER TABLE public.notes ADD CONSTRAINT notes_course_id_fkey
  FOREIGN KEY (course_id) REFERENCES public.courses(id) ON DELETE SET NULL;

ALTER TABLE public.notes ADD CONSTRAINT notes_school_id_id_key UNIQUE (school_id, id);

-- PostgreSQL 15 column list: only folder_id is cleared when a folder goes.
ALTER TABLE public.notes ADD CONSTRAINT notes_folder_fkey
  FOREIGN KEY (school_id, folder_id) REFERENCES public.resource_folders (school_id, id)
  ON DELETE SET NULL (folder_id);

ALTER TABLE public.notes DROP CONSTRAINT notes_file_type_check;
ALTER TABLE public.notes ADD CONSTRAINT notes_file_type_check
  CHECK (file_type IN ('pdf', 'doc', 'docx', 'ppt', 'pptx', 'jpg', 'png', 'mp4', 'webm', 'mov'));

-- 15 Upload limits: library files are 20 MB at most and never video.
ALTER TABLE public.notes ADD CONSTRAINT notes_library_limits_check
  CHECK (origin = 'course_upload'
    OR (file_size_bytes <= 20971520 AND file_type IN ('pdf', 'doc', 'docx', 'ppt', 'pptx', 'jpg', 'png')));

CREATE INDEX idx_notes_owner_library ON public.notes (school_id, tutor_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX idx_notes_folder ON public.notes (school_id, folder_id) WHERE folder_id IS NOT NULL;

-- Counts library uploads per account per day (resource_usage).
CREATE INDEX idx_upload_intents_library_day
  ON public.upload_intents (school_id, created_at) WHERE context_id = 'library';

-- ---------------------------------------------------------------------------
-- Attachments to courses
-- ---------------------------------------------------------------------------

CREATE TABLE public.course_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  note_id uuid,
  folder_id uuid,
  attached_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_resources_one_target CHECK (num_nonnulls(note_id, folder_id) = 1),
  CONSTRAINT course_resources_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses (school_id, id) ON DELETE CASCADE,
  CONSTRAINT course_resources_note_fkey FOREIGN KEY (school_id, note_id)
    REFERENCES public.notes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT course_resources_folder_fkey FOREIGN KEY (school_id, folder_id)
    REFERENCES public.resource_folders (school_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX course_resources_note_once_idx ON public.course_resources (course_id, note_id) WHERE note_id IS NOT NULL;
CREATE UNIQUE INDEX course_resources_folder_once_idx ON public.course_resources (course_id, folder_id) WHERE folder_id IS NOT NULL;
CREATE INDEX course_resources_note_idx ON public.course_resources (school_id, note_id) WHERE note_id IS NOT NULL;
CREATE INDEX course_resources_folder_idx ON public.course_resources (school_id, folder_id) WHERE folder_id IS NOT NULL;
CREATE INDEX course_resources_course_idx ON public.course_resources (school_id, course_id);

-- Every note that exists today is attached to the course it was uploaded to.
INSERT INTO public.course_resources (school_id, course_id, note_id, attached_by, created_at)
SELECT n.school_id, n.course_id, n.id, n.tutor_id, n.created_at
FROM public.notes n
WHERE n.course_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Lockdown, as for every table: the API is the only door.
ALTER TABLE public.resource_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_resources ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.resource_folders, public.course_resources FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.resource_folders, public.course_resources TO service_role;

-- ---------------------------------------------------------------------------
-- Usage and purge
-- ---------------------------------------------------------------------------

-- Storage counts every file of the account, soft-deleted ones included until
-- they are purged (RS-06). Uploads today counts library upload intents from
-- 00:00 UTC, so a failed upload still counts and nothing can be replayed to
-- get around the limit.
CREATE OR REPLACE FUNCTION public.resource_usage(p_school_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'bytes', (SELECT COALESCE(pg_catalog.sum(n.file_size_bytes), 0)::bigint
              FROM public.notes n WHERE n.school_id = p_school_id),
    'uploads_today', (SELECT pg_catalog.count(*)::integer
              FROM public.upload_intents i
              WHERE i.school_id = p_school_id
                AND i.context_id = 'library'
                AND i.created_at >= pg_catalog.date_trunc('day', pg_catalog.now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')
  );
$$;

REVOKE ALL ON FUNCTION public.resource_usage(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resource_usage(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.purge_deleted_resources(p_limit integer DEFAULT 100)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH candidates AS (
    SELECT n.id FROM public.notes n
    WHERE n.deleted_at IS NOT NULL AND n.deleted_at < pg_catalog.now() - interval '30 days'
    ORDER BY n.deleted_at
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  ), removed AS (
    DELETE FROM public.notes n USING candidates c
    WHERE n.id = c.id
    RETURNING n.school_id, n.file_key
  ), queued AS (
    INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
    SELECT 'delete_private_object', 'delete_private_object:' || r.file_key,
      pg_catalog.jsonb_build_object('fileKey', r.file_key, 'schoolId', r.school_id)
    FROM removed r
    ON CONFLICT (dedupe_key) DO NOTHING
    RETURNING 1
  )
  SELECT pg_catalog.count(*)::integer FROM removed;
$$;

REVOKE ALL ON FUNCTION public.purge_deleted_resources(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_deleted_resources(integer) TO service_role;
