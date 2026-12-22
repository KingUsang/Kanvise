-- Quizzes: a quiz can belong to one lesson, as homework already can.
--
-- Phase 1 of the lesson redesign lets a tutor set a quiz from a lesson's page, including a one-off lesson. The
-- quiz keeps its course (today every lesson has one, a one-off's being hidden), and now also names the lesson it
-- was set for. Expand only: nothing old reads the column. The composite key keeps the lesson in the quiz's own
-- account; deleting a lesson clears only lesson_id.
--
-- Rollback:
--   ALTER TABLE public.quizzes DROP CONSTRAINT IF EXISTS quizzes_school_lesson_fkey;
--   DROP INDEX IF EXISTS public.quizzes_lesson_idx;
--   ALTER TABLE public.quizzes DROP COLUMN IF EXISTS lesson_id;

ALTER TABLE public.quizzes ADD COLUMN IF NOT EXISTS lesson_id uuid;

ALTER TABLE public.quizzes DROP CONSTRAINT IF EXISTS quizzes_school_lesson_fkey;
ALTER TABLE public.quizzes ADD CONSTRAINT quizzes_school_lesson_fkey
  FOREIGN KEY (school_id, lesson_id) REFERENCES public.live_classes (school_id, id) ON DELETE SET NULL (lesson_id);

CREATE INDEX IF NOT EXISTS quizzes_lesson_idx ON public.quizzes (school_id, lesson_id) WHERE lesson_id IS NOT NULL;
