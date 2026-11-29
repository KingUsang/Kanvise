-- Delete a student's data from one account without touching another account
-- (20261205090000_erase_student_data_scoped.sql, 06 STU-11). Runs with
-- `supabase test db` in CI.
--
-- People (every one has a sign-in), accounts A, B and C:
--   P  home A, active learner in A and B    kept: still in B
--   R  home A, learner in A, B ended        cleared: nothing else depends on the profile
--   Q  home A, learner in A only            cleared
--   S  home A, learner in A, paused in B    kept: paused still counts
--   T  home B, learner in A and B           kept, profile untouched (home is B)
--   U  no home, paused learner in A only    found through the membership
BEGIN;

SELECT plan(71);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f5a01', 'Scope agency A', 'es-agency-a', 'centre'),
  ('00000000-0000-4000-8000-0000000f5a02', 'Scope agency B', 'es-agency-b', 'centre'),
  ('00000000-0000-4000-8000-0000000f5a03', 'Scope agency C', 'es-agency-c', 'centre');

INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, phone, timezone, profile_photo_key, profile_photo_url, bio) VALUES
  ('00000000-0000-4000-8000-0000000f5a10', NULL, '00000000-0000-4000-8000-0000000f5a01', 'admin', 'ES-ADM-A', 'Ada', 'Admin', 'es-admin-a@example.invalid', NULL, NULL, NULL, NULL, NULL),
  ('00000000-0000-4000-8000-0000000f5a11', NULL, '00000000-0000-4000-8000-0000000f5a02', 'admin', 'ES-ADM-B', 'Bea', 'Boss', 'es-admin-b@example.invalid', NULL, NULL, NULL, NULL, NULL),
  ('00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5c01', '00000000-0000-4000-8000-0000000f5a01', 'student', 'ES-P', 'Pia', 'Prior', 'es-p@example.invalid', '+2348010000001', 'Africa/Lagos', 'photos/es-p.png', 'https://files.invalid/es-p.png', 'Pia bio'),
  ('00000000-0000-4000-8000-0000000f5b02', '00000000-0000-4000-8000-0000000f5c02', '00000000-0000-4000-8000-0000000f5a01', 'student', 'ES-R', 'Rae', 'Reed', 'es-r@example.invalid', '+2348010000002', 'Africa/Lagos', 'photos/es-r.png', 'https://files.invalid/es-r.png', 'Rae bio'),
  ('00000000-0000-4000-8000-0000000f5b03', '00000000-0000-4000-8000-0000000f5c03', '00000000-0000-4000-8000-0000000f5a01', 'student', 'ES-Q', 'Quin', 'Quill', 'es-q@example.invalid', '+2348010000003', 'Africa/Lagos', NULL, NULL, NULL),
  ('00000000-0000-4000-8000-0000000f5b04', '00000000-0000-4000-8000-0000000f5c04', '00000000-0000-4000-8000-0000000f5a01', 'student', 'ES-S', 'Sol', 'Stone', 'es-s@example.invalid', '+2348010000004', 'Africa/Lagos', NULL, NULL, NULL),
  ('00000000-0000-4000-8000-0000000f5b05', '00000000-0000-4000-8000-0000000f5c05', '00000000-0000-4000-8000-0000000f5a02', 'student', 'ES-T', 'Tia', 'Teal', 'es-t@example.invalid', '+2348010000005', 'Europe/London', NULL, NULL, NULL),
  ('00000000-0000-4000-8000-0000000f5b06', '00000000-0000-4000-8000-0000000f5c06', NULL, 'student', 'ES-U', 'Uma', 'Usher', 'es-u@example.invalid', NULL, NULL, NULL, NULL, NULL);

INSERT INTO public.programmes (id, school_id, name, slug, created_by) VALUES
  ('00000000-0000-4000-8000-0000000f5d01', '00000000-0000-4000-8000-0000000f5a01', 'Programme A', 'es-prog-a', '00000000-0000-4000-8000-0000000f5a10'),
  ('00000000-0000-4000-8000-0000000f5d02', '00000000-0000-4000-8000-0000000f5a02', 'Programme B', 'es-prog-b', '00000000-0000-4000-8000-0000000f5a11');

-- One mock offer and one attendance window in each of A and B. These are the
-- parents that carry school_id for the two tables that have none of their own.
INSERT INTO public.mock_exams (id, school_id, tutor_id, title, audience_scope) VALUES
  ('00000000-0000-4000-8000-0000000f5e01', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', 'Mock A', 'school'),
  ('00000000-0000-4000-8000-0000000f5e02', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5a11', 'Mock B', 'school');
INSERT INTO public.mock_exam_versions (id, school_id, mock_exam_id, version_number, published_by) VALUES
  ('00000000-0000-4000-8000-0000000f5e11', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5e01', 1, '00000000-0000-4000-8000-0000000f5a10'),
  ('00000000-0000-4000-8000-0000000f5e12', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5e02', 1, '00000000-0000-4000-8000-0000000f5a11');
INSERT INTO public.mock_access_offers (id, school_id, created_by, mock_exam_id, mock_exam_version_id, slug, audience_scope, access_mode) VALUES
  ('00000000-0000-4000-8000-0000000f5e21', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', '00000000-0000-4000-8000-0000000f5e01', '00000000-0000-4000-8000-0000000f5e11', 'es-offer-a', 'selected_students', 'included'),
  ('00000000-0000-4000-8000-0000000f5e22', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5a11', '00000000-0000-4000-8000-0000000f5e02', '00000000-0000-4000-8000-0000000f5e12', 'es-offer-b', 'selected_students', 'included');
INSERT INTO public.telegram_chats (school_id, telegram_chat_id, chat_type, connected_by) VALUES
  ('00000000-0000-4000-8000-0000000f5a01', -1009001, 'group', '00000000-0000-4000-8000-0000000f5a10'),
  ('00000000-0000-4000-8000-0000000f5a02', -1009002, 'group', '00000000-0000-4000-8000-0000000f5a11');
INSERT INTO public.live_classes (id, school_id, tutor_id, title, scheduled_at, duration_minutes, created_by, access_mode) VALUES
  ('00000000-0000-4000-8000-0000000f5f01', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', 'Lesson A', now() + interval '1 day', 60, '00000000-0000-4000-8000-0000000f5a10', 'anyone_with_link'),
  ('00000000-0000-4000-8000-0000000f5f02', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5a11', 'Lesson B', now() + interval '1 day', 60, '00000000-0000-4000-8000-0000000f5a11', 'anyone_with_link');
INSERT INTO public.telegram_attendance_windows (id, school_id, live_class_id, telegram_chat_id, opened_by, closes_at) VALUES
  ('00000000-0000-4000-8000-0000000f5f11', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5f01', -1009001, '00000000-0000-4000-8000-0000000f5a10', now() + interval '2 days'),
  ('00000000-0000-4000-8000-0000000f5f12', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5f02', -1009002, '00000000-0000-4000-8000-0000000f5a11', now() + interval '2 days');

-- Which person sits in which account, with that account's own parent rows.
CREATE TEMP TABLE pairs (n int, pid uuid, sid uuid, admin_id uuid, programme_id uuid, offer_id uuid, window_id uuid);
INSERT INTO pairs VALUES
  (1,  '00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', '00000000-0000-4000-8000-0000000f5d01', '00000000-0000-4000-8000-0000000f5e21', '00000000-0000-4000-8000-0000000f5f11'),
  (2,  '00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5a11', '00000000-0000-4000-8000-0000000f5d02', '00000000-0000-4000-8000-0000000f5e22', '00000000-0000-4000-8000-0000000f5f12'),
  (3,  '00000000-0000-4000-8000-0000000f5b02', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', '00000000-0000-4000-8000-0000000f5d01', '00000000-0000-4000-8000-0000000f5e21', '00000000-0000-4000-8000-0000000f5f11'),
  (4,  '00000000-0000-4000-8000-0000000f5b02', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5a11', '00000000-0000-4000-8000-0000000f5d02', '00000000-0000-4000-8000-0000000f5e22', '00000000-0000-4000-8000-0000000f5f12'),
  (5,  '00000000-0000-4000-8000-0000000f5b03', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', '00000000-0000-4000-8000-0000000f5d01', '00000000-0000-4000-8000-0000000f5e21', '00000000-0000-4000-8000-0000000f5f11'),
  (6,  '00000000-0000-4000-8000-0000000f5b04', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', '00000000-0000-4000-8000-0000000f5d01', '00000000-0000-4000-8000-0000000f5e21', '00000000-0000-4000-8000-0000000f5f11'),
  (7,  '00000000-0000-4000-8000-0000000f5b04', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5a11', '00000000-0000-4000-8000-0000000f5d02', '00000000-0000-4000-8000-0000000f5e22', '00000000-0000-4000-8000-0000000f5f12'),
  (8,  '00000000-0000-4000-8000-0000000f5b05', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', '00000000-0000-4000-8000-0000000f5d01', '00000000-0000-4000-8000-0000000f5e21', '00000000-0000-4000-8000-0000000f5f11'),
  (9,  '00000000-0000-4000-8000-0000000f5b05', '00000000-0000-4000-8000-0000000f5a02', '00000000-0000-4000-8000-0000000f5a11', '00000000-0000-4000-8000-0000000f5d02', '00000000-0000-4000-8000-0000000f5e22', '00000000-0000-4000-8000-0000000f5f12'),
  (10, '00000000-0000-4000-8000-0000000f5b06', '00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', '00000000-0000-4000-8000-0000000f5d01', '00000000-0000-4000-8000-0000000f5e21', '00000000-0000-4000-8000-0000000f5f11');

-- Memberships. The centre membership sync creates the learner rows.
INSERT INTO public.student_centre_memberships (student_id, school_id, source)
SELECT pid, sid, 'manual' FROM pairs;
-- Rows in every table the fixtures can fill, for every pair.
INSERT INTO public.student_notes (school_id, student_id, author_id, body)
SELECT sid, pid, admin_id, 'note ' || n FROM pairs;
INSERT INTO public.student_details (school_id, student_id, goal)
SELECT sid, pid, 'goal ' || n FROM pairs;
INSERT INTO public.notifications (school_id, user_id, type, title, body)
SELECT sid, pid, 'enrolment_confirmed', 'title ' || n, 'body ' || n FROM pairs;
INSERT INTO public.enrolments (school_id, student_id, programme_id, source)
SELECT sid, pid, programme_id, 'admin_import' FROM pairs;
INSERT INTO public.pending_student_enrolments (school_id, student_profile_id, programme_id)
SELECT sid, pid, programme_id FROM pairs;
INSERT INTO public.push_subscriptions (user_id, school_id, endpoint, p256dh, auth)
SELECT pid, sid, 'https://push.example.invalid/' || n, 'p256dh', 'auth' FROM pairs;
INSERT INTO public.telegram_identities (school_id, user_id, telegram_user_id, private_chat_id)
SELECT sid, pid, 7000 + n, 8000 + n FROM pairs;
INSERT INTO public.account_invitations (school_id, invited_by, role, email, token_hash, expires_at, student_profile_id, status)
SELECT sid, admin_id, 'student', 'es-invite-' || n || '@example.invalid', 'es-hash-' || n, now() + interval '7 days', pid, 'accepted' FROM pairs;
INSERT INTO public.mock_access_offer_students (offer_id, student_id)
SELECT offer_id, pid FROM pairs;
INSERT INTO public.telegram_attendance_checkins (attendance_window_id, student_id, telegram_user_id)
SELECT window_id, pid, 7000 + n FROM pairs;
-- One avatar per person (UNIQUE (user_id)); its school_id is only where it was last saved.
INSERT INTO public.avatar_configs (user_id, school_id, skin_tone, face_shape, hair_style, hair_colour)
SELECT DISTINCT ON (pid) pid, sid, 'tone', 'round', 'short', 'black' FROM pairs ORDER BY pid, n;

-- Set the states each case needs once everything is filled. Doing it earlier
-- did not hold: the memberships were active again after the inserts above.
UPDATE public.account_memberships SET status = 'revoked', revoked_at = now()
WHERE person_id = '00000000-0000-4000-8000-0000000f5b02' AND school_id = '00000000-0000-4000-8000-0000000f5a02';
UPDATE public.account_memberships SET status = 'suspended', revoked_at = now()
WHERE (person_id = '00000000-0000-4000-8000-0000000f5b04' AND school_id = '00000000-0000-4000-8000-0000000f5a02')
   OR (person_id = '00000000-0000-4000-8000-0000000f5b06' AND school_id = '00000000-0000-4000-8000-0000000f5a01');

-- What one person holds in one account, per table. The two tables without a
-- school_id are counted through their parent.
CREATE FUNCTION pg_temp.person_rows(p uuid, s uuid) RETURNS TABLE(t text, n bigint) LANGUAGE sql AS $$
  SELECT 'student_notes', count(*) FROM public.student_notes WHERE student_id = p AND school_id = s
  UNION ALL SELECT 'student_details', count(*) FROM public.student_details WHERE student_id = p AND school_id = s
  UNION ALL SELECT 'notifications', count(*) FROM public.notifications WHERE user_id = p AND school_id = s
  UNION ALL SELECT 'enrolments', count(*) FROM public.enrolments WHERE student_id = p AND school_id = s
  UNION ALL SELECT 'pending_student_enrolments', count(*) FROM public.pending_student_enrolments WHERE student_profile_id = p AND school_id = s
  UNION ALL SELECT 'push_subscriptions', count(*) FROM public.push_subscriptions WHERE user_id = p AND school_id = s
  UNION ALL SELECT 'telegram_identities', count(*) FROM public.telegram_identities WHERE user_id = p AND school_id = s
  UNION ALL SELECT 'account_invitations', count(*) FROM public.account_invitations WHERE student_profile_id = p AND school_id = s
  UNION ALL SELECT 'mock_access_offer_students', count(*) FROM public.mock_access_offer_students AS x
    JOIN public.mock_access_offers AS o ON o.id = x.offer_id WHERE x.student_id = p AND o.school_id = s
  UNION ALL SELECT 'telegram_attendance_checkins', count(*) FROM public.telegram_attendance_checkins AS x
    JOIN public.telegram_attendance_windows AS w ON w.id = x.attendance_window_id WHERE x.student_id = p AND w.school_id = s
$$;

SELECT is((SELECT count(*)::int FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a01') WHERE n = 1), 10, 'fixture: the person holds a row in every table in account A');
SELECT is((SELECT count(*)::int FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a02') WHERE n = 1), 10, 'fixture: the person holds a row in every table in account B');
SELECT is((SELECT count(*)::int FROM public.account_memberships WHERE person_id IN (SELECT pid FROM pairs) AND role = 'learner'), 10, 'fixture: one learner membership per pair');

-- Snapshot of what the second account holds, taken before anything is erased.
CREATE TEMP TABLE b_before AS
SELECT x.pid, r.t, r.n
FROM (VALUES ('00000000-0000-4000-8000-0000000f5b01'::uuid), ('00000000-0000-4000-8000-0000000f5b02'::uuid),
             ('00000000-0000-4000-8000-0000000f5b04'::uuid), ('00000000-0000-4000-8000-0000000f5b05'::uuid)) AS x(pid)
CROSS JOIN LATERAL pg_temp.person_rows(x.pid, '00000000-0000-4000-8000-0000000f5a02') AS r;
CREATE TEMP TABLE res (label text PRIMARY KEY, r jsonb);

-- ---------------------------------------------------------------------------
-- The function itself: no generic delete, an UNSCOPED_TABLE guard, service role only.
-- ---------------------------------------------------------------------------
SELECT ok(
  strpos(pg_get_functiondef('public.erase_student_data(uuid, uuid, uuid)'::regprocedure), $q$WHERE %I = $1'$q$) = 0,
  'the unscoped delete for tables without school_id is gone'
);
SELECT ok(
  strpos(pg_get_functiondef('public.erase_student_data(uuid, uuid, uuid)'::regprocedure), 'UNSCOPED_TABLE') > 0,
  'a listed table with no school_id and no parent scope raises UNSCOPED_TABLE'
);
-- Behavioural check of the guard, against the real function: a listed table
-- whose school_id is gone must stop the erasure. account_invitations is last in
-- the function's list, so by the time the guard fires every table before it
-- has already been deleted from. The column is renamed for the test only and
-- renamed back, and the whole file rolls back anyway.
ALTER TABLE public.account_invitations RENAME COLUMN school_id TO school_id_hidden;
SELECT throws_ok(
  $$ SELECT public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a10') $$,
  'P0001',
  'UNSCOPED_TABLE: account_invitations',
  'a listed table without school_id raises UNSCOPED_TABLE instead of deleting across accounts'
);
ALTER TABLE public.account_invitations RENAME COLUMN school_id_hidden TO school_id;
-- The raise must undo the deletes made before it. Fails if the guard returns
-- or is caught instead of raising: the earlier tables would then be empty.
SELECT is((SELECT count(*)::int FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a01') WHERE n = 1), 10, 'the refused erasure left every table of the person untouched, also those before the guard');
SELECT ok(
  strpos(pg_get_functiondef('public.erase_student_data(uuid, uuid, uuid)'::regprocedure), 'other_accounts') = 0,
  'the other_accounts block is gone'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.erase_student_data(uuid, uuid, uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.erase_student_data(uuid, uuid, uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.erase_student_data(uuid, uuid, uuid)', 'EXECUTE'),
  'only service_role can run the function'
);

-- ---------------------------------------------------------------------------
-- Not found: an admin of the account, someone who is not in this account.
-- ---------------------------------------------------------------------------
SELECT is((public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5a10', '00000000-0000-4000-8000-0000000f5a10') ->> 'found')::boolean, false, 'staff of the account are not found');
SELECT is((public.erase_student_data('00000000-0000-4000-8000-0000000f5a03', '00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a10') ->> 'found')::boolean, false, 'a student of other accounts is not found in a third account');
SELECT is((SELECT count(*)::int FROM public.student_notes WHERE student_id = '00000000-0000-4000-8000-0000000f5b01'), 2, 'a not-found call deletes nothing');

-- ---------------------------------------------------------------------------
-- P: in A and B, erased from A. Everything of A goes, everything of B stays.
-- ---------------------------------------------------------------------------
INSERT INTO res SELECT 'P', public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a10');
SELECT is((SELECT (r ->> 'found')::boolean FROM res WHERE label = 'P'), true, 'P: found');
SELECT is((SELECT r ? 'blocked' FROM res WHERE label = 'P'), false, 'P: the answer has no blocked key');
SELECT is((SELECT r ->> 'supabase_auth_id' IS NULL FROM res WHERE label = 'P'), true, 'P: no sign-in id comes back');
SELECT is((SELECT (r ->> 'remaining_school_id')::uuid FROM res WHERE label = 'P'), '00000000-0000-4000-8000-0000000f5a02'::uuid, 'P: the remaining account is B');
SELECT is((SELECT count(*)::int FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a01') WHERE n > 0), 0, 'P: every row of account A is gone, in every table');
SELECT results_eq(
  $$ SELECT t, n FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a02') ORDER BY t $$,
  $$ SELECT t, n FROM b_before WHERE pid = '00000000-0000-4000-8000-0000000f5b01' ORDER BY t $$,
  'P: every row of account B is still there, in every table');
SELECT is((SELECT count(*)::int FROM public.mock_access_offer_students WHERE offer_id = '00000000-0000-4000-8000-0000000f5e22' AND student_id = '00000000-0000-4000-8000-0000000f5b01'), 1, 'P: the offer row of account B is kept');
SELECT is((SELECT count(*)::int FROM public.telegram_attendance_checkins WHERE attendance_window_id = '00000000-0000-4000-8000-0000000f5f12' AND student_id = '00000000-0000-4000-8000-0000000f5b01'), 1, 'P: the attendance check-in of account B is kept');
SELECT is((SELECT count(*)::int FROM public.mock_access_offer_students WHERE offer_id = '00000000-0000-4000-8000-0000000f5e21' AND student_id = '00000000-0000-4000-8000-0000000f5b01'), 0, 'P: the offer row of account A is deleted');
SELECT is((SELECT count(*)::int FROM public.telegram_attendance_checkins WHERE attendance_window_id = '00000000-0000-4000-8000-0000000f5f11' AND student_id = '00000000-0000-4000-8000-0000000f5b01'), 0, 'P: the attendance check-in of account A is deleted');
SELECT results_eq(
  $$ SELECT first_name, last_name, email, phone, timezone, bio, profile_photo_key, profile_photo_url, supabase_auth_id, school_id, onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f5b01' $$,
  $$ VALUES ('Pia'::text, 'Prior'::text, 'es-p@example.invalid'::text, '+2348010000001'::text, 'Africa/Lagos'::text, 'Pia bio'::text, 'photos/es-p.png'::text, 'https://files.invalid/es-p.png'::text, '00000000-0000-4000-8000-0000000f5c01'::uuid, NULL::uuid, 'active'::text) $$,
  'P: name, email, phone, timezone, photo and sign-in are unchanged, only the home pointer is cleared');
SELECT is((SELECT count(*)::int FROM public.avatar_configs WHERE user_id = '00000000-0000-4000-8000-0000000f5b01'), 1, 'P: the avatar is kept');
SELECT is((SELECT (r -> 'counts') ? 'avatar_configs' FROM res WHERE label = 'P'), false, 'P: the answer has no avatar count (it would differ from the cleared case)');
SELECT is((SELECT (r -> 'counts' ->> 'mock_access_offer_students')::int FROM res WHERE label = 'P'), 1, 'P: the answer counts only the offer row of A');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f5b01' AND school_id = '00000000-0000-4000-8000-0000000f5a01'), 'revoked', 'P: the membership in A ends');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f5b01' AND school_id = '00000000-0000-4000-8000-0000000f5a02'), 'active', 'P: the membership in B stays active');
SELECT is((SELECT status FROM public.student_centre_memberships WHERE student_id = '00000000-0000-4000-8000-0000000f5b01' AND school_id = '00000000-0000-4000-8000-0000000f5a01'), 'revoked', 'P: the centre membership in A ends');
SELECT is((SELECT status FROM public.student_centre_memberships WHERE student_id = '00000000-0000-4000-8000-0000000f5b01' AND school_id = '00000000-0000-4000-8000-0000000f5a02'), 'active', 'P: the centre membership in B stays active');
SELECT is((SELECT count(*)::int FROM public.mock_access_offers) + (SELECT count(*)::int FROM public.telegram_attendance_windows), 4, 'P: the offers and windows themselves are not touched');
SELECT is((public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5b01', '00000000-0000-4000-8000-0000000f5a10') ->> 'found')::boolean, false, 'P: after the erasure P is no longer a student of A');

-- ---------------------------------------------------------------------------
-- R: in A, B ended. Nothing else depends on the profile, so it is cleared
-- and the sign-in id comes back. B's rows are still not touched.
-- ---------------------------------------------------------------------------
INSERT INTO res SELECT 'R', public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5b02', '00000000-0000-4000-8000-0000000f5a10');
SELECT is((SELECT (r ->> 'found')::boolean FROM res WHERE label = 'R'), true, 'R: found');
SELECT is((SELECT r ->> 'supabase_auth_id' FROM res WHERE label = 'R'), '00000000-0000-4000-8000-0000000f5c02', 'R: the sign-in id comes back');
SELECT is((SELECT r ->> 'remaining_school_id' IS NULL FROM res WHERE label = 'R'), true, 'R: no remaining account');
SELECT is((SELECT count(*)::int FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b02', '00000000-0000-4000-8000-0000000f5a01') WHERE n > 0), 0, 'R: every row of account A is gone');
SELECT results_eq(
  $$ SELECT t, n FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b02', '00000000-0000-4000-8000-0000000f5a02') ORDER BY t $$,
  $$ SELECT t, n FROM b_before WHERE pid = '00000000-0000-4000-8000-0000000f5b02' ORDER BY t $$,
  'R: rows of the account whose membership ended are not touched either');
SELECT results_eq(
  $$ SELECT first_name, last_name, email, phone, timezone, bio, profile_photo_key, profile_photo_url, display_name, whatsapp_number, supabase_auth_id, school_id, onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f5b02' $$,
  $$ VALUES ('Deleted'::text, 'student'::text, 'deleted-00000000-0000-4000-8000-0000000f5b02@deleted.invalid'::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::text, NULL::uuid, NULL::uuid, 'not_invited'::text) $$,
  'R: the profile is blanked and detached, photo key included');
SELECT is((SELECT count(*)::int FROM public.avatar_configs WHERE user_id = '00000000-0000-4000-8000-0000000f5b02'), 0, 'R: the avatar is deleted with the profile');
SELECT is((SELECT (r -> 'counts') ? 'avatar_configs' FROM res WHERE label = 'R'), false, 'R: the answer has no avatar count either, although the avatar was deleted');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f5b02' AND school_id = '00000000-0000-4000-8000-0000000f5a01'), 'revoked', 'R: the membership in A ends');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f5b02' AND school_id = '00000000-0000-4000-8000-0000000f5a02'), 'revoked', 'R: the ended membership in B is left as it was');

-- ---------------------------------------------------------------------------
-- Q: in A only. Cleared. The answer has the same keys as for P.
-- ---------------------------------------------------------------------------
INSERT INTO res SELECT 'Q', public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5b03', '00000000-0000-4000-8000-0000000f5a10');
SELECT is((SELECT r ->> 'supabase_auth_id' FROM res WHERE label = 'Q'), '00000000-0000-4000-8000-0000000f5c03', 'Q: the sign-in id comes back');
SELECT is((SELECT count(*)::int FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b03', '00000000-0000-4000-8000-0000000f5a01') WHERE n > 0), 0, 'Q: every row of account A is gone');
SELECT is((SELECT first_name FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f5b03'), 'Deleted', 'Q: the profile is blanked');
SELECT is((SELECT ARRAY(SELECT jsonb_object_keys(r) ORDER BY 1) FROM res WHERE label = 'Q'), (SELECT ARRAY(SELECT jsonb_object_keys(r) ORDER BY 1) FROM res WHERE label = 'P'), 'the answer has the same keys whether or not the person has another account');
SELECT is((SELECT ARRAY(SELECT jsonb_object_keys(r -> 'counts') ORDER BY 1) FROM res WHERE label = 'Q'), (SELECT ARRAY(SELECT jsonb_object_keys(r -> 'counts') ORDER BY 1) FROM res WHERE label = 'P'), 'the counts have the same keys in both cases');
SELECT is((SELECT count(*)::int FROM jsonb_object_keys((SELECT r -> 'counts' FROM res WHERE label = 'P'))), 16, 'the counts hold the 16 account-scoped tables, not the shared avatar');
SELECT is((SELECT (r -> 'counts' ->> 'student_notes')::int FROM res WHERE label = 'Q'), (SELECT (r -> 'counts' ->> 'student_notes')::int FROM res WHERE label = 'P'), 'the counts for one note are the same in both cases');

-- ---------------------------------------------------------------------------
-- S: paused in B still counts as another account.
-- ---------------------------------------------------------------------------
INSERT INTO res SELECT 'S', public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5b04', '00000000-0000-4000-8000-0000000f5a10');
SELECT is((SELECT r ->> 'supabase_auth_id' IS NULL FROM res WHERE label = 'S'), true, 'S: no sign-in id comes back');
SELECT is((SELECT r ->> 'remaining_school_id' IS NULL FROM res WHERE label = 'S'), true, 'S: a paused membership is not a remaining account for the sign-in hint');
SELECT results_eq(
  $$ SELECT first_name, supabase_auth_id, school_id FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f5b04' $$,
  $$ VALUES ('Sol'::text, '00000000-0000-4000-8000-0000000f5c04'::uuid, NULL::uuid) $$,
  'S: the profile and sign-in stay');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f5b04' AND school_id = '00000000-0000-4000-8000-0000000f5a02'), 'suspended', 'S: the paused membership in B stays paused');
SELECT results_eq(
  $$ SELECT t, n FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b04', '00000000-0000-4000-8000-0000000f5a02') ORDER BY t $$,
  $$ SELECT t, n FROM b_before WHERE pid = '00000000-0000-4000-8000-0000000f5b04' ORDER BY t $$,
  'S: every row of account B is still there');

-- ---------------------------------------------------------------------------
-- T: home is B, learner in A too. Found through the membership. The profile
-- is not touched at all, not even the home pointer.
-- ---------------------------------------------------------------------------
INSERT INTO res SELECT 'T', public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5b05', '00000000-0000-4000-8000-0000000f5a10');
SELECT is((SELECT (r ->> 'found')::boolean FROM res WHERE label = 'T'), true, 'T: found through the learner membership');
SELECT results_eq(
  $$ SELECT first_name, last_name, email, phone, timezone, supabase_auth_id, school_id, onboarding_status FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f5b05' $$,
  $$ VALUES ('Tia'::text, 'Teal'::text, 'es-t@example.invalid'::text, '+2348010000005'::text, 'Europe/London'::text, '00000000-0000-4000-8000-0000000f5c05'::uuid, '00000000-0000-4000-8000-0000000f5a02'::uuid, 'active'::text) $$,
  'T: the profile is untouched, the home pointer still points at B');
SELECT is((SELECT (r ->> 'remaining_school_id')::uuid FROM res WHERE label = 'T'), '00000000-0000-4000-8000-0000000f5a02'::uuid, 'T: the remaining account is B');
SELECT is((SELECT count(*)::int FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b05', '00000000-0000-4000-8000-0000000f5a01') WHERE n > 0), 0, 'T: every row of account A is gone');
SELECT results_eq(
  $$ SELECT t, n FROM pg_temp.person_rows('00000000-0000-4000-8000-0000000f5b05', '00000000-0000-4000-8000-0000000f5a02') ORDER BY t $$,
  $$ SELECT t, n FROM b_before WHERE pid = '00000000-0000-4000-8000-0000000f5b05' ORDER BY t $$,
  'T: every row of account B is still there');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f5b05' AND school_id = '00000000-0000-4000-8000-0000000f5a01'), 'revoked', 'T: the membership in A ends');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f5b05' AND school_id = '00000000-0000-4000-8000-0000000f5a02'), 'active', 'T: the membership in B stays active');

-- ---------------------------------------------------------------------------
-- U: no home, paused learner in A only. Found through the membership, cleared.
-- ---------------------------------------------------------------------------
INSERT INTO res SELECT 'U', public.erase_student_data('00000000-0000-4000-8000-0000000f5a01', '00000000-0000-4000-8000-0000000f5b06', '00000000-0000-4000-8000-0000000f5a10');
SELECT is((SELECT (r ->> 'found')::boolean FROM res WHERE label = 'U'), true, 'U: a paused learner with no home is found');
SELECT is((SELECT r ->> 'supabase_auth_id' FROM res WHERE label = 'U'), '00000000-0000-4000-8000-0000000f5c06', 'U: nothing else depends on the profile, so the sign-in id comes back');
SELECT is((SELECT status FROM public.account_memberships WHERE person_id = '00000000-0000-4000-8000-0000000f5b06' AND school_id = '00000000-0000-4000-8000-0000000f5a01'), 'revoked', 'U: the paused membership ends');
SELECT is((SELECT first_name FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f5b06'), 'Deleted', 'U: the profile is blanked');

-- ---------------------------------------------------------------------------
-- Overall: nothing of account B was ever removed, one log line per erasure.
-- ---------------------------------------------------------------------------
SELECT is((SELECT count(*)::int FROM public.student_notes WHERE school_id = '00000000-0000-4000-8000-0000000f5a02'), 4, 'every note of account B is still there');
SELECT is((SELECT count(*)::int FROM public.mock_access_offer_students WHERE offer_id = '00000000-0000-4000-8000-0000000f5e22'), 4, 'every offer row of account B is still there');
SELECT is((SELECT count(*)::int FROM public.telegram_attendance_checkins WHERE attendance_window_id = '00000000-0000-4000-8000-0000000f5f12'), 4, 'every check-in of account B is still there');
SELECT is((SELECT count(*)::int FROM public.student_data_deletions WHERE school_id = '00000000-0000-4000-8000-0000000f5a01'), 6, 'one log line for each of the six erasures');
SELECT is((SELECT count(*)::int FROM public.student_data_deletions WHERE school_id = '00000000-0000-4000-8000-0000000f5a02'), 0, 'no log line for account B');
SELECT is((SELECT count(*)::int FROM public.student_data_deletions WHERE counts::text ~* '(Pia|Rae|Quin|Sol|Tia|Uma|example)'), 0, 'the log lines hold no student details');

SELECT * FROM finish();
ROLLBACK;
