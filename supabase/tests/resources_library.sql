-- Resources and the library (20261208090000_resources_library.sql).
-- Runs with `supabase test db` in CI.
BEGIN;

SELECT plan(38);

INSERT INTO public.schools (id, name, slug, account_type) VALUES
  ('00000000-0000-4000-8000-0000000f6a01', 'Library A', 'rl-a', 'centre'),
  ('00000000-0000-4000-8000-0000000f6a02', 'Library B', 'rl-b', 'centre');

--   Ada admin of A     Tia tutor of A     Bea admin of B
INSERT INTO public.user_profiles (id, supabase_auth_id, school_id, role, kanvise_user_id, first_name, last_name, email) VALUES
  ('00000000-0000-4000-8000-0000000f6b01', '00000000-0000-4000-8000-0000000f6c01', '00000000-0000-4000-8000-0000000f6a01', 'admin', 'RL-ADA', 'Ada', 'Admin', 'rl-ada@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b02', '00000000-0000-4000-8000-0000000f6c02', '00000000-0000-4000-8000-0000000f6a02', 'admin', 'RL-BEA', 'Bea', 'Other', 'rl-bea@example.invalid'),
  ('00000000-0000-4000-8000-0000000f6b03', '00000000-0000-4000-8000-0000000f6c03', '00000000-0000-4000-8000-0000000f6a01', 'tutor', 'RL-TIA', 'Tia', 'Tutor', 'rl-tia@example.invalid');

INSERT INTO public.courses (id, school_id, kind, name, slug, created_by) VALUES
  ('00000000-0000-4000-8000-0000000f6d01', '00000000-0000-4000-8000-0000000f6a01', 'course', 'Algebra 1', 'rl-algebra', '00000000-0000-4000-8000-0000000f6b01'),
  ('00000000-0000-4000-8000-0000000f6d02', '00000000-0000-4000-8000-0000000f6a01', 'course', 'Biology', 'rl-biology', '00000000-0000-4000-8000-0000000f6b01'),
  ('00000000-0000-4000-8000-0000000f6d03', '00000000-0000-4000-8000-0000000f6a02', 'course', 'Chemistry', 'rl-chem', '00000000-0000-4000-8000-0000000f6b02');

-- Lockdown.
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.resource_folders', 'SELECT')
  AND NOT has_table_privilege('anon', 'public.course_resources', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.course_resources', 'INSERT')
  AND has_table_privilege('service_role', 'public.resource_folders', 'INSERT')
  AND has_table_privilege('service_role', 'public.course_resources', 'INSERT'),
  'the library tables are service_role only'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'public.resource_usage(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.purge_deleted_resources(integer)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.resource_usage(uuid)', 'EXECUTE')
  AND has_function_privilege('service_role', 'public.purge_deleted_resources(integer)', 'EXECUTE'),
  'only service_role runs the usage and purge commands'
);

-- Existing notes are attached to their course by the migration backfill: this
-- test inserts a note the way the old API did and checks the new shape accepts it.
INSERT INTO public.notes (id, school_id, course_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes) VALUES
  ('00000000-0000-4000-8000-0000000f6e01', '00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d01', '00000000-0000-4000-8000-0000000f6b03',
   'Legacy video', 'schools/a/private/note/c/legacy.mp4', 'legacy.mp4', 'mp4', 60000000);
SELECT is((SELECT origin FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e01'), 'course_upload', 'a note made the old way is a course upload');
SELECT is((SELECT team_shared FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e01'), false, 'a note is not shared with the team by default');
SELECT is((SELECT deleted_at FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e01'), NULL, 'a note is not deleted by default');

-- The migration's backfill statement, run again for the note above: the note is attached to its course once.
INSERT INTO public.course_resources (school_id, course_id, note_id, attached_by, created_at)
SELECT n.school_id, n.course_id, n.id, n.tutor_id, n.created_at
FROM public.notes n
WHERE n.course_id IS NOT NULL
ON CONFLICT DO NOTHING;
SELECT is((SELECT count(*)::int FROM public.course_resources WHERE note_id = '00000000-0000-4000-8000-0000000f6e01'), 1, 'the backfill attaches an existing note to the course it was uploaded to');
INSERT INTO public.course_resources (school_id, course_id, note_id, attached_by, created_at)
SELECT n.school_id, n.course_id, n.id, n.tutor_id, n.created_at
FROM public.notes n
WHERE n.course_id IS NOT NULL
ON CONFLICT DO NOTHING;
SELECT is((SELECT count(*)::int FROM public.course_resources WHERE note_id = '00000000-0000-4000-8000-0000000f6e01'), 1, 'running the backfill again adds nothing');

-- Library files: no course, 20 MB, no video.
INSERT INTO public.resource_folders (id, school_id, owner_id, name, team_shared) VALUES
  ('00000000-0000-4000-8000-0000000f6f01', '00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', 'Algebra worksheets', false),
  ('00000000-0000-4000-8000-0000000f6f02', '00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6b02', 'Chemistry', false);

INSERT INTO public.notes (id, school_id, course_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes, origin, folder_id) VALUES
  ('00000000-0000-4000-8000-0000000f6e02', '00000000-0000-4000-8000-0000000f6a01', NULL, '00000000-0000-4000-8000-0000000f6b03',
   'Worksheet', 'schools/a/private/note/library/w.pdf', 'w.pdf', 'pdf', 1048576, 'library', '00000000-0000-4000-8000-0000000f6f01');
SELECT is((SELECT count(*)::int FROM public.notes WHERE course_id IS NULL AND origin = 'library'), 1, 'a library file needs no course');

SELECT throws_ok($$
  INSERT INTO public.notes (school_id, course_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes, origin)
  VALUES ('00000000-0000-4000-8000-0000000f6a01', NULL, '00000000-0000-4000-8000-0000000f6b03', 'Big', 'schools/a/private/note/library/big.pdf', 'big.pdf', 'pdf', 20971521, 'library')
$$, '23514', NULL, 'a library file over 20 MB is refused');
SELECT lives_ok($$
  INSERT INTO public.notes (school_id, course_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes, origin)
  VALUES ('00000000-0000-4000-8000-0000000f6a01', NULL, '00000000-0000-4000-8000-0000000f6b03', 'Exactly 20', 'schools/a/private/note/library/ok.pdf', 'ok.pdf', 'pdf', 20971520, 'library')
$$, 'a library file of exactly 20 MB is accepted');
SELECT throws_ok($$
  INSERT INTO public.notes (school_id, course_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes, origin)
  VALUES ('00000000-0000-4000-8000-0000000f6a01', NULL, '00000000-0000-4000-8000-0000000f6b03', 'Clip', 'schools/a/private/note/library/clip.mp4', 'clip.mp4', 'mp4', 1000, 'library')
$$, '23514', NULL, 'a library file cannot be a video');
SELECT lives_ok($$
  INSERT INTO public.notes (school_id, course_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes, origin)
  VALUES ('00000000-0000-4000-8000-0000000f6a01', NULL, '00000000-0000-4000-8000-0000000f6b03', 'Old slides', 'schools/a/private/note/library/old.ppt', 'old.ppt', 'ppt', 1000, 'library')
$$, 'a library file can be an old PowerPoint file');
SELECT throws_ok($$
  INSERT INTO public.notes (school_id, course_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes, origin)
  VALUES ('00000000-0000-4000-8000-0000000f6a01', NULL, '00000000-0000-4000-8000-0000000f6b03', 'Program', 'schools/a/private/note/library/p.exe', 'p.exe', 'exe', 1000, 'library')
$$, '23514', NULL, 'a file type outside the list is refused');
SELECT throws_ok($$
  INSERT INTO public.notes (school_id, course_id, tutor_id, title, file_key, file_name, file_type, file_size_bytes, origin)
  VALUES ('00000000-0000-4000-8000-0000000f6a01', NULL, '00000000-0000-4000-8000-0000000f6b03', 'x', 'schools/a/private/note/library/x.pdf', 'x.pdf', 'pdf', 1000, 'elsewhere')
$$, '23514', NULL, 'origin is course_upload or library');

-- Folders.
SELECT throws_ok($$
  INSERT INTO public.resource_folders (school_id, owner_id, name) VALUES ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', ' ALGEBRA worksheets ')
$$, '23505', NULL, 'a person cannot have two folders with the same name');
SELECT lives_ok($$
  INSERT INTO public.resource_folders (school_id, owner_id, name) VALUES ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', 'Algebra worksheets')
$$, 'another person can use the same folder name');
SELECT throws_ok($$
  INSERT INTO public.resource_folders (school_id, owner_id, name) VALUES ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b01', '   ')
$$, '23514', NULL, 'a folder needs a name');
SELECT throws_ok($$
  UPDATE public.notes SET folder_id = '00000000-0000-4000-8000-0000000f6f02' WHERE id = '00000000-0000-4000-8000-0000000f6e02'
$$, '23503', NULL, 'a file cannot sit in another account''s folder');

-- Attachments.
INSERT INTO public.course_resources (school_id, course_id, note_id) VALUES
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d01', '00000000-0000-4000-8000-0000000f6e02'),
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d02', '00000000-0000-4000-8000-0000000f6e02');
INSERT INTO public.course_resources (school_id, course_id, folder_id) VALUES
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d01', '00000000-0000-4000-8000-0000000f6f01');
SELECT is((SELECT count(*)::int FROM public.course_resources WHERE note_id = '00000000-0000-4000-8000-0000000f6e02'), 2, 'one file can be attached to many courses');

SELECT throws_ok($$
  INSERT INTO public.course_resources (school_id, course_id, note_id) VALUES
    ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d01', '00000000-0000-4000-8000-0000000f6e02')
$$, '23505', NULL, 'a file is attached to a course once');
SELECT throws_ok($$
  INSERT INTO public.course_resources (school_id, course_id, folder_id) VALUES
    ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d01', '00000000-0000-4000-8000-0000000f6f01')
$$, '23505', NULL, 'a folder is attached to a course once');
SELECT throws_ok($$
  INSERT INTO public.course_resources (school_id, course_id) VALUES ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d02')
$$, '23514', NULL, 'an attachment names a file or a folder');
SELECT throws_ok($$
  INSERT INTO public.course_resources (school_id, course_id, note_id, folder_id) VALUES
    ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d02', '00000000-0000-4000-8000-0000000f6e01', '00000000-0000-4000-8000-0000000f6f01')
$$, '23514', NULL, 'an attachment names one thing, not both');
SELECT throws_ok($$
  INSERT INTO public.course_resources (school_id, course_id, note_id) VALUES
    ('00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6d03', '00000000-0000-4000-8000-0000000f6e02')
$$, '23503', NULL, 'a file of another account cannot be attached');
SELECT throws_ok($$
  INSERT INTO public.course_resources (school_id, course_id, note_id) VALUES
    ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6d03', '00000000-0000-4000-8000-0000000f6e02')
$$, '23503', NULL, 'a file cannot be attached to a course of another account');

-- Deleting a folder keeps its files; deleting a file or course removes attachments only.
DELETE FROM public.resource_folders WHERE id = '00000000-0000-4000-8000-0000000f6f01' AND owner_id = '00000000-0000-4000-8000-0000000f6b03';
SELECT is((SELECT folder_id FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e02'), NULL, 'deleting a folder moves its files out and keeps them');
SELECT is((SELECT school_id FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e02'), '00000000-0000-4000-8000-0000000f6a01'::uuid, 'the file keeps its account when its folder goes');
SELECT is((SELECT count(*)::int FROM public.course_resources WHERE folder_id IS NOT NULL), 0, 'deleting a folder removes its attachments');

DELETE FROM public.courses WHERE id = '00000000-0000-4000-8000-0000000f6d01';
SELECT is((SELECT count(*)::int FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e02'), 1, 'deleting a course keeps the library file');
SELECT is((SELECT count(*)::int FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e01'), 1, 'deleting a course keeps the note that was uploaded to it');
SELECT is((SELECT course_id FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e01'), NULL, 'the note lets go of the deleted course');
SELECT is((SELECT count(*)::int FROM public.course_resources WHERE note_id = '00000000-0000-4000-8000-0000000f6e02'), 1, 'only the deleted course''s attachment is gone');

DELETE FROM public.notes WHERE id = '00000000-0000-4000-8000-0000000f6e02';
SELECT is((SELECT count(*)::int FROM public.course_resources), 0, 'deleting a file removes its attachments');

-- Usage counts every file of the account, deleted or not, and today's library intents.
INSERT INTO public.upload_intents (school_id, requester_id, scope, entity_type, context_id, file_key, content_type, file_size_bytes, expires_at) VALUES
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', 'private', 'note', 'library', 'schools/a/private/note/library/i1.pdf', 'application/pdf', 100, now() + interval '1 hour'),
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', 'private', 'note', 'library', 'schools/a/private/note/library/i2.pdf', 'application/pdf', 100, now() + interval '1 hour'),
  ('00000000-0000-4000-8000-0000000f6a01', '00000000-0000-4000-8000-0000000f6b03', 'private', 'note', '00000000-0000-4000-8000-0000000f6d02', 'schools/a/private/note/c/i3.pdf', 'application/pdf', 100, now() + interval '1 hour'),
  ('00000000-0000-4000-8000-0000000f6a02', '00000000-0000-4000-8000-0000000f6b02', 'private', 'note', 'library', 'schools/b/private/note/library/i4.pdf', 'application/pdf', 100, now() + interval '1 hour');
UPDATE public.notes SET deleted_at = now() WHERE id = '00000000-0000-4000-8000-0000000f6e01';
SELECT is((public.resource_usage('00000000-0000-4000-8000-0000000f6a01') ->> 'uploads_today')::int, 2, 'uploads today counts library uploads of the account only');
SELECT is((public.resource_usage('00000000-0000-4000-8000-0000000f6a01') ->> 'bytes')::bigint,
  (SELECT sum(file_size_bytes) FROM public.notes WHERE school_id = '00000000-0000-4000-8000-0000000f6a01'), 'storage counts every file of the account, deleted ones too');

-- Purge removes files deleted more than 30 days ago and queues their objects.
UPDATE public.notes SET deleted_at = now() - interval '29 days' WHERE id = '00000000-0000-4000-8000-0000000f6e01';
SELECT is(public.purge_deleted_resources(10), 0, 'a file deleted 29 days ago is kept');
UPDATE public.notes SET deleted_at = now() - interval '31 days' WHERE id = '00000000-0000-4000-8000-0000000f6e01';
SELECT is(public.purge_deleted_resources(10), 1, 'a file deleted 31 days ago is purged');
SELECT is((SELECT count(*)::int FROM public.durable_jobs WHERE dedupe_key = 'delete_private_object:schools/a/private/note/c/legacy.mp4'), 1, 'its stored object is queued for deletion');

SELECT * FROM finish();
ROLLBACK;
