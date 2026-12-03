-- Kavi AI tables, tenant composite FKs, DB privacy invariant, notifications check,
-- and STU-11 student erasure (20261219090000_kavi_tables_and_recap_fold.sql).
-- Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(14);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000fb001', 'Kavi School A', 'kavi-a', 'centre'),
  ('00000000-0000-4000-8000-0000000fb002', 'Kavi School B', 'kavi-b', 'centre');

INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000fb101', '00000000-0000-4000-8000-0000000fb201', '00000000-0000-4000-8000-0000000fb001', 'admin',   'KV-ADA', 'Ada', 'Admin',   'kv-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000fb110', '00000000-0000-4000-8000-0000000fb210', '00000000-0000-4000-8000-0000000fb001', 'student', 'KV-SAM', 'Sam', 'Student', 'kv-sam@example.invalid');

-- 1. Privileges: locked down to service_role only.
SELECT ok(
  NOT has_table_privilege('anon', 'public.account_kavi_settings', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.kavi_requests', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.kavi_drafts', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.kavi_feedback', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.lesson_transcripts', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.kavi_usage', 'SELECT')
  AND has_table_privilege('service_role', 'public.kavi_requests', 'INSERT'),
  'all six Kavi tables are service_role only');

-- 2. RLS enabled on all 6 tables.
SELECT ok(
  (SELECT count(*) = 6 FROM pg_class c
   JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relname IN ('account_kavi_settings','kavi_requests','lesson_transcripts','kavi_drafts','kavi_feedback','kavi_usage')
     AND c.relrowsecurity),
  'RLS is enabled on all six Kavi tables');

-- 3. Account Kavi settings defaults & check constraints.
SELECT lives_ok($$
  INSERT INTO public.account_kavi_settings (school_id)
  VALUES ('00000000-0000-4000-8000-0000000fb001')
$$, 'account_kavi_settings accepts defaults');

SELECT throws_ok($$
  UPDATE public.account_kavi_settings
  SET writing_style = 'invalid_style'
  WHERE school_id = '00000000-0000-4000-8000-0000000fb001'
$$, '23514', NULL, 'account_kavi_settings rejects invalid writing_style');

-- 4. DB-enforced privacy invariant on kavi_requests (DM-25).
SELECT throws_ok($$
  INSERT INTO public.kavi_requests (
    school_id, requested_by, feature, route_kind, read_lesson_notes,
    template_id, template_version, provider, model,
    related_type, related_id, status, price_table_date
  ) VALUES (
    '00000000-0000-4000-8000-0000000fb001', '00000000-0000-4000-8000-0000000fb101',
    'lesson_plan', 'stream', true,
    'lesson_plan', 1, 'fake', 'claude-haiku-5-5',
    'lesson', gen_random_uuid(), 'succeeded', CURRENT_DATE
  )
$$, '23514', NULL, 'read_lesson_notes=true is rejected for non-summary_from_notes features');

SELECT throws_ok($$
  INSERT INTO public.kavi_requests (
    school_id, requested_by, feature, route_kind, read_lesson_notes,
    template_id, template_version, provider, model,
    related_type, related_id, status, price_table_date
  ) VALUES (
    '00000000-0000-4000-8000-0000000fb001', '00000000-0000-4000-8000-0000000fb101',
    'summary_from_notes', 'job', true,
    'summary_from_notes', 1, 'fake', 'claude-haiku-5-5',
    'lesson', gen_random_uuid(), 'succeeded', CURRENT_DATE
  )
$$, '23514', NULL, 'read_lesson_notes=true is rejected for non-stream route_kind');

SELECT lives_ok($$
  INSERT INTO public.kavi_requests (
    id, school_id, requested_by, feature, route_kind, read_lesson_notes,
    template_id, template_version, provider, model,
    related_type, related_id, status, price_table_date
  ) VALUES (
    '00000000-0000-4000-8000-0000000fb301',
    '00000000-0000-4000-8000-0000000fb001', '00000000-0000-4000-8000-0000000fb101',
    'summary_from_notes', 'stream', true,
    'summary_from_notes', 1, 'fake', 'claude-haiku-5-5',
    'lesson', '00000000-0000-4000-8000-0000000fb401', 'succeeded', CURRENT_DATE
  )
$$, 'read_lesson_notes=true is allowed only for summary_from_notes over stream');

-- 5. Cross-tenant composite FK rejection on kavi_drafts.
SELECT throws_ok($$
  INSERT INTO public.kavi_drafts (
    school_id, request_id, feature, related_type, related_id, output
  ) VALUES (
    '00000000-0000-4000-8000-0000000fb002',
    '00000000-0000-4000-8000-0000000fb301',
    'summary_from_notes', 'lesson', '00000000-0000-4000-8000-0000000fb401', '{}'::jsonb
  )
$$, '23503', NULL, 'kavi_drafts rejects cross-tenant request_id');

SELECT lives_ok($$
  INSERT INTO public.kavi_drafts (
    id, school_id, request_id, feature, related_type, related_id, output
  ) VALUES (
    '00000000-0000-4000-8000-0000000fb302',
    '00000000-0000-4000-8000-0000000fb001',
    '00000000-0000-4000-8000-0000000fb301',
    'summary_from_notes', 'lesson', '00000000-0000-4000-8000-0000000fb401', '{"ok":true}'::jsonb
  )
$$, 'kavi_drafts accepts same-tenant request_id');

-- 6. Feedback XOR check & cross-tenant draft_id rejection.
SELECT throws_ok($$
  INSERT INTO public.kavi_feedback (
    school_id, draft_id, rule_card_key, feature, template_id, template_version, person_id, rating
  ) VALUES (
    '00000000-0000-4000-8000-0000000fb001',
    '00000000-0000-4000-8000-0000000fb302', 'rule:key',
    'suggestion_cards', 'rule_card', 1, '00000000-0000-4000-8000-0000000fb101', 'up'
  )
$$, '23514', NULL, 'kavi_feedback enforces XOR between draft_id and rule_card_key');

SELECT throws_ok($$
  INSERT INTO public.kavi_feedback (
    school_id, draft_id, feature, template_id, template_version, person_id, rating
  ) VALUES (
    '00000000-0000-4000-8000-0000000fb002',
    '00000000-0000-4000-8000-0000000fb302',
    'summary_from_notes', 'summary_from_notes', 1, '00000000-0000-4000-8000-0000000fb101', 'up'
  )
$$, '23503', NULL, 'kavi_feedback rejects cross-tenant draft_id');

-- 7. NTF-305 kavi_draft_ready allowed in notifications & push_deliveries.
SELECT lives_ok($$
  INSERT INTO public.notifications (user_id, school_id, type, title, body)
  VALUES ('00000000-0000-4000-8000-0000000fb101', '00000000-0000-4000-8000-0000000fb001', 'kavi_draft_ready', 'Kavi draft ready', 'Review it')
$$, 'notifications accepts kavi_draft_ready');

-- 8. Additive columns on lesson_summaries and plan_modules exist.
SELECT ok(
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'lesson_summaries' AND column_name = 'earlier_summary')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'lesson_summaries' AND column_name = 'kavi_draft_used')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'plan_modules' AND column_name = 'why_this_order')
  AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'plan_modules' AND column_name = 'is_edited'),
  'additive Kavi columns exist on lesson_summaries and plan_modules');

-- 9. Student erasure removes student-scoped kavi_drafts.
INSERT INTO public.kavi_drafts (
  school_id, request_id, feature, related_type, related_id, output
) VALUES (
  '00000000-0000-4000-8000-0000000fb001',
  '00000000-0000-4000-8000-0000000fb301',
  'ask_kavi', 'student', '00000000-0000-4000-8000-0000000fb110', '{"answer":"test"}'::jsonb
);
SELECT public.erase_student_lesson_data('00000000-0000-4000-8000-0000000fb001', '00000000-0000-4000-8000-0000000fb110');
SELECT results_eq(
  $$ SELECT count(*)::int FROM public.kavi_drafts WHERE school_id = '00000000-0000-4000-8000-0000000fb001' AND related_type = 'student' AND related_id = '00000000-0000-4000-8000-0000000fb110' $$,
  $$ VALUES (0) $$,
  'erase_student_lesson_data purges student-scoped kavi_drafts');

SELECT * FROM finish();
ROLLBACK;
