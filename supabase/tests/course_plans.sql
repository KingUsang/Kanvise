-- Course plans and topic statuses (20261207090000_course_plans.sql).
-- Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(96);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f3a01', 'Plans A', 'cp-a', 'centre'),
  ('00000000-0000-4000-8000-0000000f3a02', 'Plans B', 'cp-b', 'centre');

--   Ada admin of A     Sam, Sue students of A (Sam is also a student of B)     Bea admin of B
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000f3b01', '00000000-0000-4000-8000-0000000f3c01', '00000000-0000-4000-8000-0000000f3a01', 'admin',   'CP-ADA', 'Ada', 'Admin',   'cp-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000f3b02', '00000000-0000-4000-8000-0000000f3c02', '00000000-0000-4000-8000-0000000f3a02', 'admin',   'CP-BEA', 'Bea', 'Other',   'cp-bea@example.invalid'),
  ('00000000-0000-4000-8000-0000000f3b10', '00000000-0000-4000-8000-0000000f3c10', '00000000-0000-4000-8000-0000000f3a01', 'student', 'CP-SAM', 'Sam', 'Student', 'cp-sam@example.invalid'),
  ('00000000-0000-4000-8000-0000000f3b11', '00000000-0000-4000-8000-0000000f3c11', '00000000-0000-4000-8000-0000000f3a01', 'student', 'CP-SUE', 'Sue', 'Student', 'cp-sue@example.invalid');
INSERT INTO public.student_centre_memberships (student_id, school_id, source) VALUES
  ('00000000-0000-4000-8000-0000000f3b10', '00000000-0000-4000-8000-0000000f3a01', 'manual'),
  ('00000000-0000-4000-8000-0000000f3b11', '00000000-0000-4000-8000-0000000f3a01', 'manual'),
  ('00000000-0000-4000-8000-0000000f3b10', '00000000-0000-4000-8000-0000000f3a02', 'manual');

INSERT INTO public.courses (id, school_id, kind, name, slug, created_by, is_sample) VALUES
  ('00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3a01', 'course', 'Algebra 1', 'cp-algebra', '00000000-0000-4000-8000-0000000f3b01', false),
  ('00000000-0000-4000-8000-0000000f3d02', '00000000-0000-4000-8000-0000000f3a01', 'course', 'Biology', 'cp-biology', '00000000-0000-4000-8000-0000000f3b01', false),
  ('00000000-0000-4000-8000-0000000f3d03', '00000000-0000-4000-8000-0000000f3a01', 'course', 'Algebra 1 Small Group', 'cp-sample', '00000000-0000-4000-8000-0000000f3b01', true),
  ('00000000-0000-4000-8000-0000000f3d04', '00000000-0000-4000-8000-0000000f3a02', 'course', 'Chemistry', 'cp-chem', '00000000-0000-4000-8000-0000000f3b02', false),
  ('00000000-0000-4000-8000-0000000f3d05', '00000000-0000-4000-8000-0000000f3a01', 'course', 'Drafted', 'cp-draft', '00000000-0000-4000-8000-0000000f3b01', false);
INSERT INTO public.enrolments (school_id, student_id, course_id, source) VALUES
  ('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3b10', '00000000-0000-4000-8000-0000000f3d01', 'admin_import'),
  ('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3b11', '00000000-0000-4000-8000-0000000f3d01', 'admin_import'),
  ('00000000-0000-4000-8000-0000000f3a02', '00000000-0000-4000-8000-0000000f3b10', '00000000-0000-4000-8000-0000000f3d04', 'admin_import');

-- Lockdown.
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.course_plans', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.plan_topics', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.topic_statuses', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.topic_status_events', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.topic_status_proposals', 'SELECT')
  AND has_table_privilege('service_role', 'public.plan_modules', 'INSERT'),
  'the plan and status tables are service_role only'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.create_course_plan(uuid, uuid, uuid, text, jsonb, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.apply_topic_status_changes(uuid, uuid, uuid, jsonb)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.plan_move_item(uuid, text, uuid, integer)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'public.erase_student_course_data(uuid, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.course_plan_stats(uuid, uuid[])', 'EXECUTE'),
  'only service_role runs the plan commands'
);

-- One plan per course, created with its modules, topics and objectives.
CREATE TEMP TABLE cp_plan AS
  SELECT public.create_course_plan(
    '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01', 'active',
    '[{"title": "Numbers", "description": "Expressions", "topics": [
        {"title": "Order of operations", "objectives": ["State the order", "Use brackets"]},
        {"title": "Evaluating", "objectives": ["Substitute"]}]},
      {"title": "Equations", "topics": [{"title": "One-step"}, {"title": "Two-step"}, {"title": "Both sides"}]}]'::jsonb,
    NULL) AS id;
SELECT is((SELECT count(*)::int FROM public.plan_modules WHERE plan_id = (SELECT id FROM cp_plan)), 2, 'two modules were created');
SELECT is((SELECT count(*)::int FROM public.plan_topics WHERE course_id = '00000000-0000-4000-8000-0000000f3d01'), 5, 'five topics were created');
SELECT is((SELECT count(*)::int FROM public.plan_objectives), 3, 'three objectives were created');
SELECT results_eq($$
  SELECT title, position FROM public.plan_modules WHERE plan_id = (SELECT id FROM cp_plan) ORDER BY position
$$, $$ VALUES ('Numbers'::text, 1), ('Equations'::text, 2) $$, 'modules keep the order they were given');
SELECT results_eq($$
  SELECT t.title, t.position FROM public.plan_topics t JOIN public.plan_modules m ON m.id = t.module_id WHERE m.title = 'Equations' ORDER BY t.position
$$, $$ VALUES ('One-step'::text, 1), ('Two-step'::text, 2), ('Both sides'::text, 3) $$, 'topics keep the order they were given');
SELECT is((SELECT status FROM public.course_plans WHERE id = (SELECT id FROM cp_plan)), 'active', 'the plan is Active');
SELECT throws_ok($$
  SELECT public.create_course_plan('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01', 'active', '[]'::jsonb, NULL)
$$, 'P0001', 'PLAN_EXISTS', 'a course takes only one plan');
SELECT throws_ok($$
  SELECT public.create_course_plan('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d04', '00000000-0000-4000-8000-0000000f3b01', 'active', '[]'::jsonb, NULL)
$$, 'P0001', 'COURSE_NOT_FOUND', 'a course of another account is not found');
SELECT public.create_course_plan('00000000-0000-4000-8000-0000000f3a02', '00000000-0000-4000-8000-0000000f3d04', '00000000-0000-4000-8000-0000000f3b02', 'active', '[{"title": "Atoms", "topics": [{"title": "Elements"}]}]'::jsonb, NULL);
SELECT throws_ok($$
  SELECT public.create_course_plan('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d02', '00000000-0000-4000-8000-0000000f3b01', 'active', '[]'::jsonb,
    (SELECT id FROM public.course_plans WHERE course_id = '00000000-0000-4000-8000-0000000f3d04'))
$$, 'P0001', 'SOURCE_NOT_FOUND', 'a plan to copy from must exist in the same account');

CREATE TEMP TABLE cp_blank AS
  SELECT public.create_course_plan('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d02', '00000000-0000-4000-8000-0000000f3b01', 'active', '[]'::jsonb, (SELECT id FROM cp_plan)) AS id;
SELECT is((SELECT count(*)::int FROM public.plan_modules WHERE plan_id = (SELECT id FROM cp_blank)), 0, 'Start blank makes an empty plan');
SELECT is((SELECT copied_from_plan_id FROM public.course_plans WHERE id = (SELECT id FROM cp_blank)), (SELECT id FROM cp_plan), 'a copy remembers where it came from');
SELECT is((SELECT count(*)::int FROM public.course_plans WHERE status = 'draft' AND activated_at IS NOT NULL), 0, 'a draft has no activation time');
SELECT throws_ok($$
  INSERT INTO public.course_plans (school_id, course_id, status, activated_at) VALUES ('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d03', 'draft', now())
$$, '23514', NULL, 'a draft cannot carry an activation time');

-- Adding in the middle shifts the others and keeps the places dense.
SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM cp_plan), 2, '[{"title": "Inequalities", "topics": [{"title": "Signs"}]}]'::jsonb);
SELECT results_eq($$
  SELECT title, position FROM public.plan_modules WHERE plan_id = (SELECT id FROM cp_plan) ORDER BY position
$$, $$ VALUES ('Numbers'::text, 1), ('Inequalities'::text, 2), ('Equations'::text, 3) $$, 'a module added at place 2 pushes the next one down');
SELECT is((SELECT count(DISTINCT position)::int FROM public.plan_modules WHERE plan_id = (SELECT id FROM cp_plan)), 3, 'no two modules share a place');
SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'topic', (SELECT id FROM public.plan_modules WHERE title = 'Numbers'), NULL, '[{"title": "Powers", "objectives": ["Square a number"]}]'::jsonb);
SELECT is((SELECT position FROM public.plan_topics WHERE title = 'Powers'), 3, 'a topic added with no place goes last');
SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'topic', (SELECT id FROM public.plan_modules WHERE title = 'Inequalities'), 1, '[{"title": "Intro"}]'::jsonb);
SELECT results_eq($$
  SELECT t.title, t.position FROM public.plan_topics t JOIN public.plan_modules m ON m.id = t.module_id WHERE m.title = 'Inequalities' ORDER BY t.position
$$, $$ VALUES ('Intro'::text, 1), ('Signs'::text, 2) $$, 'a topic added first pushes the other down');
SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'objective', (SELECT id FROM public.plan_topics WHERE title = 'Powers'), 1, '["Cube a number"]'::jsonb);
SELECT results_eq($$
  SELECT text, position FROM public.plan_objectives WHERE topic_id = (SELECT id FROM public.plan_topics WHERE title = 'Powers') ORDER BY position
$$, $$ VALUES ('Cube a number'::text, 1), ('Square a number'::text, 2) $$, 'an objective added first pushes the other down');
SELECT throws_ok($$
  SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a02', 'module', (SELECT id FROM cp_plan), NULL, '[{"title": "Sneaky"}]'::jsonb)
$$, 'P0001', 'PARENT_NOT_FOUND', 'another account cannot add to this plan');
SELECT throws_ok($$
  SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM cp_plan), NULL, '[{"title": "   "}]'::jsonb)
$$, '23514', NULL, 'a blank title is refused by the database');
SELECT lives_ok($$
  SELECT public.create_course_plan('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d05', '00000000-0000-4000-8000-0000000f3b01', 'draft',
    (SELECT jsonb_agg(jsonb_build_object('title', 'Module ' || n, 'topics', jsonb_build_array(jsonb_build_object('title', 'Topic ' || n)))) FROM generate_series(1, 50) n), NULL)
$$, 'a plan can hold 50 modules');
SELECT throws_ok($$
  SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM public.course_plans WHERE course_id = '00000000-0000-4000-8000-0000000f3d05'), NULL, '[{"title": "Fifty-first"}]'::jsonb)
$$, 'P0001', 'LIMIT_REACHED', 'a plan takes at most 50 modules');
SELECT is((SELECT status FROM public.course_plans WHERE course_id = '00000000-0000-4000-8000-0000000f3d05'), 'draft', 'a plan can be made as a draft');
SELECT throws_ok($$
  SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'objective', (SELECT id FROM public.plan_topics WHERE title = 'Powers'),
    NULL, (SELECT jsonb_agg('Objective ' || n) FROM generate_series(1, 29) n))
$$, 'P0001', 'LIMIT_REACHED', 'a topic takes at most 30 objectives');

-- Move.
SELECT is(public.plan_move_item('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM public.plan_modules WHERE title = 'Equations'), 1), 1, 'a module moves to the front');
SELECT results_eq($$
  SELECT title, position FROM public.plan_modules WHERE plan_id = (SELECT id FROM cp_plan) ORDER BY position
$$, $$ VALUES ('Equations'::text, 1), ('Numbers'::text, 2), ('Inequalities'::text, 3) $$, 'the others make room and stay in order');
SELECT is(public.plan_move_item('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM public.plan_modules WHERE title = 'Equations'), 99), 3, 'a place past the end means last');
SELECT results_eq($$
  SELECT title, position FROM public.plan_modules WHERE plan_id = (SELECT id FROM cp_plan) ORDER BY position
$$, $$ VALUES ('Numbers'::text, 1), ('Inequalities'::text, 2), ('Equations'::text, 3) $$, 'moving down closes the gap above it');
SELECT is(public.plan_move_item('00000000-0000-4000-8000-0000000f3a01', 'topic', (SELECT id FROM public.plan_topics WHERE title = 'Powers'), 1), 1, 'a topic moves within its module');
SELECT results_eq($$
  SELECT t.title, t.position FROM public.plan_topics t JOIN public.plan_modules m ON m.id = t.module_id WHERE m.title = 'Numbers' ORDER BY t.position
$$, $$ VALUES ('Powers'::text, 1), ('Order of operations'::text, 2), ('Evaluating'::text, 3) $$, 'the topics around it shift by one');
SELECT is(public.plan_move_item('00000000-0000-4000-8000-0000000f3a02', 'module', (SELECT id FROM public.plan_modules WHERE title = 'Numbers'), 3), NULL::int, 'another account cannot move it');
SELECT is((SELECT position FROM public.plan_modules WHERE title = 'Numbers'), 1, 'and nothing moved');

-- Statuses by hand: Sam, Sue.
CREATE TEMP TABLE cp_t AS
  SELECT t.title, t.id FROM public.plan_topics t WHERE t.course_id = '00000000-0000-4000-8000-0000000f3d01';
SELECT is((public.apply_topic_status_changes(
    '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
    jsonb_build_array(
      jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Powers'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'taught', 'source', 'by_hand', 'why', 'Done in the lesson'),
      jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Powers'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'knows_it', 'source', 'by_hand'))
  ) ->> 'changed')::int, 2, 'two students change');
SELECT results_eq($$
  SELECT student_id::text, status, source, why FROM public.topic_statuses ORDER BY status
$$, $$ VALUES ('00000000-0000-4000-8000-0000000f3b11'::text, 'knows_it'::text, 'by_hand'::text, NULL::text),
              ('00000000-0000-4000-8000-0000000f3b10'::text, 'taught'::text, 'by_hand'::text, 'Done in the lesson'::text) $$,
  'each student has their own status and a Why line is kept');
SELECT is((SELECT count(*)::int FROM public.topic_status_events WHERE old_status = 'none' AND new_status IN ('taught', 'knows_it')), 2, 'each change wrote a history row');
SELECT is((public.apply_topic_status_changes(
    '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
    jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Powers'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'knows_it', 'source', 'by_hand'))
  ) ->> 'unchanged')::int, 1, 'setting the same status again is not a change');
SELECT is((SELECT count(*)::int FROM public.topic_status_events), 2, 'and writes no history');
SELECT throws_ok($$
  SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
    jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Powers'), 'student_id', '00000000-0000-4000-8000-0000000f3b01', 'status', 'taught', 'source', 'by_hand')))
$$, 'P0001', 'STUDENT_NOT_ON_COURSE', 'a person who is not on the course gets no status');
SELECT throws_ok($$
  SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
    jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM public.plan_topics LIMIT 1 OFFSET 99), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'taught', 'source', 'by_hand')))
$$, 'P0001', 'TOPIC_NOT_FOUND', 'a topic that is not in the course is refused');
SELECT throws_ok($$
  INSERT INTO public.topic_statuses (topic_id, student_id, school_id, course_id, status, source)
  VALUES ((SELECT id FROM cp_t WHERE title = 'Evaluating'), '00000000-0000-4000-8000-0000000f3b10', '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d02', 'taught', 'by_hand')
$$, '23503', NULL, 'a status cannot name a topic of another course');
SELECT throws_ok($$
  INSERT INTO public.topic_statuses (topic_id, student_id, school_id, course_id, status, source)
  VALUES ((SELECT id FROM cp_t WHERE title = 'Evaluating'), '00000000-0000-4000-8000-0000000f3b10', '00000000-0000-4000-8000-0000000f3a02', '00000000-0000-4000-8000-0000000f3d01', 'taught', 'by_hand')
$$, '23503', NULL, 'a status cannot name a course of another account');
SELECT throws_ok($$
  INSERT INTO public.topic_statuses (topic_id, student_id, school_id, course_id, status, source)
  VALUES ((SELECT id FROM cp_t WHERE title = 'Evaluating'), '00000000-0000-4000-8000-0000000f3b10', '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', 'learned', 'by_hand')
$$, '23514', NULL, 'only the known statuses are allowed');

-- Next strip: places are dense, at most 5, leaving closes the gap, reorder keeps others after.
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  (SELECT jsonb_agg(jsonb_build_object('topic_id', id, 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'next', 'source', 'by_hand'))
   FROM (SELECT id FROM cp_t WHERE title IN ('Evaluating', 'One-step', 'Two-step') ORDER BY title) ordered));
SELECT results_eq($$
  SELECT t.title, s.next_position FROM public.topic_statuses s JOIN cp_t t ON t.id = s.topic_id WHERE s.status = 'next' ORDER BY s.next_position
$$, $$ VALUES ('Evaluating'::text, 1), ('One-step'::text, 2), ('Two-step'::text, 3) $$, 'Next topics take places 1, 2, 3');
SELECT public.set_next_order('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01',
  ARRAY['00000000-0000-4000-8000-0000000f3b10']::uuid[], ARRAY[(SELECT id FROM cp_t WHERE title = 'Two-step')]::uuid[]);
SELECT results_eq($$
  SELECT t.title, s.next_position FROM public.topic_statuses s JOIN cp_t t ON t.id = s.topic_id WHERE s.status = 'next' ORDER BY s.next_position
$$, $$ VALUES ('Two-step'::text, 1), ('Evaluating'::text, 2), ('One-step'::text, 3) $$, 'the chosen topic goes first and the rest keep their order');
SELECT throws_ok($$
  SELECT public.set_next_order('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01',
    ARRAY['00000000-0000-4000-8000-0000000f3b10']::uuid[], ARRAY[(SELECT id FROM cp_t WHERE title = 'Powers')]::uuid[])
$$, 'P0001', 'NOT_NEXT', 'only a Next topic can be put in order');
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Two-step'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'taught', 'source', 'by_hand')));
SELECT results_eq($$
  SELECT t.title, s.next_position FROM public.topic_statuses s JOIN cp_t t ON t.id = s.topic_id WHERE s.status = 'next' ORDER BY s.next_position
$$, $$ VALUES ('Evaluating'::text, 1), ('One-step'::text, 2) $$, 'a topic that is taught leaves Next and the places close up');
SELECT is((SELECT next_position FROM public.topic_statuses WHERE topic_id = (SELECT id FROM cp_t WHERE title = 'Two-step') AND student_id = '00000000-0000-4000-8000-0000000f3b10'), NULL::int, 'and it has no Next place');
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  jsonb_build_array(
    jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Both sides'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'next', 'source', 'by_hand'),
    jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Order of operations'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'next', 'source', 'by_hand'),
    jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Powers'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'next', 'source', 'by_hand')));
SELECT throws_ok($$
  SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
    jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Two-step'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'next', 'source', 'by_hand')))
$$, 'P0001', 'NEXT_FULL', 'a sixth Next topic is refused');
SELECT is((SELECT count(*)::int FROM public.topic_statuses WHERE student_id = '00000000-0000-4000-8000-0000000f3b10' AND status = 'next'), 5, 'five Next topics stay');

-- Clearing by hand keeps a protected row.
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Powers'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'none', 'source', 'by_hand')));
SELECT results_eq($$
  SELECT status, source, next_position FROM public.topic_statuses WHERE topic_id = (SELECT id FROM cp_t WHERE title = 'Powers') AND student_id = '00000000-0000-4000-8000-0000000f3b10'
$$, $$ VALUES ('none'::text, 'by_hand'::text, NULL::int) $$, 'setting none by hand leaves a row that still says by hand');
SELECT throws_ok($$
  INSERT INTO public.topic_statuses (topic_id, student_id, school_id, course_id, status, source)
  VALUES ((SELECT id FROM cp_t WHERE title = 'Both sides'), '00000000-0000-4000-8000-0000000f3b11', '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', 'none', 'quiz')
$$, '23514', NULL, 'only a tutor can leave a none row');

-- Remove: statuses make it in use; force removes them; the history stays.
SELECT is(public.plan_remove_item('00000000-0000-4000-8000-0000000f3a01', 'topic', (SELECT id FROM cp_t WHERE title = 'Evaluating'), false) ->> 'result', 'in_use', 'a topic with a status is not removed without a force');
SELECT is((public.plan_remove_item('00000000-0000-4000-8000-0000000f3a01', 'topic', (SELECT id FROM cp_t WHERE title = 'Evaluating'), false) ->> 'students')::int, 1, 'and says how many students it affects');
SELECT is((SELECT count(*)::int FROM public.plan_topics WHERE title = 'Evaluating'), 1, 'it is still there');
SELECT is(public.plan_remove_item('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM public.plan_modules WHERE title = 'Numbers'), false) ->> 'result', 'in_use', 'a module with a status in one of its topics is in use too');
SELECT is(public.plan_remove_item('00000000-0000-4000-8000-0000000f3a01', 'topic', (SELECT id FROM cp_t WHERE title = 'Evaluating'), true) ->> 'result', 'removed', 'a forced remove works');
SELECT is((SELECT count(*)::int FROM public.topic_statuses WHERE topic_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.plan_topics WHERE id = topic_statuses.topic_id)), 0, 'the statuses of a removed topic went with it');
SELECT is((SELECT count(*)::int FROM public.topic_status_events WHERE topic_id IS NULL AND topic_title = 'Evaluating'), 1, 'the history of a removed topic stays with its title');
SELECT results_eq($$
  SELECT t.title, t.position FROM public.plan_topics t JOIN public.plan_modules m ON m.id = t.module_id WHERE m.title = 'Numbers' ORDER BY t.position
$$, $$ VALUES ('Powers'::text, 1), ('Order of operations', 2) $$, 'removing a topic closes the gap');
SELECT is(public.plan_remove_item('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM public.plan_modules WHERE title = 'Inequalities'), false) ->> 'result', 'removed', 'a module nobody uses is removed at once');
SELECT results_eq($$
  SELECT title, position FROM public.plan_modules WHERE plan_id = (SELECT id FROM cp_plan) ORDER BY position
$$, $$ VALUES ('Numbers'::text, 1), ('Equations'::text, 2) $$, 'and the modules after it move up');
SELECT is(public.plan_remove_item('00000000-0000-4000-8000-0000000f3a02', 'module', (SELECT id FROM public.plan_modules WHERE title = 'Numbers'), true) ->> 'result', 'not_found', 'another account cannot remove it');
SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM cp_plan), NULL, '[{"title": "Temp", "topics": [{"title": "Temp topic"}]}]'::jsonb);
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM public.plan_topics WHERE title = 'Temp topic'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'taught', 'source', 'by_hand')));
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM public.plan_topics WHERE title = 'Temp topic'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'none', 'source', 'by_hand')));
SELECT is(public.plan_remove_item('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM public.plan_modules WHERE title = 'Temp'), false) ->> 'result', 'removed', 'a module whose statuses were all cleared counts as unused');

-- Proposals: created once, no change proposals, accepted with a history row.
SELECT is(public.create_topic_status_proposals('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01',
  jsonb_build_array(
    jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'One-step'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'taught', 'source', 'quiz', 'source_id', '00000000-0000-4000-8000-0000000f3e01'),
    jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Powers'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'knows_it', 'source', 'quiz', 'source_id', '00000000-0000-4000-8000-0000000f3e01'))),
  1, 'a proposal that would not change the status is left out');
SELECT is(public.create_topic_status_proposals('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'One-step'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'taught', 'source', 'quiz', 'source_id', '00000000-0000-4000-8000-0000000f3e01'))),
  0, 'the same source row proposes nothing twice');
SELECT throws_ok($$
  SELECT public.create_topic_status_proposals('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01',
    jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'One-step'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'next', 'source', 'quiz')))
$$, 'P0001', 'INVALID_PROPOSAL', 'Next is never proposed');
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'One-step'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'taught', 'source', 'quiz',
    'source_id', '00000000-0000-4000-8000-0000000f3e01', 'proposal_ids', jsonb_build_array((SELECT id FROM public.topic_status_proposals LIMIT 1)))));
SELECT results_eq($$
  SELECT state, decided_by::text FROM public.topic_status_proposals
$$, $$ VALUES ('accepted'::text, '00000000-0000-4000-8000-0000000f3b01'::text) $$, 'accepting closes the proposal with the person who accepted it');
SELECT results_eq($$
  SELECT source, old_status, new_status FROM public.topic_status_events WHERE topic_title = 'One-step' AND student_id = '00000000-0000-4000-8000-0000000f3b11' ORDER BY changed_at DESC, id LIMIT 1
$$, $$ VALUES ('quiz'::text, 'none'::text, 'taught'::text) $$, 'the history names the source');

-- An older proposal for the same topic and student is withdrawn when the newer one is accepted.
INSERT INTO public.topic_status_proposals (id, school_id, course_id, topic_id, student_id, proposed_status, source, created_at) VALUES
  ('00000000-0000-4000-8000-0000000f3e11', '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', (SELECT id FROM cp_t WHERE title = 'Order of operations'), '00000000-0000-4000-8000-0000000f3b11', 'taught', 'lesson_summary', now() - interval '3 days'),
  ('00000000-0000-4000-8000-0000000f3e12', '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', (SELECT id FROM cp_t WHERE title = 'Order of operations'), '00000000-0000-4000-8000-0000000f3b11', 'knows_it', 'quiz', now() - interval '1 day');
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'Order of operations'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'knows_it', 'source', 'quiz',
    'proposal_ids', jsonb_build_array('00000000-0000-4000-8000-0000000f3e12'), 'withdraw_ids', jsonb_build_array('00000000-0000-4000-8000-0000000f3e11'))));
SELECT results_eq($$
  SELECT id::text, state FROM public.topic_status_proposals WHERE id IN ('00000000-0000-4000-8000-0000000f3e11', '00000000-0000-4000-8000-0000000f3e12') ORDER BY id
$$, $$ VALUES ('00000000-0000-4000-8000-0000000f3e11'::text, 'withdrawn'::text), ('00000000-0000-4000-8000-0000000f3e12'::text, 'accepted'::text) $$, 'the newer proposal is accepted and the older one withdrawn');
SELECT is((SELECT status FROM public.topic_statuses WHERE topic_id = (SELECT id FROM cp_t WHERE title = 'Order of operations') AND student_id = '00000000-0000-4000-8000-0000000f3b11'), 'knows_it', 'one row, with the newer status');

-- A hand change to the same status as a proposal set still counts: it becomes the tutor's own choice.
SELECT is((public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM cp_t WHERE title = 'One-step'), 'student_id', '00000000-0000-4000-8000-0000000f3b11', 'status', 'taught', 'source', 'by_hand'))) ->> 'changed')::int, 1,
  'confirming a proposed status by hand is a change');
SELECT is((SELECT source FROM public.topic_statuses WHERE topic_id = (SELECT id FROM cp_t WHERE title = 'One-step') AND student_id = '00000000-0000-4000-8000-0000000f3b11'), 'by_hand', 'and the status is now the tutor''s own');

-- Expiry after 30 days leaves a Not reviewed note.
INSERT INTO public.topic_status_proposals (school_id, course_id, topic_id, student_id, proposed_status, source, created_at) VALUES
  ('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', (SELECT id FROM cp_t WHERE title = 'Both sides'), '00000000-0000-4000-8000-0000000f3b11', 'knows_it', 'homework', now() - interval '31 days'),
  ('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', (SELECT id FROM cp_t WHERE title = 'Powers'), '00000000-0000-4000-8000-0000000f3b11', 'taught', 'homework', now() - interval '29 days');
SELECT is(public.expire_topic_status_proposals('00000000-0000-4000-8000-0000000f3a02', '00000000-0000-4000-8000-0000000f3d01'), 0, 'another account expires nothing here');
SELECT is(public.expire_topic_status_proposals('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01'), 1, 'only the proposal older than 30 days expires');
SELECT is((SELECT count(*)::int FROM public.topic_status_proposals WHERE state = 'pending'), 1, 'the newer one still waits');
SELECT results_eq($$
  SELECT event_type, old_status, new_status, source FROM public.topic_status_events WHERE topic_title = 'Both sides' AND event_type = 'not_reviewed'
$$, $$ VALUES ('not_reviewed'::text, 'none'::text, 'none'::text, 'homework'::text) $$, 'the history says it was not reviewed');
SELECT is(public.expire_topic_status_proposals('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01'), 0, 'expiring twice drops nothing more');

-- Stats and the setup count.
SELECT results_eq($$
  SELECT (e ->> 'modules')::int, (e ->> 'topics')::int, (e ->> 'objectives')::int, jsonb_array_length(e -> 'students')
  FROM jsonb_array_elements(public.course_plan_stats('00000000-0000-4000-8000-0000000f3a01', ARRAY['00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3d02']::uuid[])) e
  WHERE e ->> 'course_id' = '00000000-0000-4000-8000-0000000f3d01'
$$, $$ VALUES (2, 5, 4, 2) $$, 'stats count modules, topics, objectives and enrolled students');
SELECT results_eq($$
  SELECT s ->> 'student_id', (s ->> 'covered')::int
  FROM jsonb_array_elements(public.course_plan_stats('00000000-0000-4000-8000-0000000f3a01', ARRAY['00000000-0000-4000-8000-0000000f3d01']::uuid[]) -> 0 -> 'students') s ORDER BY 1
$$, $$ VALUES ('00000000-0000-4000-8000-0000000f3b10'::text, 1), ('00000000-0000-4000-8000-0000000f3b11'::text, 3) $$,
  'covered counts Taught and Knows it, not Next, Needs work or none');
SELECT is(jsonb_array_length(public.course_plan_stats('00000000-0000-4000-8000-0000000f3a02', ARRAY['00000000-0000-4000-8000-0000000f3d01']::uuid[])), 0, 'stats never read another account');
SELECT is(public.count_courses_with_active_plan('00000000-0000-4000-8000-0000000f3a01'), 1, 'one course has an Active plan with a topic (the blank plan and the sample do not count)');
SELECT public.create_course_plan('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d03', '00000000-0000-4000-8000-0000000f3b01', 'active', '[{"title": "Sample", "topics": [{"title": "Sample topic", "seed_key": "m1t1"}]}]'::jsonb, NULL);
SELECT is(public.count_courses_with_active_plan('00000000-0000-4000-8000-0000000f3a01'), 1, 'the sample course never counts');
SELECT public.plan_insert_nodes('00000000-0000-4000-8000-0000000f3a01', 'module', (SELECT id FROM public.course_plans WHERE course_id = '00000000-0000-4000-8000-0000000f3d02'), NULL, '[{"title": "Cells", "topics": [{"title": "Organelles"}]}]'::jsonb);
SELECT is(public.count_courses_with_active_plan('00000000-0000-4000-8000-0000000f3a01'), 2, 'a plan counts once it has a topic, and a draft with topics does not');
SELECT throws_ok($$
  SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', '00000000-0000-4000-8000-0000000f3b01',
    jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM public.plan_topics WHERE title = 'Organelles'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'taught', 'source', 'by_hand')))
$$, 'P0001', 'TOPIC_NOT_FOUND', 'a topic of another course of the same account is refused');
SELECT is(public.count_courses_with_active_plan('00000000-0000-4000-8000-0000000f3a02'), 1, 'another account counts only its own plans');

-- Erasure: only the student, only in that account.
INSERT INTO public.topic_statuses (topic_id, student_id, school_id, course_id, status, source) VALUES
  ((SELECT id FROM cp_t WHERE title = 'Powers'), '00000000-0000-4000-8000-0000000f3b11', '00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3d01', 'taught', 'by_hand')
ON CONFLICT (topic_id, student_id) DO NOTHING;
SELECT public.apply_topic_status_changes('00000000-0000-4000-8000-0000000f3a02', '00000000-0000-4000-8000-0000000f3d04', '00000000-0000-4000-8000-0000000f3b02',
  jsonb_build_array(jsonb_build_object('topic_id', (SELECT id FROM public.plan_topics WHERE title = 'Elements'), 'student_id', '00000000-0000-4000-8000-0000000f3b10', 'status', 'knows_it', 'source', 'by_hand')));
SELECT is((public.erase_student_course_data('00000000-0000-4000-8000-0000000f3a01', '00000000-0000-4000-8000-0000000f3b10') ->> 'topic_statuses')::int, 5, 'the erase removes the student''s statuses in this account');
SELECT is((SELECT count(*)::int FROM public.topic_statuses WHERE student_id = '00000000-0000-4000-8000-0000000f3b10' AND school_id = '00000000-0000-4000-8000-0000000f3a01'), 0, 'none are left');
SELECT is((SELECT count(*)::int FROM public.topic_status_events WHERE student_id = '00000000-0000-4000-8000-0000000f3b10' AND school_id = '00000000-0000-4000-8000-0000000f3a01'), 0, 'nor any history');
SELECT is((SELECT count(*)::int FROM public.topic_statuses WHERE student_id = '00000000-0000-4000-8000-0000000f3b10' AND school_id = '00000000-0000-4000-8000-0000000f3a02'), 1, 'the same person''s progress in another account stays');
SELECT is((SELECT count(*)::int FROM public.topic_statuses WHERE student_id = '00000000-0000-4000-8000-0000000f3b11'), 3, 'another student is untouched');

-- Every insert, move and remove above left unique places (checked at commit, so check now).
SELECT lives_ok($$ SET CONSTRAINTS ALL IMMEDIATE $$, 'positions and Next places are unique after all the moves');
SELECT throws_ok($$
  INSERT INTO public.plan_modules (school_id, plan_id, title, position) VALUES ('00000000-0000-4000-8000-0000000f3a01', (SELECT id FROM cp_plan), 'Twin', 1)
$$, '23505', NULL, 'two modules cannot share a place');
SET CONSTRAINTS ALL DEFERRED;

-- Deleting the profile row cannot leave progress behind.
DELETE FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f3b10';
SELECT is((SELECT count(*)::int FROM public.topic_statuses WHERE student_id = '00000000-0000-4000-8000-0000000f3b10'), 0, 'a deleted profile takes its statuses with it');

-- Deleting a course takes its plan, statuses, history and proposals.
DELETE FROM public.courses WHERE id = '00000000-0000-4000-8000-0000000f3d01';
SELECT is((SELECT count(*)::int FROM public.course_plans WHERE course_id = '00000000-0000-4000-8000-0000000f3d01')
  + (SELECT count(*)::int FROM public.plan_topics WHERE course_id = '00000000-0000-4000-8000-0000000f3d01')
  + (SELECT count(*)::int FROM public.topic_statuses WHERE course_id = '00000000-0000-4000-8000-0000000f3d01')
  + (SELECT count(*)::int FROM public.topic_status_events WHERE course_id = '00000000-0000-4000-8000-0000000f3d01')
  + (SELECT count(*)::int FROM public.topic_status_proposals WHERE course_id = '00000000-0000-4000-8000-0000000f3d01'), 0, 'deleting the course deletes everything under it');

SELECT * FROM finish();
ROLLBACK;
