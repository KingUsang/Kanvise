-- Kavi AI assistant tables, notification event check, STU-11 erasure updates,
-- additive domain columns, and idempotent DM-29 legacy recap fold.
--
-- Authority:
--   * docs/engineering/standards/04-database-and-migrations.md
--   * docs/design/kavi/contract.md (§5.1–§5.8)
--   * docs/design/redesign/20-data-model.md (DM-21 to DM-29)
--
-- New tables (RLS enabled, service_role only):
--   account_kavi_settings, kavi_requests, lesson_transcripts,
--   kavi_drafts, kavi_feedback, kavi_usage
--
-- Additive columns on existing tables:
--   lesson_summaries: earlier_summary, kavi_draft_used
--   plan_modules:     why_this_order, is_edited
--
-- Updated constraints & functions:
--   notifications_type_check, push_deliveries_event_type_check (+ 'kavi_draft_ready')
--   erase_student_lesson_data (also purges student Kavi drafts and lesson transcripts)
--
-- Note on live_class_recaps (DM-29):
--   Published recaps are copied verbatim into lesson_summaries.earlier_summary and
--   draft/generating recaps are recorded as expired kavi_drafts. live_class_recaps is
--   NOT locked read-only here because close_lesson_without_summary and
--   mark_lesson_missed (20261211090000 / 20261216090000) still store their flags on
--   it; HTTP /live-classes/:id/recap* routes already return 410 RECAP_ROUTE_RETIRED.
--
-- Rollback (deploy previous API first; export Kavi tables before dropping):
--   -- Restore erase_student_lesson_data from 20261216090000_lesson_summaries.sql.
--   -- Delete any notifications / push_deliveries with type/event_type = 'kavi_draft_ready',
--   -- then restore notifications_type_check and push_deliveries_event_type_check from
--   -- 20261212090000_lesson_remind.sql.
--   -- ALTER TABLE public.plan_modules DROP COLUMN IF EXISTS is_edited, DROP COLUMN IF EXISTS why_this_order;
--   -- ALTER TABLE public.lesson_summaries DROP COLUMN IF EXISTS kavi_draft_used, DROP COLUMN IF EXISTS earlier_summary;
--   -- DROP TABLE IF EXISTS public.kavi_usage;
--   -- DROP TABLE IF EXISTS public.kavi_feedback;
--   -- DROP TABLE IF EXISTS public.kavi_drafts;
--   -- DROP TABLE IF EXISTS public.lesson_transcripts;
--   -- DROP TABLE IF EXISTS public.kavi_requests;
--   -- DROP TABLE IF EXISTS public.account_kavi_settings;

-- ---------------------------------------------------------------------------
-- 1. Account Kavi settings (12 CFG-K, DM-14)
-- ---------------------------------------------------------------------------

CREATE TABLE public.account_kavi_settings (
  school_id uuid PRIMARY KEY REFERENCES public.schools(id) ON DELETE CASCADE,
  writing_style text NOT NULL DEFAULT 'structured'
    CHECK (writing_style IN ('detailed', 'structured', 'concise')),
  level_scheme text NOT NULL DEFAULT 'none'
    CHECK (level_scheme IN ('none', 'jss_ss', 'year_1_13', 'grade_1_12')),
  draft_lesson_summaries boolean NOT NULL DEFAULT true,
  dashboard_suggestions boolean NOT NULL DEFAULT true,
  read_handed_in_work boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 2. Kavi request audit & cost log (DM-27, DM-28)
-- ---------------------------------------------------------------------------

CREATE TABLE public.kavi_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  requested_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  feature text NOT NULL CHECK (feature IN (
    'course_plan',
    'regenerate_untouched_modules',
    'starting_check_questions',
    'suggested_topic_order',
    'lesson_plan',
    'summary_from_recording',
    'summary_from_notes',
    'homework_suggestion',
    'homework_feedback',
    'quiz_questions',
    'ask_kavi',
    'suggestion_cards',
    'transcribe_recording'
  )),
  route_kind text NOT NULL CHECK (route_kind IN ('stream', 'job', 'refresh')),
  read_lesson_notes boolean NOT NULL DEFAULT false,
  template_id text NOT NULL CHECK (char_length(btrim(template_id)) BETWEEN 1 AND 80),
  template_version integer NOT NULL CHECK (template_version >= 1),
  provider text NOT NULL CHECK (char_length(btrim(provider)) BETWEEN 1 AND 40),
  model text NOT NULL CHECK (char_length(btrim(model)) BETWEEN 1 AND 120),
  related_type text NOT NULL CHECK (related_type IN (
    'course', 'lesson', 'homework', 'submission', 'quiz', 'starting_check', 'student', 'account'
  )),
  related_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN (
    'running', 'succeeded', 'failed', 'not_enough', 'cancelled', 'not_available'
  )),
  retried boolean NOT NULL DEFAULT false,
  failure_code text CHECK (failure_code IS NULL OR char_length(failure_code) <= 80),
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  audio_seconds numeric(10, 2) NOT NULL DEFAULT 0 CHECK (audio_seconds >= 0),
  estimated_cost_usd numeric(12, 6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency = 'USD'),
  price_table_date date NOT NULL,
  durable_job_id uuid REFERENCES public.durable_jobs(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT kavi_requests_school_id_id_key UNIQUE (school_id, id),
  -- DB-enforced privacy invariant (00 §16, DM-25): only summary_from_notes over stream may read lesson_notes.
  CONSTRAINT kavi_requests_lesson_notes_privacy_check CHECK (
    NOT read_lesson_notes OR (feature = 'summary_from_notes' AND route_kind = 'stream')
  )
);

CREATE INDEX idx_kavi_requests_school_started
  ON public.kavi_requests (school_id, started_at DESC);
CREATE INDEX idx_kavi_requests_school_feature_status
  ON public.kavi_requests (school_id, feature, status, started_at DESC);
CREATE INDEX idx_kavi_requests_active_stream
  ON public.kavi_requests (school_id, requested_by, feature)
  WHERE status = 'running';

-- ---------------------------------------------------------------------------
-- 3. Lesson transcripts metadata (DM-24, DM-25, DM-28)
-- ---------------------------------------------------------------------------

CREATE TABLE public.lesson_transcripts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL,
  recording_id uuid NOT NULL,
  recording_version integer NOT NULL DEFAULT 1 CHECK (recording_version >= 1),
  storage_key text,
  provider text,
  model text,
  language text NOT NULL DEFAULT 'en',
  audio_seconds numeric(10, 2) CHECK (audio_seconds IS NULL OR audio_seconds >= 0),
  speaker_count integer CHECK (speaker_count IS NULL OR speaker_count >= 0),
  status text NOT NULL CHECK (status IN ('pending', 'ready', 'skipped', 'failed')),
  skipped_reason text CHECK (
    skipped_reason IS NULL OR skipped_reason IN ('consent_missing', 'too_short', 'kavi_off')
  ),
  delete_after timestamptz,
  ready_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lesson_transcripts_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT lesson_transcripts_school_lesson_version_key UNIQUE (school_id, lesson_id, recording_version),
  CONSTRAINT lesson_transcripts_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT lesson_transcripts_skipped_has_reason CHECK (
    (status = 'skipped') = (skipped_reason IS NOT NULL)
  )
);

CREATE INDEX idx_lesson_transcripts_delete_after
  ON public.lesson_transcripts (delete_after)
  WHERE deleted_at IS NULL AND storage_key IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 4. Kavi drafts (DM-28) — kept separate from student-visible tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.kavi_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  feature text NOT NULL CHECK (feature IN (
    'course_plan',
    'regenerate_untouched_modules',
    'starting_check_questions',
    'suggested_topic_order',
    'lesson_plan',
    'summary_from_recording',
    'summary_from_notes',
    'homework_suggestion',
    'homework_feedback',
    'quiz_questions',
    'ask_kavi',
    'suggestion_cards'
  )),
  related_type text NOT NULL CHECK (related_type IN (
    'course', 'lesson', 'homework', 'submission', 'quiz', 'starting_check', 'student', 'account'
  )),
  related_id uuid NOT NULL,
  recording_version integer CHECK (recording_version IS NULL OR recording_version >= 1),
  transcript_id uuid,
  output jsonb NOT NULL,
  status text NOT NULL DEFAULT 'ready'
    CHECK (status IN ('ready', 'used', 'partly_used', 'discarded', 'failed', 'expired')),
  used_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  used_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kavi_drafts_school_id_id_key UNIQUE (school_id, id),
  CONSTRAINT kavi_drafts_school_request_fkey FOREIGN KEY (school_id, request_id)
    REFERENCES public.kavi_requests (school_id, id) ON DELETE CASCADE,
  CONSTRAINT kavi_drafts_school_transcript_fkey FOREIGN KEY (school_id, transcript_id)
    REFERENCES public.lesson_transcripts (school_id, id) ON DELETE SET NULL (transcript_id)
);

CREATE INDEX idx_kavi_drafts_lookup
  ON public.kavi_drafts (school_id, feature, related_type, related_id, created_at DESC);
CREATE INDEX idx_kavi_drafts_ready_expiry
  ON public.kavi_drafts (expires_at)
  WHERE status = 'ready';

-- ---------------------------------------------------------------------------
-- 5. Kavi feedback (DM-27, DM-28)
-- ---------------------------------------------------------------------------

CREATE TABLE public.kavi_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  draft_id uuid,
  rule_card_key text CHECK (rule_card_key IS NULL OR char_length(btrim(rule_card_key)) BETWEEN 1 AND 160),
  feature text NOT NULL CHECK (feature IN (
    'course_plan',
    'regenerate_untouched_modules',
    'starting_check_questions',
    'suggested_topic_order',
    'lesson_plan',
    'summary_from_recording',
    'summary_from_notes',
    'homework_suggestion',
    'homework_feedback',
    'quiz_questions',
    'ask_kavi',
    'suggestion_cards'
  )),
  template_id text NOT NULL CHECK (char_length(btrim(template_id)) BETWEEN 1 AND 80),
  template_version integer NOT NULL DEFAULT 1 CHECK (template_version >= 1),
  person_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  rating text NOT NULL CHECK (rating IN ('up', 'down', 'not_now')),
  reason_chip text CHECK (reason_chip IS NULL OR reason_chip IN (
    'wrong_facts',
    'not_what_we_did',
    'wrong_level',
    'too_long',
    'already_planned',
    'not_accurate',
    'not_relevant',
    'other'
  )),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kavi_feedback_target_xor CHECK ((draft_id IS NOT NULL) <> (rule_card_key IS NOT NULL)),
  CONSTRAINT kavi_feedback_school_draft_fkey FOREIGN KEY (school_id, draft_id)
    REFERENCES public.kavi_drafts (school_id, id) ON DELETE CASCADE
);

CREATE INDEX idx_kavi_feedback_school_person_draft
  ON public.kavi_feedback (school_id, person_id, draft_id);
CREATE INDEX idx_kavi_feedback_template_rating
  ON public.kavi_feedback (template_id, template_version, rating, created_at DESC);

-- ---------------------------------------------------------------------------
-- 6. Kavi daily usage rollups (DM-27, DM-28)
-- ---------------------------------------------------------------------------

CREATE TABLE public.kavi_usage (
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  usage_date date NOT NULL,
  feature text NOT NULL CHECK (feature IN (
    'course_plan',
    'regenerate_untouched_modules',
    'starting_check_questions',
    'suggested_topic_order',
    'lesson_plan',
    'summary_from_recording',
    'summary_from_notes',
    'homework_suggestion',
    'homework_feedback',
    'quiz_questions',
    'ask_kavi',
    'suggestion_cards',
    'transcribe_recording'
  )),
  requests_count integer NOT NULL DEFAULT 0 CHECK (requests_count >= 0),
  succeeded_count integer NOT NULL DEFAULT 0 CHECK (succeeded_count >= 0),
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  input_tokens bigint NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens bigint NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  audio_seconds numeric(12, 2) NOT NULL DEFAULT 0 CHECK (audio_seconds >= 0),
  estimated_cost_usd numeric(12, 6) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, usage_date, feature)
);

-- ---------------------------------------------------------------------------
-- 7. RLS and privileges (Standard 04: service_role only)
-- ---------------------------------------------------------------------------

ALTER TABLE public.account_kavi_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kavi_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kavi_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kavi_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kavi_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON
  public.account_kavi_settings,
  public.kavi_requests,
  public.lesson_transcripts,
  public.kavi_drafts,
  public.kavi_feedback,
  public.kavi_usage
FROM PUBLIC, anon, authenticated;

GRANT ALL ON
  public.account_kavi_settings,
  public.kavi_requests,
  public.lesson_transcripts,
  public.kavi_drafts,
  public.kavi_feedback,
  public.kavi_usage
TO service_role;

-- ---------------------------------------------------------------------------
-- 8. Additive columns on lesson_summaries & plan_modules
-- ---------------------------------------------------------------------------

ALTER TABLE public.lesson_summaries
  ADD COLUMN IF NOT EXISTS earlier_summary text,
  ADD COLUMN IF NOT EXISTS kavi_draft_used boolean NOT NULL DEFAULT false;

ALTER TABLE public.plan_modules
  ADD COLUMN IF NOT EXISTS why_this_order text
    CHECK (why_this_order IS NULL OR char_length(why_this_order) <= 500),
  ADD COLUMN IF NOT EXISTS is_edited boolean NOT NULL DEFAULT false;

-- ---------------------------------------------------------------------------
-- 9. Notification check constraints (18 NTF-305: kavi_draft_ready)
-- ---------------------------------------------------------------------------

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'payment_confirmed', 'enrolment_confirmed',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started',
  'lesson_remind', 'kavi_draft_ready'
));

ALTER TABLE public.push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_event_type_check;
ALTER TABLE public.push_deliveries ADD CONSTRAINT push_deliveries_event_type_check CHECK (event_type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started',
  'lesson_remind', 'kavi_draft_ready'
));

-- ---------------------------------------------------------------------------
-- 10. Student data erasure (06 STU-11, 20 DM-25): also purge Kavi transcripts & drafts
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.erase_student_lesson_data(p_school_id uuid, p_student_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_students integer;
  v_activity integer;
  v_kavi_transcripts integer := 0;
  v_kavi_drafts integer := 0;
  v_lesson_ids uuid[];
  v_transcript record;
BEGIN
  -- Collect lessons in this account that included the student before removing lesson_students rows.
  SELECT COALESCE(array_agg(DISTINCT lc.id), ARRAY[]::uuid[])
    INTO v_lesson_ids
  FROM public.live_classes lc
  WHERE lc.school_id = p_school_id
    AND (
      EXISTS (
        SELECT 1 FROM public.lesson_students ls
        WHERE ls.school_id = p_school_id AND ls.lesson_id = lc.id AND ls.student_id = p_student_id
      )
      OR (
        NOT lc.students_managed
        AND lc.course_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM public.enrolments e
          WHERE e.school_id = p_school_id AND e.course_id = lc.course_id AND e.student_id = p_student_id
        )
      )
    );

  -- Enqueue private R2 deletion for any active transcript objects of those lessons, then mark deleted.
  IF cardinality(v_lesson_ids) > 0 THEN
    FOR v_transcript IN
      SELECT id, storage_key
      FROM public.lesson_transcripts
      WHERE school_id = p_school_id
        AND lesson_id = ANY (v_lesson_ids)
        AND deleted_at IS NULL
    LOOP
      IF v_transcript.storage_key IS NOT NULL AND btrim(v_transcript.storage_key) <> '' THEN
        PERFORM public.enqueue_durable_job(
          'delete_private_object',
          'delete_private_object:' || v_transcript.storage_key,
          pg_catalog.jsonb_build_object('fileKey', v_transcript.storage_key, 'schoolId', p_school_id)
        );
      END IF;
      UPDATE public.lesson_transcripts
      SET storage_key = NULL, deleted_at = pg_catalog.now()
      WHERE school_id = p_school_id AND id = v_transcript.id;
      v_kavi_transcripts := v_kavi_transcripts + 1;
    END LOOP;

    -- Purge unused recording summary drafts for those lessons (keep completed/used drafts untouched).
    DELETE FROM public.kavi_drafts
    WHERE school_id = p_school_id
      AND feature = 'summary_from_recording'
      AND related_type = 'lesson'
      AND related_id = ANY (v_lesson_ids)
      AND status NOT IN ('used', 'partly_used');
    GET DIAGNOSTICS v_kavi_drafts = ROW_COUNT;
  END IF;

  -- Remove any student-scoped Kavi drafts (ask_kavi, suggestion_cards for this student).
  DELETE FROM public.kavi_drafts
  WHERE school_id = p_school_id
    AND related_type = 'student'
    AND related_id = p_student_id;

  DELETE FROM public.lesson_students WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_students = ROW_COUNT;
  UPDATE public.lesson_activity SET student_id = NULL WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_activity = ROW_COUNT;
  DELETE FROM public.lesson_join_links WHERE school_id = p_school_id AND person_id = p_student_id;
  DELETE FROM public.lesson_waiting WHERE school_id = p_school_id AND student_id = p_student_id;
  DELETE FROM public.recording_consent_history WHERE school_id = p_school_id AND student_id = p_student_id;
  DELETE FROM public.lesson_summary_marks WHERE student_id = p_student_id
    AND lesson_id IN (SELECT lesson_id FROM public.lesson_summaries WHERE school_id = p_school_id);
  DELETE FROM public.lesson_summary_students WHERE student_id = p_student_id
    AND lesson_id IN (SELECT lesson_id FROM public.lesson_summaries WHERE school_id = p_school_id);

  RETURN pg_catalog.jsonb_build_object(
    'lesson_students', v_students,
    'lesson_activity', v_activity,
    'kavi_transcripts', v_kavi_transcripts,
    'kavi_drafts', v_kavi_drafts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.erase_student_lesson_data(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erase_student_lesson_data(uuid, uuid) TO service_role;

-- ---------------------------------------------------------------------------
-- 11. Idempotent DM-29 fold of legacy live_class_recaps into lesson_summaries / kavi_drafts
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_recap record;
  v_req_id uuid;
  v_rec record;
  v_student_count integer;
  v_consented_count integer;
  v_students_managed boolean;
BEGIN
  -- 11a. Published legacy recaps -> verbatim lesson_summaries.earlier_summary
  FOR v_recap IN
    SELECT r.school_id, r.live_class_id, COALESCE(r.course_id, lc.course_id) AS course_id,
           btrim(r.published_body) AS body,
           COALESCE(r.approved_by, r.tutor_id, lc.tutor_id) AS completed_by,
           COALESCE(r.published_at, r.updated_at, now()) AS completed_at
    FROM public.live_class_recaps r
    JOIN public.live_classes lc ON lc.id = r.live_class_id AND lc.school_id = r.school_id
    WHERE btrim(COALESCE(r.published_body, '')) <> ''
  LOOP
    INSERT INTO public.lesson_summaries (
      lesson_id, school_id, course_id, status, earlier_summary, kavi_draft_used,
      completed_by, completed_at, updated_at
    )
    VALUES (
      v_recap.live_class_id, v_recap.school_id, v_recap.course_id, 'complete',
      v_recap.body, false, v_recap.completed_by, v_recap.completed_at, v_recap.completed_at
    )
    ON CONFLICT (lesson_id) DO NOTHING;
  END LOOP;

  -- 11b. Unpublished draft/generating legacy recaps -> expired kavi_drafts audit record
  FOR v_recap IN
    SELECT r.school_id, r.live_class_id, COALESCE(r.tutor_id, lc.tutor_id) AS tutor_id,
           r.draft_body, r.updated_at
    FROM public.live_class_recaps r
    JOIN public.live_classes lc ON lc.id = r.live_class_id AND lc.school_id = r.school_id
    WHERE btrim(COALESCE(r.published_body, '')) = ''
      AND r.status IN ('draft', 'generating')
      AND NOT EXISTS (
        SELECT 1 FROM public.kavi_drafts d
        WHERE d.school_id = r.school_id
          AND d.feature = 'summary_from_recording'
          AND d.related_type = 'lesson'
          AND d.related_id = r.live_class_id
      )
  LOOP
    INSERT INTO public.kavi_requests (
      school_id, requested_by, feature, route_kind, read_lesson_notes,
      template_id, template_version, provider, model,
      related_type, related_id, status, failure_code,
      price_table_date, started_at, finished_at
    )
    VALUES (
      v_recap.school_id, v_recap.tutor_id, 'summary_from_recording', 'job', false,
      'legacy_recap_migration', 1, 'legacy', 'legacy_recap',
      'lesson', v_recap.live_class_id, 'cancelled', 'legacy_recap_expired_dm29',
      CURRENT_DATE, COALESCE(v_recap.updated_at, now()), now()
    )
    RETURNING id INTO v_req_id;

    INSERT INTO public.kavi_drafts (
      school_id, request_id, feature, related_type, related_id,
      recording_version, output, status, expires_at
    )
    VALUES (
      v_recap.school_id, v_req_id, 'summary_from_recording', 'lesson', v_recap.live_class_id,
      1, jsonb_build_object('legacy_draft_body', COALESCE(v_recap.draft_body, '')), 'expired', now()
    );
  END LOOP;

  -- 11c. Legacy raw_transcript_key -> lesson_transcripts if every student consented, else delete R2 object
  FOR v_recap IN
    SELECT r.school_id, r.live_class_id, COALESCE(r.course_id, lc.course_id) AS course_id,
           btrim(r.raw_transcript_key) AS raw_transcript_key, lc.students_managed
    FROM public.live_class_recaps r
    JOIN public.live_classes lc ON lc.id = r.live_class_id AND lc.school_id = r.school_id
    WHERE btrim(COALESCE(r.raw_transcript_key, '')) <> ''
  LOOP
    v_students_managed := COALESCE(v_recap.students_managed, false);

    SELECT id, version, delete_after
      INTO v_rec
    FROM public.live_class_recordings
    WHERE live_class_id = v_recap.live_class_id
    LIMIT 1;

    IF v_students_managed THEN
      SELECT count(*), count(*) FILTER (WHERE COALESCE(sd.recording_consent, false))
        INTO v_student_count, v_consented_count
      FROM public.lesson_students ls
      LEFT JOIN public.student_details sd
        ON sd.school_id = ls.school_id AND sd.student_id = ls.student_id
      WHERE ls.school_id = v_recap.school_id
        AND ls.lesson_id = v_recap.live_class_id
        AND ls.removed_at IS NULL;
    ELSIF v_recap.course_id IS NOT NULL THEN
      SELECT count(*), count(*) FILTER (WHERE COALESCE(sd.recording_consent, false))
        INTO v_student_count, v_consented_count
      FROM public.enrolments e
      LEFT JOIN public.student_details sd
        ON sd.school_id = e.school_id AND sd.student_id = e.student_id
      WHERE e.school_id = v_recap.school_id
        AND e.course_id = v_recap.course_id;
    ELSE
      v_student_count := 0;
      v_consented_count := 0;
    END IF;

    IF v_rec.id IS NOT NULL AND v_student_count > 0 AND v_student_count = v_consented_count THEN
      INSERT INTO public.lesson_transcripts (
        school_id, lesson_id, recording_id, recording_version,
        storage_key, provider, model, status, delete_after, ready_at
      )
      VALUES (
        v_recap.school_id, v_recap.live_class_id, v_rec.id, COALESCE(v_rec.version, 1),
        v_recap.raw_transcript_key, 'legacy', 'legacy_recap', 'ready', v_rec.delete_after, now()
      )
      ON CONFLICT (school_id, lesson_id, recording_version) DO NOTHING;
    ELSE
      PERFORM public.enqueue_durable_job(
        'delete_private_object',
        'delete_private_object:' || v_recap.raw_transcript_key,
        jsonb_build_object('fileKey', v_recap.raw_transcript_key, 'schoolId', v_recap.school_id)
      );
    END IF;
  END LOOP;
END;
$$;
