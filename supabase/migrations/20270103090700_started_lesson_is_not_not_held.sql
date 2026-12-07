-- ---------------------------------------------------------------------------
-- Lessons list: a lesson the tutor started is never "Not held" (05 "Lesson statuses").
--
-- When a classroom closes mid-lesson the row goes back to `scheduled` so the room can be
-- opened again, but `lesson_started_at` stays set. Only that one CASE arm is new.
--
-- Rollback: recreate lesson_hub_list from 20261216090000_lesson_summaries.sql.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.lesson_hub_list(
  p_school_id uuid,
  p_tutor_id uuid,
  p_course_id uuid,
  p_student_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_tab text,
  p_q text,
  p_sort text,
  p_page integer,
  p_page_size integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := pg_catalog.now();
  v_term text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_q, '')));
  v_key text := pg_catalog.regexp_replace(COALESCE(p_sort, '-date'), '^-', '');
  v_dir integer := CASE WHEN COALESCE(p_sort, '-date') LIKE '-%' THEN -1 ELSE 1 END;
  v_size integer := GREATEST(1, LEAST(COALESCE(p_page_size, 50), 200));
  v_want integer := GREATEST(1, COALESCE(p_page, 1));
  v_result jsonb;
BEGIN
  IF p_tab IS NULL OR p_tab NOT IN ('all', 'upcoming', 'awaiting_summary', 'not_held', 'missed', 'complete', 'cancelled') THEN RAISE EXCEPTION 'INVALID_FILTER'; END IF;
  IF v_key NOT IN ('date', 'lesson', 'students', 'status') THEN RAISE EXCEPTION 'INVALID_FILTER'; END IF;

  WITH scoped AS (
    SELECT lesson.id, lesson.title, lesson.scheduled_at, lesson.course_id, lesson.tutor_id, lesson.students_managed,
           CASE
             WHEN lesson.status = 'cancelled' THEN 'cancelled'
             WHEN lesson.status IN ('starting', 'ready', 'live', 'ending') THEN 'live'
             WHEN lesson.status IN ('completed', 'interrupted') THEN
               CASE WHEN EXISTS (SELECT 1 FROM public.live_class_recaps recap
                                 WHERE recap.live_class_id = lesson.id AND recap.school_id = p_school_id AND recap.missed_at IS NOT NULL)
                    THEN 'missed'
                    WHEN EXISTS (SELECT 1 FROM public.live_class_recaps recap
                                 WHERE recap.live_class_id = lesson.id AND recap.school_id = p_school_id AND recap.published_at IS NOT NULL)
                    THEN 'complete' ELSE 'awaiting_summary' END
             -- Started, then the room closed and was reset for re-entry: still running, never Not held.
             WHEN lesson.lesson_started_at IS NOT NULL THEN 'live'
             WHEN lesson.scheduled_at + lesson.duration_minutes * interval '1 minute' <= v_now THEN 'not_held'
             ELSE 'planned'
           END AS shown
    FROM public.live_classes lesson
    WHERE lesson.school_id = p_school_id
      AND (p_tutor_id IS NULL OR lesson.tutor_id = p_tutor_id)
      AND (p_course_id IS NULL OR lesson.course_id = p_course_id)
      AND (p_from IS NULL OR lesson.scheduled_at >= p_from)
      AND (p_to IS NULL OR lesson.scheduled_at <= p_to)
      AND (p_student_id IS NULL OR EXISTS (
        SELECT 1 FROM public.lesson_students member
        WHERE member.lesson_id = lesson.id AND member.school_id = p_school_id AND member.student_id = p_student_id AND member.removed_at IS NULL)
        -- An older lesson that was never given a student list (past ones are not backfilled) counts the course's enrolled students, as the search does.
        OR (NOT lesson.students_managed
            AND NOT EXISTS (SELECT 1 FROM public.lesson_students own
                            WHERE own.lesson_id = lesson.id AND own.school_id = p_school_id AND own.removed_at IS NULL)
            AND EXISTS (SELECT 1 FROM public.enrolments enrolment
                        WHERE enrolment.school_id = p_school_id AND enrolment.course_id = lesson.course_id AND enrolment.student_id = p_student_id)))
  ), roster AS (
    -- Only worked out when the search or the sort needs it.
    SELECT member.lesson_id, member.student_id
    FROM public.lesson_students member
    WHERE (v_term <> '' OR v_key = 'students') AND member.school_id = p_school_id AND member.removed_at IS NULL
      AND member.lesson_id IN (SELECT id FROM scoped)
    UNION
    SELECT scoped.id, enrolment.student_id
    FROM scoped
    JOIN public.enrolments enrolment ON enrolment.school_id = p_school_id AND enrolment.course_id = scoped.course_id
    WHERE (v_term <> '' OR v_key = 'students') AND NOT scoped.students_managed
      AND NOT EXISTS (SELECT 1 FROM public.lesson_students own
                      WHERE own.lesson_id = scoped.id AND own.school_id = p_school_id AND own.removed_at IS NULL)
  ), matched AS (
    SELECT scoped.*, (SELECT pg_catalog.count(*) FROM roster WHERE roster.lesson_id = scoped.id) AS students
    FROM scoped
    WHERE v_term = ''
       OR pg_catalog.strpos(pg_catalog.lower(scoped.title), v_term) > 0
       OR EXISTS (SELECT 1 FROM public.courses course WHERE course.id = scoped.course_id AND course.school_id = p_school_id
                  AND pg_catalog.strpos(pg_catalog.lower(course.name), v_term) > 0)
       OR EXISTS (SELECT 1 FROM public.user_profiles tutor WHERE tutor.id = scoped.tutor_id
                  AND pg_catalog.strpos(pg_catalog.lower(COALESCE(tutor.first_name, '') || ' ' || COALESCE(tutor.last_name, '')), v_term) > 0)
       OR EXISTS (SELECT 1 FROM roster JOIN public.user_profiles student ON student.id = roster.student_id
                  WHERE roster.lesson_id = scoped.id
                  AND pg_catalog.strpos(pg_catalog.lower(COALESCE(student.first_name, '') || ' ' || COALESCE(student.last_name, '')), v_term) > 0)
  ), counted AS (
    SELECT pg_catalog.jsonb_build_object(
      'all', pg_catalog.count(*),
      'upcoming', pg_catalog.count(*) FILTER (WHERE shown IN ('planned', 'live')),
      'awaiting_summary', pg_catalog.count(*) FILTER (WHERE shown = 'awaiting_summary'),
      'not_held', pg_catalog.count(*) FILTER (WHERE shown = 'not_held'),
      'missed', pg_catalog.count(*) FILTER (WHERE shown = 'missed'),
      'complete', pg_catalog.count(*) FILTER (WHERE shown = 'complete'),
      'cancelled', pg_catalog.count(*) FILTER (WHERE shown = 'cancelled')
    ) AS counts
    FROM matched
  ), in_tab AS (
    SELECT matched.* FROM matched
    WHERE p_tab = 'all' OR (p_tab = 'upcoming' AND shown IN ('planned', 'live')) OR shown = p_tab
  ), paged AS (
    SELECT pg_catalog.count(*)::integer AS total,
           LEAST(v_want, GREATEST(1, pg_catalog.ceil(pg_catalog.count(*)::numeric / v_size)::integer)) AS page,
           GREATEST(1, pg_catalog.ceil(pg_catalog.count(*)::numeric / v_size)::integer) AS page_count
    FROM in_tab
  ), ranked AS (
    SELECT in_tab.id,
           pg_catalog.row_number() OVER (
             ORDER BY
               CASE WHEN v_key = 'lesson' AND v_dir = 1 THEN in_tab.title END ASC,
               CASE WHEN v_key = 'lesson' AND v_dir = -1 THEN in_tab.title END DESC,
               v_dir * (CASE v_key
                          WHEN 'students' THEN in_tab.students
                          WHEN 'status' THEN (CASE in_tab.shown WHEN 'live' THEN 0 WHEN 'planned' THEN 1 WHEN 'awaiting_summary' THEN 2
                                                WHEN 'not_held' THEN 3 WHEN 'missed' THEN 4 WHEN 'complete' THEN 5 ELSE 6 END)::bigint
                          ELSE 0::bigint END) ASC,
               v_dir * (pg_catalog.date_part('epoch', in_tab.scheduled_at) * 1000000)::bigint ASC,
               in_tab.id ASC
           ) AS rank_at
    FROM in_tab
  )
  SELECT pg_catalog.jsonb_build_object(
    'ids', COALESCE((SELECT pg_catalog.jsonb_agg(ranked.id ORDER BY ranked.rank_at) FROM ranked, paged
                     WHERE ranked.rank_at > (paged.page - 1) * v_size AND ranked.rank_at <= paged.page * v_size), '[]'::jsonb),
    'total', paged.total,
    'page', paged.page,
    'page_count', paged.page_count,
    'counts', counted.counts
  )
  INTO v_result
  FROM paged, counted;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.lesson_hub_list(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_hub_list(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text, text, integer, integer) TO service_role;
