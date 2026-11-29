-- Course plans and topic statuses (04 CRS-04, CRS-06, CRS-08, 20 DM-04, DM-05).
--
-- A course has one plan (modules, topics, objectives). Each student has one
-- status per topic (Next, Taught, Needs work, Knows it) with a history, and
-- automated sources can propose a change that a tutor accepts in the Review
-- changes sheet. Nothing here is student-facing (FEAT-007 decides that).
--
-- Tables (all service_role only, no policies, like every table since the
-- tenancy work; the API is the only door and always filters by school_id):
--   course_plans, plan_modules, plan_topics, plan_objectives
--   topic_statuses, topic_status_events, topic_status_proposals
-- Every child carries school_id and points at its parent with a composite
-- foreign key (school_id, parent_id), so a row can never sit under another
-- account's parent. Deleting a course deletes its plan, statuses, history and
-- proposals. Every student foreign key cascades from user_profiles (through
-- account_memberships and directly), so a profile row that is deleted cannot
-- leave progress rows behind.
--
-- Functions (SECURITY DEFINER, search_path empty, service_role only):
--   create_course_plan, plan_insert_nodes, plan_move_item, plan_remove_item
--   apply_topic_status_changes, set_next_order
--   create_topic_status_proposals, expire_topic_status_proposals
--   course_plan_stats, count_courses_with_active_plan
--   erase_student_course_data (SECURITY INVOKER; the student erase calls it)
--
-- Positions are 1-based and dense per parent. Three deferrable unique
-- constraints keep two items from sharing a place; a move or insert shifts
-- its neighbours inside one transaction, so the check runs at commit.
--
-- Rollback (deploy the previous API and web first; this deletes plans,
-- statuses, history and proposals that were created after this migration):
--   DROP FUNCTION IF EXISTS public.erase_student_course_data(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.count_courses_with_active_plan(uuid);
--   DROP FUNCTION IF EXISTS public.course_plan_stats(uuid, uuid[]);
--   DROP FUNCTION IF EXISTS public.expire_topic_status_proposals(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.create_topic_status_proposals(uuid, uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.set_next_order(uuid, uuid, uuid[], uuid[]);
--   DROP FUNCTION IF EXISTS public.apply_topic_status_changes(uuid, uuid, uuid, jsonb);
--   DROP FUNCTION IF EXISTS public.plan_remove_item(uuid, text, uuid, boolean);
--   DROP FUNCTION IF EXISTS public.plan_move_item(uuid, text, uuid, integer);
--   DROP FUNCTION IF EXISTS public.plan_insert_nodes(uuid, text, uuid, integer, jsonb);
--   DROP FUNCTION IF EXISTS public.create_course_plan(uuid, uuid, uuid, text, jsonb, uuid);
--   DROP TABLE IF EXISTS public.topic_status_proposals;
--   DROP TABLE IF EXISTS public.topic_status_events;
--   DROP TABLE IF EXISTS public.topic_statuses;
--   DROP TABLE IF EXISTS public.plan_objectives;
--   DROP TABLE IF EXISTS public.plan_topics;
--   DROP TABLE IF EXISTS public.plan_modules;
--   DROP TABLE IF EXISTS public.course_plans;

-- ---------------------------------------------------------------------------
-- Plan tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.course_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  -- 'archived' is reserved: the API reports a plan as archived while its course is.
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  copied_from_plan_id uuid REFERENCES public.course_plans(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT course_plans_one_per_course UNIQUE (course_id),
  CONSTRAINT course_plans_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT course_plans_school_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses (school_id, id) ON DELETE CASCADE,
  CONSTRAINT course_plans_activated_when_not_draft CHECK ((status = 'draft') = (activated_at IS NULL))
);

CREATE TABLE public.plan_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  description text CHECK (description IS NULL OR char_length(description) <= 300),
  position integer NOT NULL CHECK (position >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_modules_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT plan_modules_school_plan_fkey FOREIGN KEY (school_id, plan_id)
    REFERENCES public.course_plans (school_id, id) ON DELETE CASCADE,
  CONSTRAINT plan_modules_position_key UNIQUE (plan_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE public.plan_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  module_id uuid NOT NULL,
  -- The course this topic belongs to, so a status can prove it points at a topic of its own course.
  course_id uuid NOT NULL REFERENCES public.course_plans (course_id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  position integer NOT NULL CHECK (position >= 1),
  -- Only the sample course's topics carry a key; it ties them to the fixed sample progress.
  seed_key text CHECK (seed_key IS NULL OR char_length(seed_key) BETWEEN 1 AND 40),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_topics_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT plan_topics_course_id_id_key UNIQUE (course_id, id),
  CONSTRAINT plan_topics_school_module_fkey FOREIGN KEY (school_id, module_id)
    REFERENCES public.plan_modules (school_id, id) ON DELETE CASCADE,
  CONSTRAINT plan_topics_position_key UNIQUE (module_id, position) DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX plan_topics_seed_key_idx ON public.plan_topics (course_id, seed_key) WHERE seed_key IS NOT NULL;
CREATE INDEX plan_topics_course_idx ON public.plan_topics (course_id);

CREATE TABLE public.plan_objectives (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  topic_id uuid NOT NULL,
  text text NOT NULL CHECK (char_length(btrim(text)) BETWEEN 1 AND 300),
  position integer NOT NULL CHECK (position >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_objectives_school_topic_fkey FOREIGN KEY (school_id, topic_id)
    REFERENCES public.plan_topics (school_id, id) ON DELETE CASCADE,
  CONSTRAINT plan_objectives_position_key UNIQUE (topic_id, position) DEFERRABLE INITIALLY DEFERRED
);

-- ---------------------------------------------------------------------------
-- Status tables
-- ---------------------------------------------------------------------------

-- One row per student and topic. A row with status 'none' exists only when a
-- tutor cleared a status by hand (so the choice stays protected); no row also means none.
CREATE TABLE public.topic_statuses (
  topic_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('none', 'next', 'taught', 'needs_work', 'knows_it')),
  -- 'by_hand' marks a status the tutor set; it is never replaced without the tutor seeing it (04 Topic status model).
  source text NOT NULL CHECK (source IN ('by_hand', 'lesson_summary', 'starting_check', 'homework', 'quiz')),
  source_id uuid,
  next_position integer CHECK (next_position IS NULL OR next_position >= 1),
  why text CHECK (why IS NULL OR char_length(why) <= 200),
  changed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (topic_id, student_id),
  CONSTRAINT topic_statuses_next_has_position CHECK ((status = 'next') = (next_position IS NOT NULL)),
  CONSTRAINT topic_statuses_none_is_by_hand CHECK (status <> 'none' OR source = 'by_hand'),
  CONSTRAINT topic_statuses_school_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses (school_id, id) ON DELETE CASCADE,
  CONSTRAINT topic_statuses_course_topic_fkey FOREIGN KEY (course_id, topic_id)
    REFERENCES public.plan_topics (course_id, id) ON DELETE CASCADE,
  CONSTRAINT topic_statuses_student_membership_fkey FOREIGN KEY (student_id, school_id)
    REFERENCES public.account_memberships (person_id, school_id) ON DELETE CASCADE,
  CONSTRAINT topic_statuses_next_position_key UNIQUE (course_id, student_id, next_position) DEFERRABLE INITIALLY DEFERRED
);
CREATE INDEX topic_statuses_course_student_idx ON public.topic_statuses (course_id, student_id);
CREATE INDEX topic_statuses_student_idx ON public.topic_statuses (student_id, school_id);

-- One row per change, kept after a topic is removed (topic_title is a copy).
-- 'not_reviewed' notes a proposal that was dropped after 30 days.
CREATE TABLE public.topic_status_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  topic_id uuid REFERENCES public.plan_topics(id) ON DELETE SET NULL,
  topic_title text NOT NULL,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  event_type text NOT NULL DEFAULT 'changed' CHECK (event_type IN ('changed', 'not_reviewed')),
  old_status text NOT NULL CHECK (old_status IN ('none', 'next', 'taught', 'needs_work', 'knows_it')),
  new_status text NOT NULL CHECK (new_status IN ('none', 'next', 'taught', 'needs_work', 'knows_it')),
  source text NOT NULL CHECK (source IN ('by_hand', 'lesson_summary', 'starting_check', 'homework', 'quiz')),
  source_id uuid,
  changed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  why text CHECK (why IS NULL OR char_length(why) <= 200),
  CONSTRAINT topic_status_events_school_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses (school_id, id) ON DELETE CASCADE,
  CONSTRAINT topic_status_events_student_membership_fkey FOREIGN KEY (student_id, school_id)
    REFERENCES public.account_memberships (person_id, school_id) ON DELETE CASCADE
);
CREATE INDEX topic_status_events_topic_idx ON public.topic_status_events (topic_id, student_id, changed_at DESC);
CREATE INDEX topic_status_events_course_idx ON public.topic_status_events (course_id, changed_at DESC);
CREATE INDEX topic_status_events_student_idx ON public.topic_status_events (student_id, school_id);

CREATE TABLE public.topic_status_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  course_id uuid NOT NULL,
  topic_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  proposed_status text NOT NULL CHECK (proposed_status IN ('taught', 'needs_work', 'knows_it')),
  source text NOT NULL CHECK (source IN ('lesson_summary', 'starting_check', 'homework', 'quiz')),
  source_id uuid,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'accepted', 'dismissed', 'withdrawn', 'expired')),
  decided_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT topic_status_proposals_decided_when_closed CHECK ((state = 'pending') = (decided_at IS NULL)),
  CONSTRAINT topic_status_proposals_school_course_fkey FOREIGN KEY (school_id, course_id)
    REFERENCES public.courses (school_id, id) ON DELETE CASCADE,
  CONSTRAINT topic_status_proposals_course_topic_fkey FOREIGN KEY (course_id, topic_id)
    REFERENCES public.plan_topics (course_id, id) ON DELETE CASCADE,
  CONSTRAINT topic_status_proposals_student_membership_fkey FOREIGN KEY (student_id, school_id)
    REFERENCES public.account_memberships (person_id, school_id) ON DELETE CASCADE
);
CREATE INDEX topic_status_proposals_pending_idx ON public.topic_status_proposals (course_id, created_at DESC) WHERE state = 'pending';
CREATE INDEX topic_status_proposals_student_idx ON public.topic_status_proposals (student_id, school_id);
-- A retry of the same summary, check, homework or quiz cannot propose the same row twice.
CREATE UNIQUE INDEX topic_status_proposals_once_idx
  ON public.topic_status_proposals (source, source_id, topic_id, student_id)
  WHERE source_id IS NOT NULL AND state = 'pending';

-- Lockdown, as for every table: the API is the only door.
ALTER TABLE public.course_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.topic_status_proposals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.course_plans, public.plan_modules, public.plan_topics, public.plan_objectives,
  public.topic_statuses, public.topic_status_events, public.topic_status_proposals
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.course_plans, public.plan_modules, public.plan_topics, public.plan_objectives,
  public.topic_statuses, public.topic_status_events, public.topic_status_proposals
  TO service_role;

-- ---------------------------------------------------------------------------
-- Plan commands
-- ---------------------------------------------------------------------------

-- Adds nodes under a parent in one transaction and keeps positions dense.
--   p_kind 'module'    parent = plan id,   nodes = [{title, description, topics: [...]}]
--   p_kind 'topic'     parent = module id, nodes = [{title, seed_key, objectives: ["text", ...]}]
--   p_kind 'objective' parent = topic id,  nodes = ["text", ...]
-- p_position null appends; otherwise the nodes go in at that place and the
-- rest move down. Limits: 50 modules per plan, 100 topics per module, 30
-- objectives per topic (LIMIT_REACHED). Returns the new top-level ids in order.
CREATE OR REPLACE FUNCTION public.plan_insert_nodes(
  p_school_id uuid,
  p_kind text,
  p_parent_id uuid,
  p_position integer,
  p_nodes jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_count integer;
  v_existing integer;
  v_at integer;
  v_course uuid;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_node jsonb;
  v_topic jsonb;
  v_id uuid;
  v_module_id uuid;
  v_topic_id uuid;
  v_i integer;
  v_j integer;
  v_k integer;
BEGIN
  IF p_nodes IS NULL OR pg_catalog.jsonb_typeof(p_nodes) <> 'array' OR pg_catalog.jsonb_array_length(p_nodes) = 0 THEN
    RAISE EXCEPTION 'NOTHING_TO_INSERT';
  END IF;
  v_count := pg_catalog.jsonb_array_length(p_nodes);

  IF p_kind = 'module' THEN
    SELECT plan.course_id INTO v_course FROM public.course_plans plan
    WHERE plan.id = p_parent_id AND plan.school_id = p_school_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'PARENT_NOT_FOUND'; END IF;
    SELECT pg_catalog.count(*) INTO v_existing FROM public.plan_modules WHERE plan_id = p_parent_id;
    IF v_existing + v_count > 50 THEN RAISE EXCEPTION 'LIMIT_REACHED'; END IF;
    v_at := LEAST(GREATEST(COALESCE(p_position, v_existing + 1), 1), v_existing + 1);
    UPDATE public.plan_modules SET position = position + v_count, updated_at = pg_catalog.now()
    WHERE plan_id = p_parent_id AND position >= v_at;
    FOR v_i IN 0 .. v_count - 1 LOOP
      v_node := p_nodes -> v_i;
      INSERT INTO public.plan_modules (school_id, plan_id, title, description, position)
      VALUES (p_school_id, p_parent_id, pg_catalog.btrim(v_node ->> 'title'),
              NULLIF(pg_catalog.btrim(COALESCE(v_node ->> 'description', '')), ''), v_at + v_i)
      RETURNING id INTO v_module_id;
      v_ids := v_ids || v_module_id;
      IF pg_catalog.jsonb_typeof(v_node -> 'topics') = 'array' THEN
        IF pg_catalog.jsonb_array_length(v_node -> 'topics') > 100 THEN RAISE EXCEPTION 'LIMIT_REACHED'; END IF;
        FOR v_j IN 0 .. pg_catalog.jsonb_array_length(v_node -> 'topics') - 1 LOOP
          v_topic := (v_node -> 'topics') -> v_j;
          INSERT INTO public.plan_topics (school_id, module_id, course_id, title, position, seed_key)
          VALUES (p_school_id, v_module_id, v_course, pg_catalog.btrim(v_topic ->> 'title'), v_j + 1, NULLIF(v_topic ->> 'seed_key', ''))
          RETURNING id INTO v_topic_id;
          IF pg_catalog.jsonb_typeof(v_topic -> 'objectives') = 'array' THEN
            IF pg_catalog.jsonb_array_length(v_topic -> 'objectives') > 30 THEN RAISE EXCEPTION 'LIMIT_REACHED'; END IF;
            FOR v_k IN 0 .. pg_catalog.jsonb_array_length(v_topic -> 'objectives') - 1 LOOP
              INSERT INTO public.plan_objectives (school_id, topic_id, text, position)
              VALUES (p_school_id, v_topic_id, pg_catalog.btrim((v_topic -> 'objectives') ->> v_k), v_k + 1);
            END LOOP;
          END IF;
        END LOOP;
      END IF;
    END LOOP;

  ELSIF p_kind = 'topic' THEN
    SELECT plan.course_id INTO v_course
    FROM public.plan_modules module
    JOIN public.course_plans plan ON plan.id = module.plan_id AND plan.school_id = module.school_id
    WHERE module.id = p_parent_id AND module.school_id = p_school_id
    FOR UPDATE OF module;
    IF NOT FOUND THEN RAISE EXCEPTION 'PARENT_NOT_FOUND'; END IF;
    SELECT pg_catalog.count(*) INTO v_existing FROM public.plan_topics WHERE module_id = p_parent_id;
    IF v_existing + v_count > 100 THEN RAISE EXCEPTION 'LIMIT_REACHED'; END IF;
    v_at := LEAST(GREATEST(COALESCE(p_position, v_existing + 1), 1), v_existing + 1);
    UPDATE public.plan_topics SET position = position + v_count, updated_at = pg_catalog.now()
    WHERE module_id = p_parent_id AND position >= v_at;
    FOR v_i IN 0 .. v_count - 1 LOOP
      v_topic := p_nodes -> v_i;
      INSERT INTO public.plan_topics (school_id, module_id, course_id, title, position, seed_key)
      VALUES (p_school_id, p_parent_id, v_course, pg_catalog.btrim(v_topic ->> 'title'), v_at + v_i, NULLIF(v_topic ->> 'seed_key', ''))
      RETURNING id INTO v_topic_id;
      v_ids := v_ids || v_topic_id;
      IF pg_catalog.jsonb_typeof(v_topic -> 'objectives') = 'array' THEN
        IF pg_catalog.jsonb_array_length(v_topic -> 'objectives') > 30 THEN RAISE EXCEPTION 'LIMIT_REACHED'; END IF;
        FOR v_k IN 0 .. pg_catalog.jsonb_array_length(v_topic -> 'objectives') - 1 LOOP
          INSERT INTO public.plan_objectives (school_id, topic_id, text, position)
          VALUES (p_school_id, v_topic_id, pg_catalog.btrim((v_topic -> 'objectives') ->> v_k), v_k + 1);
        END LOOP;
      END IF;
    END LOOP;

  ELSIF p_kind = 'objective' THEN
    PERFORM 1 FROM public.plan_topics WHERE id = p_parent_id AND school_id = p_school_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'PARENT_NOT_FOUND'; END IF;
    SELECT pg_catalog.count(*) INTO v_existing FROM public.plan_objectives WHERE topic_id = p_parent_id;
    IF v_existing + v_count > 30 THEN RAISE EXCEPTION 'LIMIT_REACHED'; END IF;
    v_at := LEAST(GREATEST(COALESCE(p_position, v_existing + 1), 1), v_existing + 1);
    UPDATE public.plan_objectives SET position = position + v_count, updated_at = pg_catalog.now()
    WHERE topic_id = p_parent_id AND position >= v_at;
    FOR v_i IN 0 .. v_count - 1 LOOP
      INSERT INTO public.plan_objectives (school_id, topic_id, text, position)
      VALUES (p_school_id, p_parent_id, pg_catalog.btrim(p_nodes ->> v_i), v_at + v_i)
      RETURNING id INTO v_id;
      v_ids := v_ids || v_id;
    END LOOP;

  ELSE
    RAISE EXCEPTION 'INVALID_KIND';
  END IF;

  RETURN pg_catalog.to_jsonb(v_ids);
END;
$$;

REVOKE ALL ON FUNCTION public.plan_insert_nodes(uuid, text, uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_insert_nodes(uuid, text, uuid, integer, jsonb) TO service_role;

-- Creates the one plan of a course. p_status 'active' (Start blank, Copy plan,
-- the sample) or 'draft' (Kavi, step 10). p_modules may be empty. Raises
-- COURSE_NOT_FOUND, SOURCE_NOT_FOUND, PLAN_EXISTS or LIMIT_REACHED.
CREATE OR REPLACE FUNCTION public.create_course_plan(
  p_school_id uuid,
  p_course_id uuid,
  p_created_by uuid,
  p_status text,
  p_modules jsonb,
  p_copied_from uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_plan uuid;
BEGIN
  IF p_status NOT IN ('draft', 'active') THEN RAISE EXCEPTION 'INVALID_PLAN_STATUS'; END IF;
  PERFORM 1 FROM public.courses WHERE id = p_course_id AND school_id = p_school_id AND kind = 'course' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'COURSE_NOT_FOUND'; END IF;
  IF p_copied_from IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.course_plans WHERE id = p_copied_from AND school_id = p_school_id) THEN
    RAISE EXCEPTION 'SOURCE_NOT_FOUND';
  END IF;

  INSERT INTO public.course_plans (school_id, course_id, status, copied_from_plan_id, created_by, activated_at)
  VALUES (p_school_id, p_course_id, p_status, p_copied_from, p_created_by,
          CASE WHEN p_status = 'active' THEN pg_catalog.now() END)
  ON CONFLICT (course_id) DO NOTHING
  RETURNING id INTO v_plan;
  IF v_plan IS NULL THEN RAISE EXCEPTION 'PLAN_EXISTS'; END IF;

  IF p_modules IS NOT NULL AND pg_catalog.jsonb_typeof(p_modules) = 'array' AND pg_catalog.jsonb_array_length(p_modules) > 0 THEN
    PERFORM public.plan_insert_nodes(p_school_id, 'module', v_plan, NULL, p_modules);
  END IF;
  RETURN v_plan;
END;
$$;

REVOKE ALL ON FUNCTION public.create_course_plan(uuid, uuid, uuid, text, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_course_plan(uuid, uuid, uuid, text, jsonb, uuid) TO service_role;

-- Moves one module, topic or objective to p_position (clamped to the range)
-- and shifts the others, so positions stay 1..n. Returns the new position,
-- or null when the item is not in the account.
CREATE OR REPLACE FUNCTION public.plan_move_item(p_school_id uuid, p_kind text, p_item_id uuid, p_position integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_table text;
  v_parent_col text;
  v_parent_table text;
  v_parent uuid;
  v_old integer;
  v_count integer;
  v_new integer;
BEGIN
  v_table := CASE p_kind WHEN 'module' THEN 'plan_modules' WHEN 'topic' THEN 'plan_topics' WHEN 'objective' THEN 'plan_objectives' END;
  IF v_table IS NULL THEN RAISE EXCEPTION 'INVALID_KIND'; END IF;
  v_parent_col := CASE p_kind WHEN 'module' THEN 'plan_id' WHEN 'topic' THEN 'module_id' ELSE 'topic_id' END;
  v_parent_table := CASE p_kind WHEN 'module' THEN 'course_plans' WHEN 'topic' THEN 'plan_modules' ELSE 'plan_topics' END;

  EXECUTE pg_catalog.format('SELECT %I FROM public.%I WHERE id = $1 AND school_id = $2', v_parent_col, v_table)
    INTO v_parent USING p_item_id, p_school_id;
  IF v_parent IS NULL THEN RETURN NULL; END IF;
  -- One move at a time per parent.
  EXECUTE pg_catalog.format('SELECT 1 FROM public.%I WHERE id = $1 FOR UPDATE', v_parent_table) USING v_parent;
  EXECUTE pg_catalog.format('SELECT position FROM public.%I WHERE id = $1 AND school_id = $2', v_table)
    INTO v_old USING p_item_id, p_school_id;
  IF v_old IS NULL THEN RETURN NULL; END IF;
  EXECUTE pg_catalog.format('SELECT pg_catalog.count(*) FROM public.%I WHERE %I = $1', v_table, v_parent_col) INTO v_count USING v_parent;

  v_new := LEAST(GREATEST(COALESCE(p_position, v_old), 1), v_count);
  IF v_new = v_old THEN RETURN v_old; END IF;
  IF v_new > v_old THEN
    EXECUTE pg_catalog.format('UPDATE public.%I SET position = position - 1, updated_at = pg_catalog.now() WHERE %I = $1 AND position > $2 AND position <= $3', v_table, v_parent_col)
      USING v_parent, v_old, v_new;
  ELSE
    EXECUTE pg_catalog.format('UPDATE public.%I SET position = position + 1, updated_at = pg_catalog.now() WHERE %I = $1 AND position >= $2 AND position < $3', v_table, v_parent_col)
      USING v_parent, v_new, v_old;
  END IF;
  EXECUTE pg_catalog.format('UPDATE public.%I SET position = $1, updated_at = pg_catalog.now() WHERE id = $2', v_table) USING v_new, p_item_id;
  RETURN v_new;
END;
$$;

REVOKE ALL ON FUNCTION public.plan_move_item(uuid, text, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_move_item(uuid, text, uuid, integer) TO service_role;

-- Removes a module, topic or objective and closes the gap. A module or topic
-- that has statuses for students is removed only with p_force. Returns
-- {"result": "removed" | "in_use" | "not_found", "students": n}.
CREATE OR REPLACE FUNCTION public.plan_remove_item(p_school_id uuid, p_kind text, p_item_id uuid, p_force boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_table text;
  v_parent_col text;
  v_parent_table text;
  v_parent uuid;
  v_old integer;
  v_students integer := 0;
BEGIN
  v_table := CASE p_kind WHEN 'module' THEN 'plan_modules' WHEN 'topic' THEN 'plan_topics' WHEN 'objective' THEN 'plan_objectives' END;
  IF v_table IS NULL THEN RAISE EXCEPTION 'INVALID_KIND'; END IF;
  v_parent_col := CASE p_kind WHEN 'module' THEN 'plan_id' WHEN 'topic' THEN 'module_id' ELSE 'topic_id' END;
  v_parent_table := CASE p_kind WHEN 'module' THEN 'course_plans' WHEN 'topic' THEN 'plan_modules' ELSE 'plan_topics' END;

  EXECUTE pg_catalog.format('SELECT %I FROM public.%I WHERE id = $1 AND school_id = $2', v_parent_col, v_table)
    INTO v_parent USING p_item_id, p_school_id;
  IF v_parent IS NULL THEN RETURN pg_catalog.jsonb_build_object('result', 'not_found', 'students', 0); END IF;
  EXECUTE pg_catalog.format('SELECT 1 FROM public.%I WHERE id = $1 FOR UPDATE', v_parent_table) USING v_parent;
  EXECUTE pg_catalog.format('SELECT position FROM public.%I WHERE id = $1 AND school_id = $2', v_table)
    INTO v_old USING p_item_id, p_school_id;
  IF v_old IS NULL THEN RETURN pg_catalog.jsonb_build_object('result', 'not_found', 'students', 0); END IF;

  IF p_kind = 'module' THEN
    SELECT pg_catalog.count(DISTINCT status.student_id)::integer INTO v_students
    FROM public.topic_statuses status
    JOIN public.plan_topics topic ON topic.id = status.topic_id
    WHERE topic.module_id = p_item_id AND topic.school_id = p_school_id AND status.status <> 'none';
  ELSIF p_kind = 'topic' THEN
    SELECT pg_catalog.count(DISTINCT student_id)::integer INTO v_students
    FROM public.topic_statuses WHERE topic_id = p_item_id AND school_id = p_school_id AND status <> 'none';
  END IF;
  IF v_students > 0 AND NOT COALESCE(p_force, false) THEN
    RETURN pg_catalog.jsonb_build_object('result', 'in_use', 'students', v_students);
  END IF;

  EXECUTE pg_catalog.format('DELETE FROM public.%I WHERE id = $1 AND school_id = $2', v_table) USING p_item_id, p_school_id;
  EXECUTE pg_catalog.format('UPDATE public.%I SET position = position - 1, updated_at = pg_catalog.now() WHERE %I = $1 AND position > $2', v_table, v_parent_col)
    USING v_parent, v_old;
  RETURN pg_catalog.jsonb_build_object('result', 'removed', 'students', v_students);
END;
$$;

REVOKE ALL ON FUNCTION public.plan_remove_item(uuid, text, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_remove_item(uuid, text, uuid, boolean) TO service_role;

-- ---------------------------------------------------------------------------
-- Status commands
-- ---------------------------------------------------------------------------

-- Writes status changes in one transaction. p_changes is a list of
--   {topic_id, student_id, status, source, source_id, why, proposal_ids: [uuid], withdraw_ids: [uuid]}
-- Rules (04 Topic status model):
--   * a change to the same status from the same kind of source writes nothing
--     (a hand change with a Why line is still written, so the note is kept);
--   * every real change writes a history row and, for 'next', takes the next
--     place in the student's Next strip (at most 5, NEXT_FULL); leaving Next
--     closes the gap;
--   * the proposals named in proposal_ids become accepted, and the older ones
--     named in withdraw_ids (same topic and student, superseded by the accepted
--     one) become withdrawn, both decided by p_actor.
-- Raises TOPIC_NOT_FOUND (topic not in this course) or STUDENT_NOT_ON_COURSE.
-- Returns {"changed": n, "unchanged": n}.
CREATE OR REPLACE FUNCTION public.apply_topic_status_changes(p_school_id uuid, p_course_id uuid, p_actor uuid, p_changes jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_change jsonb;
  v_topic uuid;
  v_student uuid;
  v_status text;
  v_source text;
  v_source_id uuid;
  v_why text;
  v_title text;
  v_old text;
  v_old_source text;
  v_old_next integer;
  v_next integer;
  v_unchanged boolean;
  v_proposals uuid[];
  v_withdraw uuid[];
  v_changed integer := 0;
  v_same integer := 0;
BEGIN
  IF p_changes IS NULL OR pg_catalog.jsonb_typeof(p_changes) <> 'array' THEN RAISE EXCEPTION 'INVALID_CHANGES'; END IF;
  FOR v_change IN SELECT pg_catalog.jsonb_array_elements(p_changes) LOOP
    v_topic := (v_change ->> 'topic_id')::uuid;
    v_student := (v_change ->> 'student_id')::uuid;
    v_status := v_change ->> 'status';
    v_source := COALESCE(v_change ->> 'source', 'by_hand');
    v_source_id := NULLIF(v_change ->> 'source_id', '')::uuid;
    v_why := NULLIF(pg_catalog.btrim(COALESCE(v_change ->> 'why', '')), '');
    v_proposals := ARRAY(SELECT (value)::uuid FROM pg_catalog.jsonb_array_elements_text(COALESCE(v_change -> 'proposal_ids', '[]'::jsonb)) AS value);
    v_withdraw := ARRAY(SELECT (value)::uuid FROM pg_catalog.jsonb_array_elements_text(COALESCE(v_change -> 'withdraw_ids', '[]'::jsonb)) AS value);

    SELECT topic.title INTO v_title FROM public.plan_topics topic
    WHERE topic.id = v_topic AND topic.course_id = p_course_id AND topic.school_id = p_school_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'TOPIC_NOT_FOUND'; END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.enrolments
      WHERE school_id = p_school_id AND student_id = v_student AND course_id = p_course_id
    ) THEN
      RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE';
    END IF;

    -- One writer per student and course, so Next places cannot clash.
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_course_id::text || v_student::text, 0));

    SELECT s.status, s.source, s.next_position INTO v_old, v_old_source, v_old_next
    FROM public.topic_statuses s WHERE s.topic_id = v_topic AND s.student_id = v_student FOR UPDATE;
    IF NOT FOUND THEN
      v_old := 'none';
      v_old_source := NULL;
      v_old_next := NULL;
    END IF;

    v_unchanged := v_old = v_status
      AND v_why IS NULL
      AND (v_source <> 'by_hand' OR v_old_source = 'by_hand' OR (v_old_source IS NULL AND v_status = 'none'));

    IF v_unchanged THEN
      v_same := v_same + 1;
    ELSE
      IF v_status = 'next' THEN
        IF v_old = 'next' THEN
          v_next := v_old_next;
        ELSE
          IF (SELECT pg_catalog.count(*) FROM public.topic_statuses
              WHERE course_id = p_course_id AND student_id = v_student AND status = 'next') >= 5 THEN
            RAISE EXCEPTION 'NEXT_FULL';
          END IF;
          SELECT COALESCE(pg_catalog.max(next_position), 0) + 1 INTO v_next FROM public.topic_statuses
          WHERE course_id = p_course_id AND student_id = v_student;
        END IF;
      ELSE
        v_next := NULL;
      END IF;

      INSERT INTO public.topic_statuses
        (topic_id, student_id, school_id, course_id, status, source, source_id, next_position, why, changed_by, changed_at)
      VALUES
        (v_topic, v_student, p_school_id, p_course_id, v_status, v_source, v_source_id, v_next, v_why, p_actor, pg_catalog.now())
      ON CONFLICT (topic_id, student_id) DO UPDATE SET
        status = EXCLUDED.status,
        source = EXCLUDED.source,
        source_id = EXCLUDED.source_id,
        next_position = EXCLUDED.next_position,
        why = EXCLUDED.why,
        changed_by = EXCLUDED.changed_by,
        changed_at = EXCLUDED.changed_at;

      IF v_old = 'next' AND v_status <> 'next' AND v_old_next IS NOT NULL THEN
        UPDATE public.topic_statuses SET next_position = next_position - 1
        WHERE course_id = p_course_id AND student_id = v_student AND next_position > v_old_next;
      END IF;

      INSERT INTO public.topic_status_events
        (school_id, course_id, topic_id, topic_title, student_id, event_type, old_status, new_status, source, source_id, changed_by, why)
      VALUES
        (p_school_id, p_course_id, v_topic, v_title, v_student, 'changed', v_old, v_status, v_source, v_source_id, p_actor, v_why);
      v_changed := v_changed + 1;
    END IF;

    IF pg_catalog.cardinality(v_proposals) > 0 THEN
      UPDATE public.topic_status_proposals
      SET state = 'accepted', decided_by = p_actor, decided_at = pg_catalog.now()
      WHERE id = ANY (v_proposals) AND school_id = p_school_id AND course_id = p_course_id
        AND topic_id = v_topic AND student_id = v_student AND state = 'pending';
    END IF;
    IF pg_catalog.cardinality(v_withdraw) > 0 THEN
      UPDATE public.topic_status_proposals
      SET state = 'withdrawn', decided_by = p_actor, decided_at = pg_catalog.now()
      WHERE id = ANY (v_withdraw) AND school_id = p_school_id AND course_id = p_course_id
        AND topic_id = v_topic AND student_id = v_student AND state = 'pending';
    END IF;
  END LOOP;
  RETURN pg_catalog.jsonb_build_object('changed', v_changed, 'unchanged', v_same);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_topic_status_changes(uuid, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_topic_status_changes(uuid, uuid, uuid, jsonb) TO service_role;

-- Puts the given topics first, in the given order, in each student's Next
-- strip; the student's other Next topics keep their order after them.
-- Raises NOT_NEXT when a topic is not a Next topic for one of the students.
-- Returns the number of students updated.
CREATE OR REPLACE FUNCTION public.set_next_order(p_school_id uuid, p_course_id uuid, p_student_ids uuid[], p_topic_ids uuid[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_student uuid;
  v_updated integer := 0;
BEGIN
  FOR v_student IN SELECT DISTINCT pg_catalog.unnest(p_student_ids) LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_course_id::text || v_student::text, 0));
    IF (SELECT pg_catalog.count(*) FROM public.topic_statuses
        WHERE school_id = p_school_id AND course_id = p_course_id AND student_id = v_student
          AND status = 'next' AND topic_id = ANY (p_topic_ids))
       <> (SELECT pg_catalog.count(DISTINCT topic) FROM pg_catalog.unnest(p_topic_ids) AS topic) THEN
      RAISE EXCEPTION 'NOT_NEXT';
    END IF;
    WITH ranked AS (
      SELECT topic_id,
             pg_catalog.row_number() OVER (
               ORDER BY COALESCE(pg_catalog.array_position(p_topic_ids, topic_id), 1000000), next_position
             ) AS place
      FROM public.topic_statuses
      WHERE school_id = p_school_id AND course_id = p_course_id AND student_id = v_student AND status = 'next'
    )
    UPDATE public.topic_statuses s SET next_position = ranked.place
    FROM ranked
    WHERE s.topic_id = ranked.topic_id AND s.student_id = v_student;
    v_updated := v_updated + 1;
  END LOOP;
  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.set_next_order(uuid, uuid, uuid[], uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_next_order(uuid, uuid, uuid[], uuid[]) TO service_role;

-- ---------------------------------------------------------------------------
-- Proposals
-- ---------------------------------------------------------------------------

-- Adds proposals: [{topic_id, student_id, status, source, source_id}]. Rows
-- that would not change the student's status are left out, and a repeat of the
-- same source row is ignored. Raises TOPIC_NOT_FOUND, STUDENT_NOT_ON_COURSE
-- or INVALID_PROPOSAL. Returns the number added. (Summaries, homework, quizzes
-- and starting checks call this, steps 6 to 8; nothing in 4a does.)
CREATE OR REPLACE FUNCTION public.create_topic_status_proposals(p_school_id uuid, p_course_id uuid, p_rows jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_row jsonb;
  v_topic uuid;
  v_student uuid;
  v_status text;
  v_source text;
  v_added integer := 0;
  v_made integer;
BEGIN
  IF p_rows IS NULL OR pg_catalog.jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'INVALID_PROPOSAL'; END IF;
  FOR v_row IN SELECT pg_catalog.jsonb_array_elements(p_rows) LOOP
    v_topic := (v_row ->> 'topic_id')::uuid;
    v_student := (v_row ->> 'student_id')::uuid;
    v_status := v_row ->> 'status';
    v_source := v_row ->> 'source';
    IF v_status IS NULL OR v_status NOT IN ('taught', 'needs_work', 'knows_it')
       OR v_source IS NULL OR v_source NOT IN ('lesson_summary', 'starting_check', 'homework', 'quiz') THEN
      RAISE EXCEPTION 'INVALID_PROPOSAL';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.plan_topics WHERE id = v_topic AND course_id = p_course_id AND school_id = p_school_id) THEN
      RAISE EXCEPTION 'TOPIC_NOT_FOUND';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.enrolments WHERE school_id = p_school_id AND student_id = v_student AND course_id = p_course_id) THEN
      RAISE EXCEPTION 'STUDENT_NOT_ON_COURSE';
    END IF;
    IF EXISTS (SELECT 1 FROM public.topic_statuses WHERE topic_id = v_topic AND student_id = v_student AND status = v_status) THEN
      CONTINUE;
    END IF;
    INSERT INTO public.topic_status_proposals (school_id, course_id, topic_id, student_id, proposed_status, source, source_id)
    VALUES (p_school_id, p_course_id, v_topic, v_student, v_status, v_source, NULLIF(v_row ->> 'source_id', '')::uuid)
    ON CONFLICT (source, source_id, topic_id, student_id) WHERE source_id IS NOT NULL AND state = 'pending' DO NOTHING;
    GET DIAGNOSTICS v_made = ROW_COUNT;
    v_added := v_added + v_made;
  END LOOP;
  RETURN v_added;
END;
$$;

REVOKE ALL ON FUNCTION public.create_topic_status_proposals(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_topic_status_proposals(uuid, uuid, jsonb) TO service_role;

-- Proposals that nobody reviewed in 30 days are dropped (04 CRS-08) and the
-- history says "Not reviewed". Returns the number dropped.
CREATE OR REPLACE FUNCTION public.expire_topic_status_proposals(p_school_id uuid, p_course_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dropped integer;
BEGIN
  WITH dropped AS (
    UPDATE public.topic_status_proposals
    SET state = 'expired', decided_at = pg_catalog.now()
    WHERE school_id = p_school_id AND course_id = p_course_id AND state = 'pending'
      AND created_at < pg_catalog.now() - interval '30 days'
    RETURNING school_id, course_id, topic_id, student_id, source, source_id
  ), noted AS (
    INSERT INTO public.topic_status_events
      (school_id, course_id, topic_id, topic_title, student_id, event_type, old_status, new_status, source, source_id)
    SELECT dropped.school_id, dropped.course_id, dropped.topic_id, topic.title, dropped.student_id, 'not_reviewed',
           COALESCE(current_status.status, 'none'), COALESCE(current_status.status, 'none'), dropped.source, dropped.source_id
    FROM dropped
    JOIN public.plan_topics topic ON topic.id = dropped.topic_id
    LEFT JOIN public.topic_statuses current_status
      ON current_status.topic_id = dropped.topic_id AND current_status.student_id = dropped.student_id
    RETURNING 1
  )
  SELECT pg_catalog.count(*)::integer INTO v_dropped FROM dropped;
  RETURN v_dropped;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_topic_status_proposals(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_topic_status_proposals(uuid, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Reads that must not hit the 1,000 row limit of a plain select
-- ---------------------------------------------------------------------------

-- One entry per course (among p_course_ids) that has a plan:
--   {course_id, plan_id, plan_status, modules, topics, objectives,
--    students: [{student_id, covered}]}
-- students are the enrolled students; covered is how many topics are Taught
-- or Knows it for that student (04 Progress).
CREATE OR REPLACE FUNCTION public.course_plan_stats(p_school_id uuid, p_course_ids uuid[])
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'course_id', plan.course_id,
    'plan_id', plan.id,
    'plan_status', plan.status,
    'modules', (SELECT pg_catalog.count(*) FROM public.plan_modules module WHERE module.plan_id = plan.id),
    'topics', (SELECT pg_catalog.count(*) FROM public.plan_topics topic WHERE topic.course_id = plan.course_id),
    'objectives', (
      SELECT pg_catalog.count(*) FROM public.plan_objectives objective
      JOIN public.plan_topics topic ON topic.id = objective.topic_id
      WHERE topic.course_id = plan.course_id
    ),
    'students', COALESCE((
      SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'student_id', enrolled.student_id,
        'covered', (
          SELECT pg_catalog.count(*) FROM public.topic_statuses status
          WHERE status.course_id = plan.course_id AND status.student_id = enrolled.student_id
            AND status.status IN ('taught', 'knows_it')
        )
      ))
      FROM (
        SELECT DISTINCT enrolment.student_id FROM public.enrolments enrolment
        WHERE enrolment.school_id = p_school_id AND enrolment.course_id = plan.course_id
      ) enrolled
    ), '[]'::jsonb)
  )), '[]'::jsonb)
  FROM public.course_plans plan
  WHERE plan.school_id = p_school_id AND plan.course_id = ANY (p_course_ids);
$$;

REVOKE ALL ON FUNCTION public.course_plan_stats(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.course_plan_stats(uuid, uuid[]) TO service_role;

-- Setup's "Build the course plan" row (02): courses that are not the sample
-- and have an Active plan with at least one topic. Archiving a course does not
-- take the tick away.
CREATE OR REPLACE FUNCTION public.count_courses_with_active_plan(p_school_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.count(*)::integer
  FROM public.course_plans plan
  JOIN public.courses course ON course.id = plan.course_id AND course.school_id = plan.school_id
  WHERE plan.school_id = p_school_id
    AND plan.status = 'active'
    AND course.kind = 'course'
    AND NOT course.is_sample
    AND EXISTS (SELECT 1 FROM public.plan_topics topic WHERE topic.course_id = plan.course_id);
$$;

REVOKE ALL ON FUNCTION public.count_courses_with_active_plan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.count_courses_with_active_plan(uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- Student data erasure
-- ---------------------------------------------------------------------------

-- Deletes a student's statuses, history and proposals in one account. The
-- student erase (PR #84's erase_student_data) updates the profile instead of
-- deleting it, so no foreign key cascade runs and these rows need this call.
-- Idempotent; rows of the same person in another account are left alone.
CREATE OR REPLACE FUNCTION public.erase_student_course_data(p_school_id uuid, p_student_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_statuses integer;
  v_events integer;
  v_proposals integer;
BEGIN
  DELETE FROM public.topic_statuses WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_statuses = ROW_COUNT;
  DELETE FROM public.topic_status_events WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_events = ROW_COUNT;
  DELETE FROM public.topic_status_proposals WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_proposals = ROW_COUNT;
  RETURN pg_catalog.jsonb_build_object('topic_statuses', v_statuses, 'topic_status_events', v_events, 'topic_status_proposals', v_proposals);
END;
$$;

REVOKE ALL ON FUNCTION public.erase_student_course_data(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erase_student_course_data(uuid, uuid) TO service_role;
