-- Homework and quizzes (10 HW-01 to HW-05, 11 QZ-01 to QZ-06, 20 DM-12, DM-13, 09 SA-06).
--
-- Additive only. Homework extends the existing assignments and submissions tables (20 DM-12 "Existing, extended"):
-- new columns, three child tables for files and topic choices, and the hand-in and marking functions. Quizzes are
-- small new tables (20 DM-13); the mock and question bank tables are not reused. Nothing here calls
-- update_modified_column() or any function that only some databases have (DEV-DB-018).
--
-- assignments gains: for_student_ids (null = everyone on the course), hand_in_mode, marking_mode, max_mark,
--   lesson_id, topic_ids, from_suggestion, closed_at.
-- submissions gains: answer_text, version, changed_at, redo_asked_at, redo_note. file_key and file_name become
--   optional (a typed answer has no file); the first file stays in them so the old pages keep working.
-- New tables (service_role only, no policies, like every table since the tenancy work):
--   assignment_files, submission_files, submission_topic_choices, homework_reminders,
--   quizzes, quiz_students, quiz_questions, quiz_options, quiz_attempts, quiz_answers
-- New functions (SECURITY DEFINER, search_path empty, service_role only):
--   hand_in_homework, mark_homework, save_quiz_draft, edit_quiz_wording, send_quiz, close_quiz, quiz_start,
--   quiz_save_answer, quiz_finish
--
-- Differences from the spec (see pr-summary.md):
--   * 10 HW-01 stores "From a Kavi suggestion" and 20 DM-12 a Kavi feedback draft. Kavi is checkpoint C, so the
--     flag exists (from_suggestion) and the draft column does not.
--   * 11 QZ-02 allows an image on a question. Not stored here yet; the question card has a seam for it.
--
-- Errors are plain codes in the message (the API maps them): NOT_FOUND, NOT_ON_HOMEWORK, HOMEWORK_CLOSED,
-- ALREADY_MARKED, NOTHING_TO_HAND_IN, TOO_MANY_FILES, WRONG_HAND_IN_MODE, NOT_HANDED_IN, MARK_REQUIRED, MARK_OUT_OF_RANGE,
-- TOPIC_NOT_FOUND, QUIZ_NOT_FOUND, QUIZ_LOCKED, QUIZ_INCOMPLETE, QUIZ_NOT_OPEN, NOT_ON_QUIZ, ALREADY_FINISHED,
-- NOT_STARTED, STUDENT_NOT_ON_COURSE, NO_STUDENTS.
--
-- Rollback (deploy the previous API and web first; this deletes hand-ins' typed answers and every quiz):
--   DROP FUNCTION IF EXISTS public.quiz_finish(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.quiz_save_answer(uuid, uuid, uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.quiz_start(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.close_quiz(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.send_quiz(uuid, uuid, uuid[], timestamptz, boolean, boolean);
--   DROP FUNCTION IF EXISTS public.edit_quiz_wording(uuid, uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.save_quiz_draft(uuid, uuid, uuid, uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.mark_homework(uuid, uuid, uuid, uuid, numeric, text, jsonb, boolean);
--   DROP FUNCTION IF EXISTS public.hand_in_homework(uuid, uuid, uuid, text, jsonb);
--   DROP TABLE IF EXISTS public.quiz_answers, public.quiz_attempts, public.quiz_options, public.quiz_questions,
--     public.quiz_students, public.quizzes, public.homework_reminders, public.submission_topic_choices,
--     public.submission_files, public.assignment_files;
--   -- Put NOT NULL back on submissions.file_key and file_name only after deleting typed-answer hand-ins:
--   --   DELETE FROM public.submissions WHERE file_key IS NULL;
--   ALTER TABLE public.submissions DROP COLUMN redo_note, DROP COLUMN redo_asked_at, DROP COLUMN changed_at,
--     DROP COLUMN version, DROP COLUMN answer_text;
--   ALTER TABLE public.assignments DROP COLUMN closed_at, DROP COLUMN from_suggestion, DROP COLUMN topic_ids,
--     DROP COLUMN lesson_id, DROP COLUMN max_mark, DROP COLUMN marking_mode, DROP COLUMN hand_in_mode,
--     DROP COLUMN for_student_ids;

-- ---------------------------------------------------------------------------
-- Homework: extend assignments and submissions
-- ---------------------------------------------------------------------------

ALTER TABLE public.assignments
  ADD COLUMN for_student_ids uuid[],
  ADD COLUMN hand_in_mode text NOT NULL DEFAULT 'both' CHECK (hand_in_mode IN ('both', 'files', 'text')),
  ADD COLUMN marking_mode text NOT NULL DEFAULT 'mark' CHECK (marking_mode IN ('mark', 'feedback')),
  ADD COLUMN max_mark numeric(6,2) NOT NULL DEFAULT 10 CHECK (max_mark > 0 AND max_mark <= 1000),
  ADD COLUMN lesson_id uuid REFERENCES public.live_classes(id) ON DELETE SET NULL,
  ADD COLUMN topic_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN from_suggestion boolean NOT NULL DEFAULT false,
  ADD COLUMN closed_at timestamptz;
CREATE INDEX assignments_lesson_idx ON public.assignments (lesson_id) WHERE lesson_id IS NOT NULL;

ALTER TABLE public.submissions
  ALTER COLUMN file_key DROP NOT NULL,
  ALTER COLUMN file_name DROP NOT NULL,
  ADD COLUMN answer_text text CHECK (answer_text IS NULL OR char_length(answer_text) <= 20000),
  ADD COLUMN version integer NOT NULL DEFAULT 1,
  ADD COLUMN changed_at timestamptz,
  ADD COLUMN redo_asked_at timestamptz,
  ADD COLUMN redo_note text CHECK (redo_note IS NULL OR char_length(redo_note) <= 5000);
CREATE INDEX submissions_waiting_idx ON public.submissions (school_id, submitted_at) WHERE reviewed_at IS NULL AND redo_asked_at IS NULL;

-- Child records below carry the account key with their parent key. These
-- uniques make the composite foreign keys enforce tenant identity instead of
-- relying on every service-role query to remember a second predicate.
ALTER TABLE public.assignments
  ADD CONSTRAINT assignments_school_id_id_key UNIQUE (school_id, id);
ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_school_id_id_key UNIQUE (school_id, id);
ALTER TABLE public.courses
  ADD CONSTRAINT courses_school_id_id_key UNIQUE (school_id, id);
ALTER TABLE public.live_classes
  ADD CONSTRAINT live_classes_school_id_id_key UNIQUE (school_id, id);
ALTER TABLE public.account_memberships
  ADD CONSTRAINT account_memberships_school_person_id_key UNIQUE (school_id, person_id);
ALTER TABLE public.assignments
  ADD CONSTRAINT assignments_school_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses (school_id, id) ON DELETE CASCADE,
  ADD CONSTRAINT assignments_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE SET NULL;
ALTER TABLE public.submissions
  ADD CONSTRAINT submissions_school_assignment_fkey FOREIGN KEY (school_id, assignment_id)
    REFERENCES public.assignments (school_id, id) ON DELETE CASCADE;

CREATE TABLE public.assignment_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  assignment_id uuid NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 1),
  file_key text NOT NULL,
  file_name text NOT NULL,
  content_type text,
  size_bytes bigint,
  UNIQUE (assignment_id, position),
  UNIQUE (school_id, file_key),
  CONSTRAINT assignment_files_school_assignment_fkey FOREIGN KEY (school_id, assignment_id)
    REFERENCES public.assignments (school_id, id) ON DELETE CASCADE
);

CREATE TABLE public.submission_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 1),
  file_key text NOT NULL,
  file_name text NOT NULL,
  content_type text,
  size_bytes bigint,
  UNIQUE (submission_id, position),
  UNIQUE (school_id, file_key),
  CONSTRAINT submission_files_school_submission_fkey FOREIGN KEY (school_id, submission_id)
    REFERENCES public.submissions (school_id, id) ON DELETE CASCADE
);

-- Got it / Needs more work on a topic the homework checked (10 HW-05). Neither is the start; no row is "none".
CREATE TABLE public.submission_topic_choices (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  submission_id uuid NOT NULL REFERENCES public.submissions(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL REFERENCES public.plan_topics(id) ON DELETE CASCADE,
  choice text NOT NULL CHECK (choice IN ('got_it', 'needs_more_work')),
  PRIMARY KEY (submission_id, topic_id),
  CONSTRAINT submission_topic_choices_school_submission_fkey FOREIGN KEY (school_id, submission_id)
    REFERENCES public.submissions (school_id, id) ON DELETE CASCADE,
  CONSTRAINT submission_topic_choices_school_topic_fkey FOREIGN KEY (school_id, topic_id)
    REFERENCES public.plan_topics (school_id, id) ON DELETE CASCADE
);

-- One Remind a day at most (10 HW-03).
CREATE TABLE public.homework_reminders (
  assignment_id uuid NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  reminded_at timestamptz NOT NULL DEFAULT now(),
  reminded_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  PRIMARY KEY (assignment_id, student_id),
  CONSTRAINT homework_reminders_school_assignment_fkey FOREIGN KEY (school_id, assignment_id)
    REFERENCES public.assignments (school_id, id) ON DELETE CASCADE,
  CONSTRAINT homework_reminders_student_membership_fkey FOREIGN KEY (school_id, student_id)
    REFERENCES public.account_memberships (school_id, person_id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------------
-- Quizzes
-- ---------------------------------------------------------------------------

CREATE TABLE public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  title text NOT NULL DEFAULT '' CHECK (char_length(title) <= 120),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'closed')),
  due_at timestamptz,
  show_answers boolean NOT NULL DEFAULT true,
  shuffle_options boolean NOT NULL DEFAULT true,
  sent_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quizzes_school_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses (school_id, id) ON DELETE CASCADE,
  CONSTRAINT quizzes_sent_has_time CHECK ((status = 'draft') = (sent_at IS NULL))
);
ALTER TABLE public.quizzes ADD CONSTRAINT quizzes_school_id_id_key UNIQUE (school_id, id);
CREATE INDEX quizzes_course_idx ON public.quizzes (school_id, course_id, status);

CREATE TABLE public.quiz_students (
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  PRIMARY KEY (quiz_id, student_id),
  CONSTRAINT quiz_students_school_quiz_fkey FOREIGN KEY (school_id, quiz_id)
    REFERENCES public.quizzes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT quiz_students_student_membership_fkey FOREIGN KEY (school_id, student_id)
    REFERENCES public.account_memberships (school_id, person_id) ON DELETE CASCADE
);
CREATE INDEX quiz_students_student_idx ON public.quiz_students (student_id, school_id);

CREATE TABLE public.quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 1),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 3000),
  topic_id uuid,
  explanation text NOT NULL DEFAULT '' CHECK (char_length(explanation) <= 2000),
  -- Kavi drafts questions in checkpoint C. The two flags are here so the builder and the starting check can read them.
  kavi_drafted boolean NOT NULL DEFAULT false,
  checked boolean NOT NULL DEFAULT false,
  UNIQUE (quiz_id, position) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT quiz_questions_school_id_key UNIQUE (school_id, id),
  CONSTRAINT quiz_questions_school_quiz_fkey FOREIGN KEY (school_id, quiz_id)
    REFERENCES public.quizzes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT quiz_questions_school_topic_fkey FOREIGN KEY (school_id, topic_id)
    REFERENCES public.plan_topics (school_id, id) ON DELETE SET NULL
);

CREATE TABLE public.quiz_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 6),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 500),
  is_correct boolean NOT NULL DEFAULT false,
  UNIQUE (question_id, position) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT quiz_options_school_id_key UNIQUE (school_id, id),
  CONSTRAINT quiz_options_school_question_fkey FOREIGN KEY (school_id, question_id)
    REFERENCES public.quiz_questions (school_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX quiz_options_one_correct_idx ON public.quiz_options (question_id) WHERE is_correct;

-- One attempt per student per quiz, no time limit (11 QZ-03, QZ-05). The unique key is what enforces it.
CREATE TABLE public.quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  score integer CHECK (score IS NULL OR score >= 0),
  total integer CHECK (total IS NULL OR total >= 0),
  is_late boolean NOT NULL DEFAULT false,
  CONSTRAINT quiz_attempts_one_each UNIQUE (quiz_id, student_id),
  CONSTRAINT quiz_attempts_school_id_key UNIQUE (school_id, id),
  CONSTRAINT quiz_attempts_finished_has_score CHECK ((finished_at IS NULL) = (score IS NULL)),
  CONSTRAINT quiz_attempts_school_quiz_fkey FOREIGN KEY (school_id, quiz_id)
    REFERENCES public.quizzes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT quiz_attempts_student_membership_fkey FOREIGN KEY (school_id, student_id)
    REFERENCES public.account_memberships (school_id, person_id) ON DELETE CASCADE
);
CREATE INDEX quiz_attempts_student_idx ON public.quiz_attempts (student_id, school_id);

CREATE TABLE public.quiz_answers (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.quiz_options(id) ON DELETE CASCADE,
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (attempt_id, question_id),
  CONSTRAINT quiz_answers_school_attempt_fkey FOREIGN KEY (school_id, attempt_id)
    REFERENCES public.quiz_attempts (school_id, id) ON DELETE CASCADE,
  CONSTRAINT quiz_answers_school_question_fkey FOREIGN KEY (school_id, question_id)
    REFERENCES public.quiz_questions (school_id, id) ON DELETE CASCADE,
  CONSTRAINT quiz_answers_school_option_fkey FOREIGN KEY (school_id, option_id)
    REFERENCES public.quiz_options (school_id, id) ON DELETE CASCADE
);

ALTER TABLE public.assignment_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_topic_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assignment_files, public.submission_files, public.submission_topic_choices, public.homework_reminders,
  public.quizzes, public.quiz_students, public.quiz_questions, public.quiz_options, public.quiz_attempts,
  public.quiz_answers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.assignment_files, public.submission_files, public.submission_topic_choices, public.homework_reminders,
  public.quizzes, public.quiz_students, public.quiz_questions, public.quiz_options, public.quiz_attempts,
  public.quiz_answers TO service_role;

-- ---------------------------------------------------------------------------
-- Homework: hand in
-- ---------------------------------------------------------------------------

-- Hands work in, or changes it (10 HW-04). p_files is an array of {file_key, file_name, content_type, size_bytes}.
-- Late hand-ins are allowed until the tutor closes the homework; the late flag is set at the first hand-in. The
-- student can change work until it is marked, or after the tutor asked for a redo. Returns {status, submission_id, version}.
CREATE OR REPLACE FUNCTION public.hand_in_homework(p_school_id uuid, p_student_id uuid, p_assignment_id uuid, p_answer text, p_files jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_hw public.assignments%ROWTYPE;
  v_sub public.submissions%ROWTYPE;
  v_answer text := NULLIF(pg_catalog.btrim(COALESCE(p_answer, '')), '');
  v_files jsonb := COALESCE(p_files, '[]'::jsonb);
  v_count integer;
  v_file jsonb;
  v_pos integer := 0;
BEGIN
  SELECT * INTO v_hw FROM public.assignments
  WHERE id = p_assignment_id AND school_id = p_school_id AND is_published FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.account_memberships
    WHERE school_id = p_school_id AND person_id = p_student_id
      AND role = 'learner' AND status = 'active'
  ) THEN RAISE EXCEPTION 'NOT_ON_HOMEWORK'; END IF;
  IF v_hw.for_student_ids IS NOT NULL AND NOT (p_student_id = ANY (v_hw.for_student_ids)) THEN RAISE EXCEPTION 'NOT_ON_HOMEWORK'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.enrolments WHERE school_id = p_school_id AND student_id = p_student_id AND course_id = v_hw.course_id) THEN
    RAISE EXCEPTION 'NOT_ON_HOMEWORK';
  END IF;
  IF pg_catalog.jsonb_typeof(v_files) <> 'array' THEN RAISE EXCEPTION 'NOTHING_TO_HAND_IN'; END IF;
  v_count := pg_catalog.jsonb_array_length(v_files);
  IF v_count > 10 THEN RAISE EXCEPTION 'TOO_MANY_FILES'; END IF;
  IF v_hw.hand_in_mode = 'files' AND v_answer IS NOT NULL THEN RAISE EXCEPTION 'WRONG_HAND_IN_MODE'; END IF;
  IF v_hw.hand_in_mode = 'text' AND v_count > 0 THEN RAISE EXCEPTION 'WRONG_HAND_IN_MODE'; END IF;
  IF v_count = 0 AND v_answer IS NULL THEN RAISE EXCEPTION 'NOTHING_TO_HAND_IN'; END IF;

  SELECT * INTO v_sub FROM public.submissions WHERE assignment_id = p_assignment_id AND student_id = p_student_id FOR UPDATE;
  IF FOUND THEN
    -- Closed stops new hand-ins; a student who already handed in may still open their own work but not change it.
    IF v_hw.closed_at IS NOT NULL THEN RAISE EXCEPTION 'HOMEWORK_CLOSED'; END IF;
    IF v_sub.reviewed_at IS NOT NULL AND v_sub.redo_asked_at IS NULL THEN RAISE EXCEPTION 'ALREADY_MARKED'; END IF;
    DELETE FROM public.submission_files WHERE submission_id = v_sub.id;
    UPDATE public.submissions
    SET answer_text = v_answer, version = v_sub.version + 1, changed_at = pg_catalog.now(),
        file_key = v_files -> 0 ->> 'file_key', file_name = v_files -> 0 ->> 'file_name',
        redo_asked_at = NULL, redo_note = NULL, reviewed_at = NULL, reviewed_by = NULL, score = NULL, feedback = NULL
    WHERE id = v_sub.id;
  ELSE
    IF v_hw.closed_at IS NOT NULL THEN RAISE EXCEPTION 'HOMEWORK_CLOSED'; END IF;
    INSERT INTO public.submissions (school_id, assignment_id, student_id, answer_text, file_key, file_name, is_late)
    VALUES (p_school_id, p_assignment_id, p_student_id, v_answer, v_files -> 0 ->> 'file_key', v_files -> 0 ->> 'file_name',
      pg_catalog.now() > v_hw.deadline_at)
    RETURNING * INTO v_sub;
  END IF;

  FOR v_file IN SELECT pg_catalog.jsonb_array_elements(v_files) LOOP
    v_pos := v_pos + 1;
    INSERT INTO public.submission_files (school_id, submission_id, position, file_key, file_name, content_type, size_bytes)
    VALUES (p_school_id, v_sub.id, v_pos, v_file ->> 'file_key', v_file ->> 'file_name', v_file ->> 'content_type',
      NULLIF(v_file ->> 'size_bytes', '')::bigint);
  END LOOP;
  SELECT version INTO v_sub.version FROM public.submissions WHERE id = v_sub.id;
  RETURN pg_catalog.jsonb_build_object('status', 'ok', 'submission_id', v_sub.id, 'version', v_sub.version, 'is_late', v_sub.is_late);
END;
$$;

-- ---------------------------------------------------------------------------
-- Homework: marking
-- ---------------------------------------------------------------------------

-- Saves a mark and feedback, or asks for a redo (10 HW-05). p_choices is [{topic_id, choice}] with got_it or
-- needs_more_work; Got it proposes Knows it, Needs more work proposes Needs work. Nothing changes a status: the
-- rows are proposals for Review changes (04 CRS-08). Earlier waiting proposals from this hand-in are withdrawn first,
-- so a second save never leaves two rows for one topic. Returns {status, proposals}.
CREATE OR REPLACE FUNCTION public.mark_homework(p_school_id uuid, p_actor_id uuid, p_assignment_id uuid, p_student_id uuid,
  p_mark numeric, p_feedback text, p_choices jsonb, p_redo boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_hw public.assignments%ROWTYPE;
  v_sub public.submissions%ROWTYPE;
  v_choice jsonb;
  v_rows jsonb := '[]'::jsonb;
  v_feedback text := NULLIF(pg_catalog.btrim(COALESCE(p_feedback, '')), '');
  v_added integer := 0;
BEGIN
  SELECT * INTO v_hw FROM public.assignments WHERE id = p_assignment_id AND school_id = p_school_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
  SELECT * INTO v_sub FROM public.submissions WHERE assignment_id = p_assignment_id AND student_id = p_student_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_HANDED_IN'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.account_memberships
    WHERE school_id = p_school_id AND person_id = p_student_id
      AND role = 'learner' AND status = 'active'
  ) THEN RAISE EXCEPTION 'NOT_HANDED_IN'; END IF;
  IF v_feedback IS NOT NULL AND char_length(v_feedback) > 5000 THEN RAISE EXCEPTION 'FEEDBACK_TOO_LONG'; END IF;

  IF p_redo THEN
    UPDATE public.submissions
    SET redo_asked_at = pg_catalog.now(), redo_note = v_feedback, reviewed_at = NULL, reviewed_by = NULL, score = NULL, feedback = NULL
    WHERE id = v_sub.id;
    UPDATE public.topic_status_proposals SET state = 'withdrawn', decided_by = p_actor_id, decided_at = pg_catalog.now()
    WHERE school_id = p_school_id AND source = 'homework' AND source_id = p_assignment_id AND student_id = p_student_id AND state = 'pending';
    DELETE FROM public.submission_topic_choices WHERE submission_id = v_sub.id;
    RETURN pg_catalog.jsonb_build_object('status', 'redo', 'proposals', 0);
  END IF;

  IF v_hw.marking_mode = 'mark' THEN
    IF p_mark IS NULL THEN RAISE EXCEPTION 'MARK_REQUIRED'; END IF;
    IF p_mark < 0 OR p_mark > v_hw.max_mark THEN RAISE EXCEPTION 'MARK_OUT_OF_RANGE'; END IF;
  END IF;

  DELETE FROM public.submission_topic_choices WHERE submission_id = v_sub.id;
  UPDATE public.topic_status_proposals SET state = 'withdrawn', decided_by = p_actor_id, decided_at = pg_catalog.now()
  WHERE school_id = p_school_id AND source = 'homework' AND source_id = p_assignment_id AND student_id = p_student_id AND state = 'pending';
  IF p_choices IS NOT NULL AND pg_catalog.jsonb_typeof(p_choices) = 'array' THEN
    FOR v_choice IN SELECT pg_catalog.jsonb_array_elements(p_choices) LOOP
      IF (v_choice ->> 'choice') NOT IN ('got_it', 'needs_more_work') THEN RAISE EXCEPTION 'TOPIC_NOT_FOUND'; END IF;
      IF NOT EXISTS (SELECT 1 FROM public.plan_topics WHERE id = (v_choice ->> 'topic_id')::uuid AND course_id = v_hw.course_id AND school_id = p_school_id) THEN
        RAISE EXCEPTION 'TOPIC_NOT_FOUND';
      END IF;
      INSERT INTO public.submission_topic_choices (school_id, submission_id, topic_id, choice)
      VALUES (p_school_id, v_sub.id, (v_choice ->> 'topic_id')::uuid, v_choice ->> 'choice')
      ON CONFLICT (submission_id, topic_id) DO UPDATE SET choice = EXCLUDED.choice;
      v_rows := v_rows || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'topic_id', v_choice ->> 'topic_id', 'student_id', p_student_id,
        'status', CASE v_choice ->> 'choice' WHEN 'got_it' THEN 'knows_it' ELSE 'needs_work' END,
        'source', 'homework', 'source_id', p_assignment_id));
    END LOOP;
  END IF;

  UPDATE public.submissions
  SET score = CASE WHEN v_hw.marking_mode = 'mark' THEN p_mark ELSE NULL END, feedback = v_feedback,
      reviewed_at = pg_catalog.now(), reviewed_by = p_actor_id, redo_asked_at = NULL, redo_note = NULL
  WHERE id = v_sub.id;

  IF pg_catalog.jsonb_array_length(v_rows) > 0 THEN
    BEGIN
      v_added := public.create_topic_status_proposals(p_school_id, v_hw.course_id, v_rows);
    EXCEPTION WHEN OTHERS THEN
      -- A student who left the course since cannot be proposed for; the mark itself is kept.
      v_added := 0;
    END;
  END IF;
  RETURN pg_catalog.jsonb_build_object('status', 'ok', 'proposals', v_added);
END;
$$;

-- ---------------------------------------------------------------------------
-- Quizzes: write, send, close
-- ---------------------------------------------------------------------------

-- Replaces a quiz's title and questions. p_quiz_id is null for a new quiz. Shape:
--   {title, questions: [{body, topic_id, explanation, kavi_drafted, checked, options: [{body, is_correct}]}]}
-- A draft is saved as it is (it may be incomplete; the amber dots show what is missing). Questions, options and
-- topics are locked once anyone has started (11 "Editing a sent quiz"): use edit_quiz_wording then.
-- Returns the quiz id.
CREATE OR REPLACE FUNCTION public.save_quiz_draft(p_school_id uuid, p_actor_id uuid, p_course_id uuid, p_quiz_id uuid, p_body jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_id uuid;
  v_q jsonb;
  v_o jsonb;
  v_qid uuid;
  v_qpos integer := 0;
  v_opos integer;
  v_topic uuid;
  v_course_id uuid;
BEGIN
  IF p_quiz_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.courses WHERE id = p_course_id AND school_id = p_school_id) THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
    v_course_id := p_course_id;
    INSERT INTO public.quizzes (school_id, course_id, created_by, title)
    VALUES (p_school_id, p_course_id, p_actor_id, pg_catalog.left(COALESCE(pg_catalog.btrim(p_body ->> 'title'), ''), 120))
    RETURNING id INTO v_id;
  ELSE
    SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id AND school_id = p_school_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
    IF v_quiz.status = 'closed' OR EXISTS (SELECT 1 FROM public.quiz_attempts WHERE quiz_id = p_quiz_id) THEN RAISE EXCEPTION 'QUIZ_LOCKED'; END IF;
    v_id := p_quiz_id;
    v_course_id := v_quiz.course_id;
    UPDATE public.quizzes SET title = pg_catalog.left(COALESCE(pg_catalog.btrim(p_body ->> 'title'), ''), 120), updated_at = pg_catalog.now() WHERE id = v_id;
    DELETE FROM public.quiz_questions WHERE quiz_id = v_id;
  END IF;

  IF p_body ? 'questions' AND pg_catalog.jsonb_typeof(p_body -> 'questions') = 'array' THEN
    IF pg_catalog.jsonb_array_length(p_body -> 'questions') > 100 THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
    FOR v_q IN SELECT pg_catalog.jsonb_array_elements(p_body -> 'questions') LOOP
      v_qpos := v_qpos + 1;
      v_topic := NULLIF(v_q ->> 'topic_id', '')::uuid;
      IF v_topic IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.plan_topics WHERE id = v_topic AND course_id = v_course_id AND school_id = p_school_id) THEN
        RAISE EXCEPTION 'TOPIC_NOT_FOUND';
      END IF;
      INSERT INTO public.quiz_questions (quiz_id, school_id, position, body, topic_id, explanation, kavi_drafted, checked)
      VALUES (v_id, p_school_id, v_qpos, pg_catalog.left(COALESCE(v_q ->> 'body', ''), 3000), v_topic,
        pg_catalog.left(COALESCE(v_q ->> 'explanation', ''), 2000),
        COALESCE((v_q ->> 'kavi_drafted')::boolean, false), COALESCE((v_q ->> 'checked')::boolean, false))
      RETURNING id INTO v_qid;
      v_opos := 0;
      IF v_q ? 'options' AND pg_catalog.jsonb_typeof(v_q -> 'options') = 'array' THEN
        IF pg_catalog.jsonb_array_length(v_q -> 'options') > 6 THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
        FOR v_o IN SELECT pg_catalog.jsonb_array_elements(v_q -> 'options') LOOP
          v_opos := v_opos + 1;
          INSERT INTO public.quiz_options (school_id, question_id, position, body, is_correct)
          VALUES (p_school_id, v_qid, v_opos, pg_catalog.left(COALESCE(v_o ->> 'body', ''), 500), COALESCE((v_o ->> 'is_correct')::boolean, false));
        END LOOP;
      END IF;
    END LOOP;
  END IF;
  RETURN v_id;
END;
$$;

-- Edit wording on a sent quiz: question text, explanations and option text, by id. Nothing else moves.
-- Shape: {title, questions: [{id, body, explanation, options: [{id, body}]}]}
CREATE OR REPLACE FUNCTION public.edit_quiz_wording(p_school_id uuid, p_quiz_id uuid, p_body jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_q jsonb;
  v_o jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.quizzes WHERE id = p_quiz_id AND school_id = p_school_id AND status <> 'draft') THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
  IF p_body ? 'title' THEN
    UPDATE public.quizzes SET title = pg_catalog.left(pg_catalog.btrim(p_body ->> 'title'), 120), updated_at = pg_catalog.now() WHERE id = p_quiz_id;
  END IF;
  IF p_body ? 'questions' AND pg_catalog.jsonb_typeof(p_body -> 'questions') = 'array' THEN
    FOR v_q IN SELECT pg_catalog.jsonb_array_elements(p_body -> 'questions') LOOP
      IF char_length(pg_catalog.btrim(COALESCE(v_q ->> 'body', ''))) = 0 THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
      UPDATE public.quiz_questions
      SET body = pg_catalog.left(v_q ->> 'body', 3000), explanation = pg_catalog.left(COALESCE(v_q ->> 'explanation', ''), 2000)
      WHERE id = (v_q ->> 'id')::uuid AND quiz_id = p_quiz_id;
      IF v_q ? 'options' AND pg_catalog.jsonb_typeof(v_q -> 'options') = 'array' THEN
        FOR v_o IN SELECT pg_catalog.jsonb_array_elements(v_q -> 'options') LOOP
          IF char_length(pg_catalog.btrim(COALESCE(v_o ->> 'body', ''))) = 0 THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
          UPDATE public.quiz_options SET body = pg_catalog.left(v_o ->> 'body', 500)
          WHERE id = (v_o ->> 'id')::uuid AND question_id = (v_q ->> 'id')::uuid;
        END LOOP;
      END IF;
    END LOOP;
  END IF;
END;
$$;

-- Sends a draft to students (11 QZ-04). Every question needs text, two or more options with text, one correct
-- option and a topic. Returns the number of students.
CREATE OR REPLACE FUNCTION public.send_quiz(p_school_id uuid, p_quiz_id uuid, p_student_ids uuid[], p_due_at timestamptz,
  p_show_answers boolean, p_shuffle boolean)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_ids uuid[];
  v_count integer;
BEGIN
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
  IF v_quiz.status <> 'draft' THEN RAISE EXCEPTION 'QUIZ_LOCKED'; END IF;
  IF char_length(pg_catalog.btrim(v_quiz.title)) = 0 THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.quiz_questions WHERE quiz_id = p_quiz_id) THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.quiz_questions q
    WHERE q.quiz_id = p_quiz_id AND (
      char_length(pg_catalog.btrim(q.body)) = 0 OR q.topic_id IS NULL
      OR (SELECT pg_catalog.count(*) FROM public.quiz_options o WHERE o.question_id = q.id AND char_length(pg_catalog.btrim(o.body)) > 0) < 2
      OR EXISTS (SELECT 1 FROM public.quiz_options o WHERE o.question_id = q.id AND char_length(pg_catalog.btrim(o.body)) = 0)
      OR (SELECT pg_catalog.count(*) FROM public.quiz_options o WHERE o.question_id = q.id AND o.is_correct) <> 1)
  ) THEN RAISE EXCEPTION 'QUIZ_INCOMPLETE'; END IF;

  SELECT pg_catalog.array_agg(DISTINCT e.student_id) INTO v_ids
  FROM public.enrolments e
  WHERE e.school_id = p_school_id AND e.course_id = v_quiz.course_id AND e.student_id = ANY (COALESCE(p_student_ids, '{}'::uuid[]))
    AND EXISTS (
      SELECT 1 FROM public.account_memberships m
      WHERE m.school_id = p_school_id AND m.person_id = e.student_id
        AND m.role = 'learner' AND m.status = 'active'
    );
  v_count := COALESCE(pg_catalog.cardinality(v_ids), 0);
  IF v_count = 0 THEN RAISE EXCEPTION 'NO_STUDENTS'; END IF;
  IF v_count <> pg_catalog.cardinality(ARRAY(SELECT DISTINCT unnest(p_student_ids))) THEN RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE'; END IF;

  INSERT INTO public.quiz_students (quiz_id, student_id, school_id)
  SELECT p_quiz_id, unnest(v_ids), p_school_id;
  UPDATE public.quizzes
  SET status = 'sent', sent_at = pg_catalog.now(), due_at = p_due_at, show_answers = COALESCE(p_show_answers, true),
      shuffle_options = COALESCE(p_shuffle, true), updated_at = pg_catalog.now()
  WHERE id = p_quiz_id;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.close_quiz(p_school_id uuid, p_quiz_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.quizzes SET status = 'closed', closed_at = pg_catalog.now(), updated_at = pg_catalog.now()
  WHERE id = p_quiz_id AND school_id = p_school_id AND status = 'sent';
  IF NOT FOUND THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- Quizzes: taking (11 QZ-05). One attempt each, enforced by the unique key.
-- ---------------------------------------------------------------------------

-- Starts the attempt, or returns the one already started. A closed quiz cannot be started, but a student already
-- part-way through can finish. Returns {attempt_id, finished}.
CREATE OR REPLACE FUNCTION public.quiz_start(p_school_id uuid, p_student_id uuid, p_quiz_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_quiz public.quizzes%ROWTYPE;
  v_attempt public.quiz_attempts%ROWTYPE;
BEGIN
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id AND school_id = p_school_id AND status IN ('sent', 'closed');
  IF NOT FOUND THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.account_memberships
    WHERE school_id = p_school_id AND person_id = p_student_id
      AND role = 'learner' AND status = 'active'
  ) THEN RAISE EXCEPTION 'NOT_ON_QUIZ'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.quiz_students WHERE school_id = p_school_id AND quiz_id = p_quiz_id AND student_id = p_student_id) THEN RAISE EXCEPTION 'NOT_ON_QUIZ'; END IF;
  SELECT * INTO v_attempt FROM public.quiz_attempts WHERE quiz_id = p_quiz_id AND student_id = p_student_id;
  IF FOUND THEN
    RETURN pg_catalog.jsonb_build_object('attempt_id', v_attempt.id, 'finished', v_attempt.finished_at IS NOT NULL);
  END IF;
  IF v_quiz.status <> 'sent' THEN RAISE EXCEPTION 'QUIZ_NOT_OPEN'; END IF;
  INSERT INTO public.quiz_attempts (quiz_id, student_id, school_id, is_late)
  VALUES (p_quiz_id, p_student_id, p_school_id, v_quiz.due_at IS NOT NULL AND pg_catalog.now() > v_quiz.due_at)
  ON CONFLICT (quiz_id, student_id) DO NOTHING
  RETURNING * INTO v_attempt;
  IF NOT FOUND THEN
    SELECT * INTO v_attempt FROM public.quiz_attempts WHERE quiz_id = p_quiz_id AND student_id = p_student_id;
  END IF;
  RETURN pg_catalog.jsonb_build_object('attempt_id', v_attempt.id, 'finished', v_attempt.finished_at IS NOT NULL);
END;
$$;

-- Saves one answer as soon as it is chosen. A chosen answer can be changed until the quiz is handed in.
CREATE OR REPLACE FUNCTION public.quiz_save_answer(p_school_id uuid, p_student_id uuid, p_quiz_id uuid, p_question_id uuid, p_option_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.quiz_attempts%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.account_memberships
    WHERE school_id = p_school_id AND person_id = p_student_id
      AND role = 'learner' AND status = 'active'
  ) THEN RAISE EXCEPTION 'NOT_STARTED'; END IF;
  SELECT * INTO v_attempt FROM public.quiz_attempts
  WHERE quiz_id = p_quiz_id AND student_id = p_student_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_STARTED'; END IF;
  IF v_attempt.finished_at IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_FINISHED'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.quiz_options o JOIN public.quiz_questions q ON q.id = o.question_id AND q.school_id = o.school_id
    WHERE o.school_id = p_school_id AND q.school_id = p_school_id
      AND o.id = p_option_id AND q.id = p_question_id AND q.quiz_id = p_quiz_id
  ) THEN RAISE EXCEPTION 'QUIZ_NOT_FOUND'; END IF;
  INSERT INTO public.quiz_answers (school_id, attempt_id, question_id, option_id)
  VALUES (p_school_id, v_attempt.id, p_question_id, p_option_id)
  ON CONFLICT (attempt_id, question_id) DO UPDATE SET option_id = EXCLUDED.option_id, answered_at = pg_catalog.now();
END;
$$;

-- Hands the quiz in: scores it (one mark a question, an unanswered question is wrong) and makes the course plan
-- proposals of the quiz rule (04 Topic status model, 11 QZ-06): Knows it when a student got every question on a topic
-- right (at least two questions), Needs work when they got half or fewer right. Rows start as proposals only.
-- Returns {score, total}. A second call raises ALREADY_FINISHED: there is one attempt.
CREATE OR REPLACE FUNCTION public.quiz_finish(p_school_id uuid, p_student_id uuid, p_quiz_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.quiz_attempts%ROWTYPE;
  v_quiz public.quizzes%ROWTYPE;
  v_score integer;
  v_total integer;
  v_rows jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.account_memberships
    WHERE school_id = p_school_id AND person_id = p_student_id
      AND role = 'learner' AND status = 'active'
  ) THEN RAISE EXCEPTION 'NOT_STARTED'; END IF;
  SELECT * INTO v_attempt FROM public.quiz_attempts
  WHERE quiz_id = p_quiz_id AND student_id = p_student_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_STARTED'; END IF;
  IF v_attempt.finished_at IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_FINISHED'; END IF;
  SELECT * INTO v_quiz FROM public.quizzes WHERE id = p_quiz_id AND school_id = p_school_id;

  SELECT pg_catalog.count(*)::integer INTO v_total FROM public.quiz_questions WHERE quiz_id = p_quiz_id;
  SELECT pg_catalog.count(*)::integer INTO v_score
  FROM public.quiz_answers a JOIN public.quiz_options o ON o.id = a.option_id
  WHERE a.attempt_id = v_attempt.id AND o.is_correct;

  UPDATE public.quiz_attempts SET finished_at = pg_catalog.now(), score = v_score, total = v_total WHERE id = v_attempt.id;

  WITH per_topic AS (
    SELECT q.topic_id, pg_catalog.count(*) AS asked,
           pg_catalog.count(*) FILTER (WHERE o.is_correct) AS right_count
    FROM public.quiz_questions q
    LEFT JOIN public.quiz_answers a ON a.question_id = q.id AND a.attempt_id = v_attempt.id
    LEFT JOIN public.quiz_options o ON o.id = a.option_id
    WHERE q.quiz_id = p_quiz_id AND q.topic_id IS NOT NULL
    GROUP BY q.topic_id
  )
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'topic_id', topic_id, 'student_id', p_student_id,
    'status', CASE WHEN asked >= 2 AND right_count = asked THEN 'knows_it' ELSE 'needs_work' END,
    'source', 'quiz', 'source_id', p_quiz_id)), '[]'::jsonb)
  INTO v_rows
  FROM per_topic
  WHERE (asked >= 2 AND right_count = asked) OR right_count * 2 <= asked;

  IF pg_catalog.jsonb_array_length(v_rows) > 0 THEN
    BEGIN
      PERFORM public.create_topic_status_proposals(p_school_id, v_quiz.course_id, v_rows);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;
  RETURN pg_catalog.jsonb_build_object('score', v_score, 'total', v_total);
END;
$$;

REVOKE ALL ON FUNCTION public.hand_in_homework(uuid, uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_homework(uuid, uuid, uuid, uuid, numeric, text, jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.save_quiz_draft(uuid, uuid, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.edit_quiz_wording(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.send_quiz(uuid, uuid, uuid[], timestamptz, boolean, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.close_quiz(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quiz_start(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quiz_save_answer(uuid, uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.quiz_finish(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hand_in_homework(uuid, uuid, uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_homework(uuid, uuid, uuid, uuid, numeric, text, jsonb, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.save_quiz_draft(uuid, uuid, uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.edit_quiz_wording(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.send_quiz(uuid, uuid, uuid[], timestamptz, boolean, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_quiz(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.quiz_start(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.quiz_save_answer(uuid, uuid, uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.quiz_finish(uuid, uuid, uuid) TO service_role;
