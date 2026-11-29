-- Product courses (04 courses, 20 DM-03): a course pairs students with tutors
-- over time and holds a plan. It is a `courses` row marked kind = 'course'.
-- The older rows in this table are subjects (kind = 'subject', the default) and
-- are not touched: standalone priced subjects, subjects inside programmes and
-- everything that points at them keep working exactly as before.
--
-- Additive only. Nothing is deleted or rewritten:
--   public.courses
--     kind          'subject' (default) or 'course'
--     subject       text, 1 to 60 characters, null on subjects
--     level         text, 1 to 40 characters, optional
--     colour        text, 1 to 20 characters, a palette name kept in code
--     is_trial      boolean, default false
--     status        'active' (default) or 'archived'
--     archived_at   set exactly when status is 'archived'
--     is_sample     boolean, default false, only on a product course
--   courses_course_has_no_parent   a product course has no programme or sub-programme
--   courses_course_name_length     a product course name is 2 to 80 characters
--   courses_one_sample_per_account at most one sample course per account
--   courses_product_list_idx       the Courses list
--   uq_admin_import_course_enrolment  one enrolment per student and product course
--   public.account_onboarding_answers.sample_dismissed_at
--                 set when the owner deletes the sample course, so it never returns
--
-- Rollback (deploy the previous API and web first, then run this):
--   DELETE FROM public.courses WHERE kind = 'course';
--     -- first, because dropping `kind` would turn product courses into
--     -- standalone subjects. This also removes their enrolments, tutor rows,
--     -- plans and lessons through the existing foreign keys.
--   ALTER TABLE public.account_onboarding_answers DROP COLUMN IF EXISTS sample_dismissed_at;
--   DROP INDEX IF EXISTS public.uq_admin_import_course_enrolment;
--   DROP INDEX IF EXISTS public.courses_product_list_idx;
--   DROP INDEX IF EXISTS public.courses_one_sample_per_account;
--   ALTER TABLE public.courses
--     DROP CONSTRAINT IF EXISTS courses_course_name_length,
--     DROP CONSTRAINT IF EXISTS courses_course_has_no_parent,
--     DROP CONSTRAINT IF EXISTS courses_sample_is_course,
--     DROP CONSTRAINT IF EXISTS courses_archived_at_matches_status,
--     DROP CONSTRAINT IF EXISTS courses_status_values,
--     DROP CONSTRAINT IF EXISTS courses_colour_length,
--     DROP CONSTRAINT IF EXISTS courses_level_length,
--     DROP CONSTRAINT IF EXISTS courses_subject_length,
--     DROP CONSTRAINT IF EXISTS courses_kind_values;
--   ALTER TABLE public.courses
--     DROP COLUMN IF EXISTS is_sample, DROP COLUMN IF EXISTS archived_at,
--     DROP COLUMN IF EXISTS status, DROP COLUMN IF EXISTS is_trial,
--     DROP COLUMN IF EXISTS colour, DROP COLUMN IF EXISTS level,
--     DROP COLUMN IF EXISTS subject, DROP COLUMN IF EXISTS kind;
--
-- Before this reaches a database that already has data, this must return no rows:
--   SELECT student_id, course_id, count(*) FROM public.enrolments
--   WHERE source = 'admin_import' AND course_id IS NOT NULL
--   GROUP BY 1, 2 HAVING count(*) > 1;

ALTER TABLE public.courses
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'subject',
  ADD COLUMN IF NOT EXISTS subject text,
  ADD COLUMN IF NOT EXISTS level text,
  ADD COLUMN IF NOT EXISTS colour text,
  ADD COLUMN IF NOT EXISTS is_trial boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_sample boolean NOT NULL DEFAULT false;

ALTER TABLE public.courses
  DROP CONSTRAINT IF EXISTS courses_kind_values,
  DROP CONSTRAINT IF EXISTS courses_subject_length,
  DROP CONSTRAINT IF EXISTS courses_level_length,
  DROP CONSTRAINT IF EXISTS courses_colour_length,
  DROP CONSTRAINT IF EXISTS courses_status_values,
  DROP CONSTRAINT IF EXISTS courses_archived_at_matches_status,
  DROP CONSTRAINT IF EXISTS courses_sample_is_course,
  DROP CONSTRAINT IF EXISTS courses_course_has_no_parent,
  DROP CONSTRAINT IF EXISTS courses_course_name_length;

ALTER TABLE public.courses
  ADD CONSTRAINT courses_kind_values CHECK (kind IN ('subject', 'course')),
  ADD CONSTRAINT courses_subject_length CHECK (subject IS NULL OR char_length(subject) BETWEEN 1 AND 60),
  ADD CONSTRAINT courses_level_length CHECK (level IS NULL OR char_length(level) BETWEEN 1 AND 40),
  ADD CONSTRAINT courses_colour_length CHECK (colour IS NULL OR char_length(colour) BETWEEN 1 AND 20),
  ADD CONSTRAINT courses_status_values CHECK (status IN ('active', 'archived')),
  ADD CONSTRAINT courses_archived_at_matches_status CHECK ((status = 'archived') = (archived_at IS NOT NULL)),
  ADD CONSTRAINT courses_sample_is_course CHECK (NOT is_sample OR kind = 'course'),
  -- A legacy update that gives a product course a parent fails here.
  ADD CONSTRAINT courses_course_has_no_parent CHECK (kind <> 'course' OR (programme_id IS NULL AND sub_programme_id IS NULL)),
  ADD CONSTRAINT courses_course_name_length CHECK (kind <> 'course' OR char_length(btrim(name)) BETWEEN 2 AND 80);

CREATE UNIQUE INDEX IF NOT EXISTS courses_one_sample_per_account
  ON public.courses (school_id) WHERE is_sample;

CREATE INDEX IF NOT EXISTS courses_product_list_idx
  ON public.courses (school_id, status, created_at DESC) WHERE kind = 'course';

-- A student is on a product course once: the same rule as uq_admin_import_programme_enrolment.
CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_import_course_enrolment
  ON public.enrolments (student_id, course_id)
  WHERE source = 'admin_import' AND course_id IS NOT NULL;

ALTER TABLE public.account_onboarding_answers
  ADD COLUMN IF NOT EXISTS sample_dismissed_at timestamptz;
