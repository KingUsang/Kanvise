-- Delete a student's data anonymises this account's attendance on every delete
-- (20261205120000_erase_student_data_anonymise_attendance.sql, 06 STU-11,
-- PR #84 question 3 option B). Runs with `supabase test db` in CI.
--
-- Accounts A and B. People, every one with a sign-in:
--   P  home A, learner in A and B   kept profile (still in B)
--   Q  home A, learner in A only    cleared profile
--   O  home A, learner in A         never deleted, the control
BEGIN;

SELECT plan(26);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f6a01', 'Attendance agency A', 'ea-agency-a', 'centre'),
  ('00000000-0000-4000-8000-0000000f6a02', 'Attendance agency B', 'ea-agency-b', 'centre');

INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email, phone, timezone) VALUES
  ('00000000-0000-4000-8000-0000000f6a10', NULL, '00000000-0000-4000-8000-0000000f6a01', 'admin', 'EA-ADM-A', 'Ada', 'Admin', 'ea-admin-a@example.invalid', NULL, NULL),
  ('00000000-0000-4000-8000-0000000f6a11', NULL, '00000000-0000-4000-8000-0000000f6a02', 'admin', 'EA-ADM-B', 'Bea', 'Boss', 'ea-admin-b@example.invalid', NULL, NULL),
  ('00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6c01', '00000000-0000-4000-8000-0000000f6a01', 'student', 'EA-P', 'Pia', 'Prior', 'ea-p@example.invalid', '+2348010000011', 'Africa/Lagos'),
  ('00000000-0000-4000-8000-0000000f6b02', '00000000-0000-4000-8000-0000000f6c02', '00000000-0000-4000-8000-0000000f6a01', 'student', 'EA-Q', 'Quin', 'Quill', 'ea-q@example.invalid', '+2348010000012', 'Africa/Lagos'),
  ('00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6c03', '00000000-0000-4000-8000-0000000f6a01', 'student', 'EA-O', 'Olu', 'Okafor', 'ea-o@example.invalid', NULL, NULL);

INSERT INTO public.live_classes (id, school_id, tutor_id, title, scheduled_at, duration_minutes, created_by, access_mode) VALUES
  ('00000000-0000-4000-8000-0000000f6f01', '00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6a10', 'Lesson A1', now() - interval '3 days', 60, '00000000-0000-4000-8000-0000000f6a10', 'anyone_with_link'),
  ('00000000-0000-4000-8000-0000000f6f02', '00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6a10', 'Lesson A2', now() - interval '2 days', 60, '00000000-0000-4000-8000-0000000f6a10', 'anyone_with_link'),
  ('00000000-0000-4000-8000-0000000f6f03', '00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6a11', 'Lesson B1', now() - interval '3 days', 60, '00000000-0000-4000-8000-0000000f6a11', 'anyone_with_link');

INSERT INTO public.student_centre_memberships (student_id, school_id, source) VALUES
  ('00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6a01', 'manual'),
  ('00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6a02', 'manual'),
  ('00000000-0000-4000-8000-0000000f6b02', '00000000-0000-4000-8000-0000000f6a01', 'manual'),
  ('00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6a01', 'manual');

-- P attends both lessons of A and the lesson of B; Q and O attend lesson A1.
INSERT INTO public.lesson_presence (school_id, lesson_id, person_id, role, joined_at, left_at)
SELECT v.school_id, v.lesson_id, v.person_id, 'student', v.joined_at, v.left_at FROM (VALUES
  ('00000000-0000-4000-8000-0000000f6a01'::uuid, '00000000-0000-4000-8000-0000000f6f01'::uuid, '00000000-0000-4000-8000-0000000f6b01'::uuid, now() - interval '3 days', now() - interval '3 days' + interval '30 minutes', 1800),
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6f02', '00000000-0000-4000-8000-0000000f6b01', now() - interval '2 days', now() - interval '2 days' + interval '45 minutes', 2700),
  ('00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6f03', '00000000-0000-4000-8000-0000000f6b01', now() - interval '3 days', now() - interval '3 days' + interval '20 minutes', 1200),
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6f01', '00000000-0000-4000-8000-0000000f6b02', now() - interval '3 days', now() - interval '3 days' + interval '30 minutes', 1800),
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6f01', '00000000-0000-4000-8000-0000000f6b03', now() - interval '3 days', now() - interval '3 days' + interval '60 minutes', 3600)
) AS v(school_id, lesson_id, person_id, joined_at, left_at, secs);

SELECT has_column('public', 'lesson_presence', 'anonymised_at', 'lesson_presence has the anonymised marker');
SELECT hasnt_table('public', 'attendance_records', 'attendance_records is gone: lesson_presence is the one attendance record');
-- The time in the room is worked out from the times, as the old table stored it.
SELECT is((SELECT sum(duration_seconds)::int FROM public.lesson_presence WHERE school_id = '00000000-0000-4000-8000-0000000f6a01'), 9900, 'duration is worked out from joined and left');
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE anonymised_at IS NOT NULL), 0, 'fixture: nothing is anonymised before a delete');
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE school_id = '00000000-0000-4000-8000-0000000f6a01'), 4, 'fixture: four attendance rows in account A');

-- What account A could count before any delete: rows, seconds and distinct lesson-person pairs.
CREATE TEMP TABLE a_before AS
SELECT count(*) AS n, sum(duration_seconds) AS secs, count(DISTINCT (lesson_id, person_id)) AS pairs
FROM public.lesson_presence WHERE school_id = '00000000-0000-4000-8000-0000000f6a01';
CREATE TEMP TABLE res (label text PRIMARY KEY, r jsonb);

-- Delete P in A (P keeps the profile) and Q in A (Q's profile is cleared).
INSERT INTO res SELECT 'P', public.erase_student_data('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6a10');
INSERT INTO res SELECT 'Q', public.erase_student_data('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b02', '00000000-0000-4000-8000-0000000f6a10');

SELECT is((SELECT (r->>'found')::boolean FROM res WHERE label = 'P'), true, 'P was found and deleted');
SELECT is((SELECT (r->>'found')::boolean FROM res WHERE label = 'Q'), true, 'Q was found and deleted');

-- The two cases: one keeps the profile, the other clears it.
SELECT is((SELECT first_name FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f6b01'), 'Pia', 'P keeps the profile, the name is untouched');
SELECT is((SELECT first_name || ' ' || last_name FROM public.user_profiles WHERE id = '00000000-0000-4000-8000-0000000f6b02'), 'Deleted student', 'Q profile is cleared');

-- Account A's attendance for the deleted people is anonymised in both cases.
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE school_id = '00000000-0000-4000-8000-0000000f6a01' AND person_id = '00000000-0000-4000-8000-0000000f6b01' AND anonymised_at IS NOT NULL), 2, 'P: both of the rows of account A are anonymised');
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE school_id = '00000000-0000-4000-8000-0000000f6a01' AND person_id = '00000000-0000-4000-8000-0000000f6b02' AND anonymised_at IS NOT NULL), 1, 'Q: the row of account A is anonymised');

-- From account A the two deletes look the same: every row of a deleted person is marked.
SELECT is(
  (SELECT array_agg(DISTINCT anonymised_at IS NOT NULL)
   FROM public.lesson_presence
   WHERE school_id = '00000000-0000-4000-8000-0000000f6a01' AND person_id IN ('00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6b02')),
  ARRAY[true],
  'from account A, the kept profile and the cleared profile read the same'
);

-- Other accounts and other people are untouched.
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE school_id = '00000000-0000-4000-8000-0000000f6a02' AND person_id = '00000000-0000-4000-8000-0000000f6b01' AND anonymised_at IS NULL), 1, 'P: the row of account B is not anonymised');
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE school_id = '00000000-0000-4000-8000-0000000f6a02'), 1, 'account B still has its row');
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE person_id = '00000000-0000-4000-8000-0000000f6b03' AND anonymised_at IS NULL), 1, 'O, who was not deleted, is not anonymised');
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE anonymised_at IS NOT NULL), 3, 'exactly three rows are anonymised in all');

-- Counts stay correct: no row is deleted or changed except the marker.
SELECT is(
  (SELECT row(count(*), sum(duration_seconds), count(DISTINCT (lesson_id, person_id)))::text FROM public.lesson_presence WHERE school_id = '00000000-0000-4000-8000-0000000f6a01'),
  (SELECT row(n, secs, pairs)::text FROM a_before),
  'account A has the same rows, seconds and lesson-person pairs as before'
);
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE left_at IS NOT NULL AND duration_seconds IS NOT NULL), 5, 'joined, left and duration are unchanged');

-- The answer has the same shape in both cases and carries nothing about attendance.
SELECT is(
  (SELECT array_agg(k ORDER BY k) FROM (SELECT jsonb_object_keys(r) AS k FROM res WHERE label = 'P') x),
  (SELECT array_agg(k ORDER BY k) FROM (SELECT jsonb_object_keys(r) AS k FROM res WHERE label = 'Q') x),
  'the answer has the same keys in both cases'
);
SELECT is(
  (SELECT array_agg(k ORDER BY k) FROM (SELECT jsonb_object_keys(r->'counts') AS k FROM res WHERE label = 'P') x),
  (SELECT array_agg(k ORDER BY k) FROM (SELECT jsonb_object_keys(r->'counts') AS k FROM res WHERE label = 'Q') x),
  'the counts have the same tables in both cases'
);
SELECT is((SELECT count(*)::int FROM res WHERE (r->'counts') ? 'lesson_presence'), 0, 'attendance is not added to the counts');
SELECT is((SELECT count(*)::int FROM public.student_data_deletions WHERE counts::text LIKE '%lesson_presence%'), 0, 'the stored log lines hold no attendance count');

-- The control person O, deleted last: only the new row is marked.
SELECT is(
  (SELECT (public.erase_student_data('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6a10'))->>'found'),
  'true',
  'O is found and deleted'
);
SELECT is((SELECT count(*)::int FROM public.lesson_presence WHERE anonymised_at IS NOT NULL), 4, 'O row is anonymised and the other accounts still hold theirs');
SELECT ok(
  strpos(pg_get_functiondef('public.erase_student_data(uuid, uuid, uuid)'::regprocedure), 'lesson_presence') > 0 AND strpos(pg_get_functiondef('public.erase_student_data(uuid, uuid, uuid)'::regprocedure), 'attendance_records') = 0,
  'the function anonymises attendance'
);

-- Only a student's row can carry the marker.
SELECT throws_ok(
  $$INSERT INTO public.lesson_presence (school_id, lesson_id, person_id, role, joined_at, left_at, anonymised_at)
    VALUES ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6f01', '00000000-0000-4000-8000-0000000f6b03', 'tutor', now() - interval '1 day', now(), now())$$,
  '23514', NULL, 'a tutor or admin row is never anonymised'
);

SELECT * FROM finish();
ROLLBACK;
