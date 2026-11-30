-- Step 8 Starting Check (Without Kavi).
--
-- The check is a course-scoped diagnostic, not a Quiz or a retired Mock. The
-- API owns active-account and course-membership checks; these tables keep the
-- same account key on every relationship so a database rebuild cannot store a
-- cross-account child row.

CREATE TABLE public.starting_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  created_by uuid NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'cancelled')),
  length text NOT NULL DEFAULT 'standard' CHECK (length IN ('quick', 'standard', 'full')),
  sent_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT starting_checks_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT starting_checks_creator_membership_fkey FOREIGN KEY (school_id, created_by)
    REFERENCES public.account_memberships(school_id, person_id),
  CONSTRAINT starting_checks_school_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses(school_id, id) ON DELETE CASCADE
);

CREATE TABLE public.starting_check_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  check_id uuid NOT NULL,
  topic_id uuid NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  CONSTRAINT starting_check_topics_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT starting_check_topics_school_check_fkey FOREIGN KEY (school_id, check_id)
    REFERENCES public.starting_checks(school_id, id) ON DELETE CASCADE,
  CONSTRAINT starting_check_topics_school_topic_fkey FOREIGN KEY (school_id, topic_id)
    REFERENCES public.plan_topics(school_id, id) ON DELETE CASCADE,
  CONSTRAINT starting_check_topics_unique_topic UNIQUE (check_id, topic_id),
  CONSTRAINT starting_check_topics_unique_position UNIQUE (check_id, position)
);

CREATE TABLE public.starting_check_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  check_id uuid NOT NULL,
  topic_id uuid NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 3000),
  options jsonb NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) = 4),
  correct_option smallint NOT NULL CHECK (correct_option BETWEEN 0 AND 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT starting_check_questions_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT starting_check_questions_school_check_fkey FOREIGN KEY (school_id, check_id)
    REFERENCES public.starting_checks(school_id, id) ON DELETE CASCADE,
  CONSTRAINT starting_check_questions_school_topic_fkey FOREIGN KEY (school_id, topic_id)
    REFERENCES public.plan_topics(school_id, id) ON DELETE CASCADE,
  CONSTRAINT starting_check_questions_unique_position UNIQUE (check_id, topic_id, position)
);

CREATE TABLE public.starting_check_recipients (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  check_id uuid NOT NULL,
  student_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (check_id, student_id),
  CONSTRAINT starting_check_recipients_school_check_fkey FOREIGN KEY (school_id, check_id)
    REFERENCES public.starting_checks(school_id, id) ON DELETE CASCADE,
  CONSTRAINT starting_check_recipients_student_membership_fkey FOREIGN KEY (school_id, student_id)
    REFERENCES public.account_memberships(school_id, person_id) ON DELETE CASCADE
);

CREATE TABLE public.starting_check_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  check_id uuid NOT NULL,
  student_id uuid NOT NULL,
  token_hash text UNIQUE,
  token_expires_at timestamptz,
  revoked_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  current_position integer NOT NULL DEFAULT 0 CHECK (current_position >= 0),
  opened_at timestamptz,
  open_count integer NOT NULL DEFAULT 0 CHECK (open_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT starting_check_attempts_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT starting_check_attempts_school_check_fkey FOREIGN KEY (school_id, check_id)
    REFERENCES public.starting_checks(school_id, id) ON DELETE CASCADE,
  CONSTRAINT starting_check_attempts_student_membership_fkey FOREIGN KEY (school_id, student_id)
    REFERENCES public.account_memberships(school_id, person_id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX starting_check_one_active_attempt
  ON public.starting_check_attempts(check_id, student_id)
  WHERE revoked_at IS NULL AND finished_at IS NULL;

CREATE TABLE public.starting_check_answers (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL,
  question_id uuid NOT NULL,
  option_index smallint NOT NULL CHECK (option_index BETWEEN 0 AND 4),
  is_correct boolean NOT NULL,
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (attempt_id, question_id),
  CONSTRAINT starting_check_answers_school_attempt_fkey FOREIGN KEY (school_id, attempt_id)
    REFERENCES public.starting_check_attempts(school_id, id) ON DELETE CASCADE,
  CONSTRAINT starting_check_answers_school_question_fkey FOREIGN KEY (school_id, question_id)
    REFERENCES public.starting_check_questions(school_id, id) ON DELETE CASCADE
);

CREATE TABLE public.starting_check_results (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL,
  topic_id uuid NOT NULL,
  correct_count integer NOT NULL CHECK (correct_count >= 0),
  question_count integer NOT NULL CHECK (question_count > 0),
  result text NOT NULL CHECK (result IN ('knows_it', 'needs_work', 'not_sure', 'skipped')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (attempt_id, topic_id),
  CONSTRAINT starting_check_results_school_attempt_fkey FOREIGN KEY (school_id, attempt_id)
    REFERENCES public.starting_check_attempts(school_id, id) ON DELETE CASCADE,
  CONSTRAINT starting_check_results_school_topic_fkey FOREIGN KEY (school_id, topic_id)
    REFERENCES public.plan_topics(school_id, id) ON DELETE CASCADE
);

CREATE INDEX starting_checks_course_idx ON public.starting_checks(school_id, course_id, created_at DESC);
CREATE INDEX starting_check_attempts_student_idx ON public.starting_check_attempts(school_id, student_id, created_at DESC);
CREATE INDEX starting_check_answers_question_idx ON public.starting_check_answers(school_id, question_id);

ALTER TABLE public.starting_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.starting_check_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.starting_check_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.starting_check_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.starting_check_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.starting_check_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.starting_check_results ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.starting_checks, public.starting_check_topics, public.starting_check_questions,
  public.starting_check_recipients, public.starting_check_attempts, public.starting_check_answers,
  public.starting_check_results FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.starting_checks, public.starting_check_topics, public.starting_check_questions,
  public.starting_check_recipients, public.starting_check_attempts, public.starting_check_answers,
  public.starting_check_results TO service_role;

-- Sending is one transaction: revoke an earlier open attempt, verify current
-- account membership plus course enrolment, then create the replacement.
CREATE OR REPLACE FUNCTION public.send_starting_check(
  p_school_id uuid,
  p_check_id uuid,
  p_students jsonb,
  p_expires_at timestamptz,
  p_now timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_check public.starting_checks%ROWTYPE;
  v_row jsonb;
  v_student uuid;
  v_token_hash text;
  v_attempt uuid;
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF pg_catalog.jsonb_typeof(p_students) <> 'array' OR pg_catalog.jsonb_array_length(p_students) = 0 THEN
    RAISE EXCEPTION 'NO_STUDENTS';
  END IF;
  SELECT * INTO v_check FROM public.starting_checks
  WHERE id = p_check_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND OR v_check.status = 'cancelled' THEN RAISE EXCEPTION 'CHECK_NOT_FOUND'; END IF;
  FOR v_row IN SELECT pg_catalog.jsonb_array_elements(p_students) LOOP
    v_student := (v_row ->> 'student_id')::uuid;
    v_token_hash := NULLIF(v_row ->> 'token_hash', '');
    IF NOT EXISTS (
      SELECT 1 FROM public.account_memberships membership
      WHERE membership.school_id = p_school_id AND membership.person_id = v_student
        AND membership.role = 'learner' AND membership.status = 'active'
    ) OR NOT EXISTS (
      SELECT 1
      FROM public.enrolments enrolment
      JOIN public.courses course
        ON course.school_id = p_school_id AND course.id = v_check.course_id
      LEFT JOIN public.sub_programmes sub_programme
        ON sub_programme.school_id = p_school_id AND sub_programme.id = course.sub_programme_id
      WHERE enrolment.school_id = p_school_id AND enrolment.student_id = v_student
        AND (
          enrolment.course_id = v_check.course_id
          OR enrolment.programme_id = course.programme_id
          OR enrolment.sub_programme_id = course.sub_programme_id
          OR enrolment.programme_id = sub_programme.programme_id
        )
    ) THEN
      RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE';
    END IF;
    UPDATE public.starting_check_attempts
    SET revoked_at = p_now, updated_at = p_now
    WHERE school_id = p_school_id AND check_id = p_check_id AND student_id = v_student
      AND revoked_at IS NULL AND finished_at IS NULL;
    INSERT INTO public.starting_check_attempts (school_id, check_id, student_id, token_hash, token_expires_at)
    VALUES (p_school_id, p_check_id, v_student, v_token_hash, CASE WHEN v_token_hash IS NULL THEN NULL ELSE p_expires_at END)
    RETURNING id INTO v_attempt;
    INSERT INTO public.starting_check_recipients (school_id, check_id, student_id)
    VALUES (p_school_id, p_check_id, v_student)
    ON CONFLICT (check_id, student_id) DO NOTHING;
    v_result := v_result || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'attempt_id', v_attempt, 'student_id', v_student,
      'token_expires_at', CASE WHEN v_token_hash IS NULL THEN NULL ELSE p_expires_at END
    ));
  END LOOP;
  UPDATE public.starting_checks SET status = 'sent', sent_at = COALESCE(sent_at, p_now), updated_at = p_now
  WHERE id = p_check_id AND school_id = p_school_id;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.send_starting_check(uuid, uuid, jsonb, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_starting_check(uuid, uuid, jsonb, timestamptz, timestamptz) TO service_role;

-- Save one answer without exposing the correct option to the caller. Option 4
-- is the deliberate Not sure choice and is never correct.
CREATE OR REPLACE FUNCTION public.save_starting_check_answer(
  p_school_id uuid,
  p_attempt_id uuid,
  p_question_id uuid,
  p_option_index smallint,
  p_now timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.starting_check_attempts%ROWTYPE;
  v_question public.starting_check_questions%ROWTYPE;
  v_correct boolean;
BEGIN
  SELECT * INTO v_attempt FROM public.starting_check_attempts
  WHERE id = p_attempt_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND OR v_attempt.revoked_at IS NOT NULL OR v_attempt.finished_at IS NOT NULL
     OR (v_attempt.token_expires_at IS NOT NULL AND v_attempt.token_expires_at <= p_now) THEN
    RAISE EXCEPTION 'ATTEMPT_UNAVAILABLE';
  END IF;
  SELECT * INTO v_question FROM public.starting_check_questions
  WHERE id = p_question_id AND school_id = p_school_id AND check_id = v_attempt.check_id;
  IF NOT FOUND OR p_option_index NOT BETWEEN 0 AND 4 THEN RAISE EXCEPTION 'QUESTION_NOT_FOUND'; END IF;
  v_correct := p_option_index < 4 AND p_option_index = v_question.correct_option;
  INSERT INTO public.starting_check_answers (school_id, attempt_id, question_id, option_index, is_correct, answered_at)
  VALUES (p_school_id, p_attempt_id, p_question_id, p_option_index, v_correct, p_now)
  ON CONFLICT (attempt_id, question_id) DO UPDATE SET option_index = EXCLUDED.option_index,
    is_correct = EXCLUDED.is_correct, answered_at = EXCLUDED.answered_at;
  UPDATE public.starting_check_attempts
  SET started_at = COALESCE(started_at, p_now), current_position = GREATEST(current_position, v_question.position),
      updated_at = p_now
  WHERE id = p_attempt_id AND school_id = p_school_id;
  RETURN pg_catalog.jsonb_build_object('saved', true, 'is_correct', v_correct, 'position', v_question.position);
END;
$$;

REVOKE ALL ON FUNCTION public.save_starting_check_answer(uuid, uuid, uuid, smallint, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_starting_check_answer(uuid, uuid, uuid, smallint, timestamptz) TO service_role;

-- Finish once, derive topic results, and create pending status proposals. The
-- existing course-plan review sheet remains the only path that changes status.
CREATE OR REPLACE FUNCTION public.finish_starting_check(
  p_school_id uuid,
  p_attempt_id uuid,
  p_now timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.starting_check_attempts%ROWTYPE;
  v_check public.starting_checks%ROWTYPE;
  v_question record;
  v_correct integer;
  v_total integer;
  v_result text;
  v_results jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_attempt FROM public.starting_check_attempts
  WHERE id = p_attempt_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND OR v_attempt.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'ATTEMPT_UNAVAILABLE'; END IF;
  SELECT * INTO v_check FROM public.starting_checks
  WHERE id = v_attempt.check_id AND school_id = p_school_id;
  IF NOT FOUND OR v_check.status = 'cancelled' THEN RAISE EXCEPTION 'CHECK_NOT_FOUND'; END IF;
  IF v_attempt.finished_at IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('finished', true);
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.starting_check_questions question
    WHERE question.school_id = p_school_id AND question.check_id = v_attempt.check_id
      AND NOT EXISTS (SELECT 1 FROM public.starting_check_answers answer WHERE answer.school_id = p_school_id AND answer.attempt_id = v_attempt.id AND answer.question_id = question.id)
  ) THEN RAISE EXCEPTION 'QUESTIONS_REMAINING'; END IF;
  FOR v_question IN
    SELECT topic_id, count(*)::integer AS question_count,
      count(*) FILTER (WHERE answer.is_correct)::integer AS correct_count
    FROM public.starting_check_questions question
    LEFT JOIN public.starting_check_answers answer
      ON answer.school_id = question.school_id AND answer.attempt_id = v_attempt.id AND answer.question_id = question.id
    WHERE question.school_id = p_school_id AND question.check_id = v_attempt.check_id
    GROUP BY topic_id
    ORDER BY min(position)
  LOOP
    v_correct := COALESCE(v_question.correct_count, 0);
    v_total := v_question.question_count;
    v_result := CASE WHEN v_correct = v_total THEN 'knows_it' WHEN v_correct = 0 THEN 'needs_work' ELSE 'not_sure' END;
    INSERT INTO public.starting_check_results (school_id, attempt_id, topic_id, correct_count, question_count, result)
    VALUES (p_school_id, v_attempt.id, v_question.topic_id, v_correct, v_total, v_result)
    ON CONFLICT (attempt_id, topic_id) DO NOTHING;
    IF v_result IN ('knows_it', 'needs_work') THEN
      PERFORM public.create_topic_status_proposals(p_school_id, v_check.course_id, pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'topic_id', v_question.topic_id, 'student_id', v_attempt.student_id,
        'status', v_result, 'source', 'starting_check', 'source_id', v_attempt.id
      )));
    END IF;
    v_results := v_results || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'topic_id', v_question.topic_id, 'correct_count', v_correct, 'question_count', v_total, 'result', v_result
    ));
  END LOOP;
  UPDATE public.starting_check_attempts SET finished_at = p_now, updated_at = p_now WHERE id = v_attempt.id AND school_id = p_school_id;
  RETURN pg_catalog.jsonb_build_object('finished', true, 'results', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public.finish_starting_check(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_starting_check(uuid, uuid, timestamptz) TO service_role;

-- Replace a draft in one transaction. The API validates the shape for a useful
-- response, but this function is the write boundary: a child failure rolls back
-- every delete/insert instead of leaving a partially rebuilt draft.
CREATE OR REPLACE FUNCTION public.replace_starting_check_draft(
  p_school_id uuid,
  p_check_id uuid,
  p_length text,
  p_topic_ids jsonb,
  p_questions jsonb,
  p_student_ids jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_check public.starting_checks%ROWTYPE;
  v_topic_count integer;
BEGIN
  IF p_length NOT IN ('quick', 'standard', 'full')
     OR pg_catalog.jsonb_typeof(p_topic_ids) <> 'array'
     OR pg_catalog.jsonb_typeof(p_questions) <> 'array'
     OR pg_catalog.jsonb_typeof(p_student_ids) <> 'array' THEN
    RAISE EXCEPTION 'VALIDATION_ERROR';
  END IF;

  SELECT * INTO v_check FROM public.starting_checks
  WHERE school_id = p_school_id AND id = p_check_id FOR UPDATE;
  IF NOT FOUND OR v_check.status = 'cancelled' THEN RAISE EXCEPTION 'CHECK_NOT_FOUND'; END IF;
  IF v_check.status <> 'draft' THEN RAISE EXCEPTION 'CHECK_LOCKED'; END IF;

  SELECT count(DISTINCT topic.value::uuid)::integer INTO v_topic_count
  FROM pg_catalog.jsonb_array_elements_text(p_topic_ids) AS topic(value)
  JOIN public.plan_topics plan_topic
    ON plan_topic.school_id = p_school_id
   AND plan_topic.id = topic.value::uuid
   AND plan_topic.course_id = v_check.course_id;
  IF v_topic_count <> pg_catalog.jsonb_array_length(p_topic_ids) THEN
    RAISE EXCEPTION 'TOPICS_NOT_ON_COURSE';
  END IF;
  IF pg_catalog.jsonb_array_length(p_questions) <> v_topic_count * 2 THEN
    RAISE EXCEPTION 'QUESTIONS_INCOMPLETE';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_questions) AS question(value)
    WHERE NOT EXISTS (
      SELECT 1 FROM pg_catalog.jsonb_array_elements_text(p_topic_ids) AS topic(value)
      WHERE topic.value::uuid = (question.value ->> 'topic_id')::uuid
    )
  ) OR EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_questions) AS question(value)
    GROUP BY (question.value ->> 'topic_id')::uuid
    HAVING count(*) <> 2
  ) THEN
    RAISE EXCEPTION 'QUESTIONS_INCOMPLETE';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements_text(p_student_ids) AS student(value)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.account_memberships membership
      WHERE membership.school_id = p_school_id
        AND membership.person_id = student.value::uuid
        AND membership.role = 'learner'
        AND membership.status = 'active'
    )
  ) THEN
    RAISE EXCEPTION 'STUDENTS_NOT_ACTIVE';
  END IF;

  DELETE FROM public.starting_check_topics
  WHERE school_id = p_school_id AND check_id = p_check_id;
  DELETE FROM public.starting_check_questions
  WHERE school_id = p_school_id AND check_id = p_check_id;
  DELETE FROM public.starting_check_recipients
  WHERE school_id = p_school_id AND check_id = p_check_id;

  INSERT INTO public.starting_check_topics (school_id, check_id, topic_id, position)
  SELECT p_school_id, p_check_id, topic.value::uuid, topic.ordinality::integer
  FROM pg_catalog.jsonb_array_elements_text(p_topic_ids)
    WITH ORDINALITY AS topic(value, ordinality);

  INSERT INTO public.starting_check_questions
    (school_id, check_id, topic_id, position, body, options, correct_option)
  SELECT p_school_id, p_check_id,
    (question.value ->> 'topic_id')::uuid,
    (question.value ->> 'position')::integer,
    question.value ->> 'body',
    question.value -> 'options',
    (question.value ->> 'correct_option')::smallint
  FROM pg_catalog.jsonb_array_elements(p_questions) AS question(value);

  INSERT INTO public.starting_check_recipients (school_id, check_id, student_id)
  SELECT p_school_id, p_check_id, student.value::uuid
  FROM pg_catalog.jsonb_array_elements_text(p_student_ids) AS student(value);

  UPDATE public.starting_checks
  SET length = p_length, updated_at = pg_catalog.now()
  WHERE school_id = p_school_id AND id = p_check_id;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_check.id,
    'course_id', v_check.course_id,
    'status', v_check.status,
    'length', p_length
  );
END;
$$;

REVOKE ALL ON FUNCTION public.replace_starting_check_draft(uuid, uuid, text, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_starting_check_draft(uuid, uuid, text, jsonb, jsonb, jsonb) TO service_role;
