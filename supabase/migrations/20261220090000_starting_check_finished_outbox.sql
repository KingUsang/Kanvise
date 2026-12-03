-- Queue NTF-411 in the same transaction that irreversibly finishes an attempt.
-- The existing durable_jobs worker retries provider/channel failures without
-- asking the Student to finish the Starting Check a second time.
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
  INSERT INTO public.durable_jobs (job_type, dedupe_key, payload)
  VALUES (
    'notify_starting_check_finished',
    'notify_starting_check_finished:' || v_attempt.id::text,
    pg_catalog.jsonb_build_object('schoolId', p_school_id, 'checkId', v_check.id, 'studentId', v_attempt.student_id)
  )
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN pg_catalog.jsonb_build_object('finished', true, 'results', v_results);
END;
$$;

REVOKE ALL ON FUNCTION public.finish_starting_check(uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finish_starting_check(uuid, uuid, timestamptz) TO service_role;
