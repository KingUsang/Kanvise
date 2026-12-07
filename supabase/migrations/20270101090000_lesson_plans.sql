-- Lesson plans (05 LP-01): one plan per lesson, kept on the server.
--
-- Before this, the web app kept a kept or hand-written lesson plan only in the tutor's browser
-- (localStorage), so it was lost on another device and hidden from the course's admins. This
-- moves it next to lesson_notes with the same access rule: the account's admins and the
-- lesson's tutor read and write it through the API (service_role); students never read it.
--
-- New table: lesson_plans
-- New functions (SECURITY DEFINER, search_path empty, service_role only):
--   save_lesson_plan, clear_lesson_plan
-- Errors are plain codes in the message (the API maps them): NOT_ALLOWED, LESSON_NOT_FOUND,
-- PLAN_TOO_LONG, INVALID_PLAN_SOURCE.
--
-- Rollback (deploy the previous API and web first; plans then live in browsers again, so export
-- lesson_plans first if tutors have used it):
--   DROP FUNCTION IF EXISTS public.clear_lesson_plan(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.save_lesson_plan(uuid, uuid, uuid, jsonb, text, uuid, boolean);
--   DROP TABLE IF EXISTS public.lesson_plans;

CREATE TABLE public.lesson_plans (
  school_id uuid NOT NULL,
  lesson_id uuid PRIMARY KEY,
  -- { objectives: text[], timed_structure: [{ title, minutes, details }], activities: text[], check_for_understanding: text[] }
  plan jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(plan) = 'object' AND pg_catalog.pg_column_size(plan) <= 60000),
  -- 'kavi': a Kavi draft the tutor kept (it may have been edited since); 'manual': written by the tutor.
  source text NOT NULL CHECK (source IN ('kavi', 'manual')),
  kavi_draft_id uuid,
  edited boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lesson_plans_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE
);

ALTER TABLE public.lesson_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_plans FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lesson_plans TO service_role;

CREATE OR REPLACE FUNCTION public.save_lesson_plan(
  p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_plan jsonb, p_source text, p_kavi_draft_id uuid, p_edited boolean
)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_at timestamptz := pg_catalog.now();
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_source IS NULL OR p_source NOT IN ('kavi', 'manual') THEN RAISE EXCEPTION 'INVALID_PLAN_SOURCE'; END IF;
  IF p_plan IS NULL OR pg_catalog.jsonb_typeof(p_plan) <> 'object' OR pg_catalog.pg_column_size(p_plan) > 60000 THEN
    RAISE EXCEPTION 'PLAN_TOO_LONG';
  END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  INSERT INTO public.lesson_plans (school_id, lesson_id, plan, source, kavi_draft_id, edited, updated_by, updated_at)
  VALUES (p_school_id, p_lesson_id, p_plan, p_source, p_kavi_draft_id, COALESCE(p_edited, false), p_actor_id, v_at)
  ON CONFLICT (lesson_id) DO UPDATE SET
    plan = EXCLUDED.plan, source = EXCLUDED.source, kavi_draft_id = EXCLUDED.kavi_draft_id,
    edited = EXCLUDED.edited, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at;
  RETURN v_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_lesson_plan(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  DELETE FROM public.lesson_plans WHERE school_id = p_school_id AND lesson_id = p_lesson_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_lesson_plan(uuid, uuid, uuid, jsonb, text, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clear_lesson_plan(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_lesson_plan(uuid, uuid, uuid, jsonb, text, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.clear_lesson_plan(uuid, uuid, uuid) TO service_role;
