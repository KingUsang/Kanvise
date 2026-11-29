-- Classroom, join links, attendance, recordings, consent and the lesson alerts
-- (07 CR-01 to CR-06 and CR-11, 17 Attendance rules and REC-06, 20 DM-06 to DM-09, 08 SM-07, 18 NTF-207 to NTF-212).
--
-- Additive only. It extends live_classes, live_class_recordings and live_class_recaps, and adds five small tables.
-- Every helper here is created in this file. Nothing calls update_modified_column() or any other function that
-- only some databases have (DEV-DB-018).
--
-- live_classes gains:
--   lesson_started_at/by      the moment a tutor or leading admin pressed Start lesson (07 CR-01). The room can exist
--                             before that ("Enter without starting"), so started_at (the provider's first join) is not
--                             the lesson start. Student classroom tokens are only issued once this is set.
--   ended_by                  who pressed End lesson (null for an automatic end)
--   ended_automatically_at    set when Kanvise ended the lesson because everyone had left (07 CR-06)
--   restart_until             60 minutes after an automatic end; a restart is refused after it (07 CR-06)
--   recording_decision        recorded | consent_missing | recording_off, decided at start and at restart (20 DM-09)
--   recording_missing_student_ids  the students without consent when the decision is consent_missing
--   recording_decided_at
-- live_class_recordings gains: version (up by one when a restarted lesson adds to it), duration_seconds,
--   delete_after (from schools.keep_recordings_days), deleted_at, deleted_by, deleted_reason.
-- live_class_recaps gains: closed_without_summary, closed_reason, closed_note, closed_by (08 SM-07). A lesson closed
--   without a summary gets a published row with no body, so every existing "has a published recap" read says Complete.
-- New tables (service_role only, no policies, like every table since the tenancy work):
--   lesson_join_links          one personal link per person per lesson, stored as a hash (20 DM-07)
--   lesson_presence            when the tutor or an admin was in the room (the student side stays in attendance_records)
--   lesson_waiting             which students are on the waiting screen right now (07 CR-02, 18 NTF-211)
--   recording_consent_history  one row per change of a student's recording consent (20 DM-09, 06 STU-05)
-- New functions (SECURITY DEFINER, search_path empty, service_role only):
--   lesson_recording_decision, decide_lesson_recording, issue_lesson_join_link, claim_lesson_connection,
--   release_lesson_connection, start_lesson, end_lesson, restart_lesson, close_lesson_without_summary,
--   lesson_link_state, erase_student_lesson_data (replaced: also removes links, waiting rows and consent history)
-- New triggers: live_classes_slot_guard (N8: two lessons of one tutor never start at the same instant after a move),
--   student_details_consent_history, live_class_recordings_retention.
--
-- Differences from the spec (see pr-summary.md):
--   * 20 DM-07 stores "expires at" on the link. It is worked out from the lesson when the link is opened
--     (lesson_link_state), so a start, an end, a restart, a cancel and an Undo never have to rewrite links.
--   * 20 DM-08 stores an attendance status. Statuses are worked out when attendance is read (api/src/lib/attendance-rules.ts)
--     from attendance_records, lesson_presence and lesson_students, so a deleted student or a late change is never stale.
--   * The lessons Waking states are gone: PlugNMeet runs all the time.
--
-- Errors are plain codes in the message (the API maps them): NOT_ALLOWED, LESSON_NOT_FOUND, LESSON_NOT_STARTABLE,
-- LESSON_NOT_RUNNING, RESTART_EXPIRED, RESTART_NOT_AVAILABLE, LINK_PERSON_NOT_ON_LESSON, SLOT_TAKEN, INVALID_REASON.
--
-- Rollback (deploy the previous API first). Export lesson_join_links and recording_consent_history first if they hold
-- anything you need (COPY ... TO), because the tables are dropped:
--   DROP TRIGGER IF EXISTS live_class_recordings_retention ON public.live_class_recordings;
--   DROP FUNCTION IF EXISTS public.live_class_recordings_retention();
--   DROP TRIGGER IF EXISTS student_details_consent_history ON public.student_details;
--   DROP FUNCTION IF EXISTS public.student_details_consent_history();
--   DROP TRIGGER IF EXISTS live_classes_slot_guard_lock ON public.live_classes;
--   DROP TRIGGER IF EXISTS live_classes_slot_guard ON public.live_classes;
--   DROP FUNCTION IF EXISTS public.live_classes_slot_guard_lock();
--   DROP FUNCTION IF EXISTS public.live_classes_slot_guard();
--   DROP FUNCTION IF EXISTS public.close_lesson_without_summary(uuid, uuid, uuid, text, text);
--   DROP FUNCTION IF EXISTS public.restart_lesson(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.end_lesson(uuid, uuid, uuid, boolean);
--   DROP FUNCTION IF EXISTS public.start_lesson(uuid, uuid, uuid);
--   DROP FUNCTION IF EXISTS public.release_lesson_connection(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.claim_lesson_connection(uuid, uuid, boolean);
--   DROP FUNCTION IF EXISTS public.lesson_link_state(text);
--   DROP FUNCTION IF EXISTS public.issue_lesson_join_link(uuid, uuid, uuid, uuid, text, uuid, text);
--   DROP FUNCTION IF EXISTS public.decide_lesson_recording(uuid, uuid);
--   DROP FUNCTION IF EXISTS public.lesson_recording_decision(uuid, uuid);
--   DROP TABLE IF EXISTS public.recording_consent_history;
--   DROP TABLE IF EXISTS public.lesson_waiting;
--   DROP TABLE IF EXISTS public.lesson_presence;
--   DROP TABLE IF EXISTS public.lesson_join_links;
--   ALTER TABLE public.live_class_recaps DROP COLUMN closed_by, DROP COLUMN closed_note, DROP COLUMN closed_reason,
--     DROP COLUMN closed_without_summary;
--   ALTER TABLE public.live_class_recordings DROP COLUMN deleted_reason, DROP COLUMN deleted_by, DROP COLUMN deleted_at,
--     DROP COLUMN delete_after, DROP COLUMN duration_seconds, DROP COLUMN version;
--   ALTER TABLE public.live_classes DROP COLUMN recording_decided_at, DROP COLUMN recording_missing_student_ids,
--     DROP COLUMN recording_decision, DROP COLUMN restart_until, DROP COLUMN ended_automatically_at, DROP COLUMN ended_by,
--     DROP COLUMN lesson_started_by, DROP COLUMN lesson_started_at;
--   -- Put the two event lists back (run after no row uses the new events: DELETE FROM public.notifications WHERE type IN
--   -- ('lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started') and the same
--   -- for public.push_deliveries.event_type, then re-add the constraints from 20260921133652 and 20261120090800).
--   -- Run the erase_student_lesson_data definition from 20261209090000_lessons_model.sql again.
--   -- Add 'activity' values back by removing 'ended_automatically', 'link_replaced', 'link_opened_elsewhere',
--   -- 'summary_closed' from lesson_activity_event_check the same way.

-- ---------------------------------------------------------------------------
-- live_classes, recordings, recaps
-- ---------------------------------------------------------------------------

ALTER TABLE public.live_classes
  ADD COLUMN lesson_started_at timestamptz,
  ADD COLUMN lesson_started_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN ended_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN ended_automatically_at timestamptz,
  ADD COLUMN restart_until timestamptz,
  ADD COLUMN recording_decision text CHECK (recording_decision IS NULL OR recording_decision IN ('recorded', 'consent_missing', 'recording_off')),
  ADD COLUMN recording_missing_student_ids uuid[] NOT NULL DEFAULT '{}',
  ADD COLUMN recording_decided_at timestamptz;

-- A lesson already running when this is applied counts as started at the provider's first join.
UPDATE public.live_classes SET lesson_started_at = started_at
WHERE lesson_started_at IS NULL AND started_at IS NOT NULL;

CREATE INDEX idx_live_classes_not_started ON public.live_classes (scheduled_at)
  WHERE status IN ('scheduled', 'ready', 'live') AND lesson_started_at IS NULL;

ALTER TABLE public.live_class_recordings
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  ADD COLUMN duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  ADD COLUMN delete_after timestamptz,
  ADD COLUMN deleted_at timestamptz,
  ADD COLUMN deleted_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  ADD COLUMN deleted_reason text CHECK (deleted_reason IS NULL OR deleted_reason IN ('retention', 'manual', 'student_erased'));

CREATE INDEX idx_live_class_recordings_expiry ON public.live_class_recordings (delete_after)
  WHERE deleted_at IS NULL AND delete_after IS NOT NULL;

ALTER TABLE public.live_class_recaps
  ADD COLUMN closed_without_summary boolean NOT NULL DEFAULT false,
  ADD COLUMN closed_reason text CHECK (closed_reason IS NULL OR closed_reason IN ('trial', 'cut_short', 'covered', 'other')),
  ADD COLUMN closed_note text CHECK (closed_note IS NULL OR char_length(closed_note) <= 200),
  ADD COLUMN closed_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL;

-- Activity gains four events.
ALTER TABLE public.lesson_activity DROP CONSTRAINT lesson_activity_event_check;
ALTER TABLE public.lesson_activity ADD CONSTRAINT lesson_activity_event_check CHECK (event IN (
  'created', 'rescheduled', 'cancelled', 'restored', 'students_changed', 'tutor_changed',
  'started', 'joined', 'left', 'ended', 'restarted',
  'ended_automatically', 'link_replaced', 'link_opened_elsewhere', 'summary_closed'
));

-- The notification ledgers list their events. Five lesson alerts are new (18 NTF-207, NTF-209, NTF-211, NTF-212).
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'payment_confirmed', 'enrolment_confirmed',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started'
));
ALTER TABLE public.push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_event_type_check;
ALTER TABLE public.push_deliveries ADD CONSTRAINT push_deliveries_event_type_check CHECK (event_type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started'
));

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

CREATE TABLE public.lesson_join_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  person_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('student', 'tutor', 'admin_lead', 'admin_watch')),
  token_hash text NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  created_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- A replaced link (Get a new link) never works again (05 LP-05). A cancelled lesson, a removed student and an
  -- expired window are worked out from the lesson (lesson_link_state), not stored here.
  revoked_at timestamptz,
  last_opened_at timestamptz,
  open_count integer NOT NULL DEFAULT 0 CHECK (open_count >= 0),
  -- The device that is in the lesson right now (07 CR-05, 05 LP-05 Join here instead). Free when the heartbeat is old.
  active_connection_id uuid,
  active_connection_seen_at timestamptz,
  -- Set when another device asked while one was in the lesson; the tutor sees it once (07 CR-03 item 4).
  other_device_opened_at timestamptz,
  CONSTRAINT lesson_join_links_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX lesson_join_links_one_active ON public.lesson_join_links (lesson_id, person_id, role) WHERE revoked_at IS NULL;
CREATE INDEX lesson_join_links_person_idx ON public.lesson_join_links (school_id, person_id);

CREATE TABLE public.lesson_presence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  person_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('tutor', 'admin_lead', 'admin_watch')),
  joined_at timestamptz NOT NULL,
  left_at timestamptz,
  CONSTRAINT lesson_presence_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE,
  CONSTRAINT lesson_presence_order CHECK (left_at IS NULL OR left_at >= joined_at)
);
-- A retried webhook cannot add a second open row for the same person (as attendance_records does).
CREATE UNIQUE INDEX lesson_presence_one_open ON public.lesson_presence (lesson_id, person_id) WHERE left_at IS NULL;
CREATE INDEX lesson_presence_lesson_idx ON public.lesson_presence (lesson_id, joined_at);

CREATE TABLE public.lesson_waiting (
  school_id uuid NOT NULL,
  lesson_id uuid NOT NULL,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, student_id),
  CONSTRAINT lesson_waiting_school_lesson_fkey FOREIGN KEY (school_id, lesson_id)
    REFERENCES public.live_classes (school_id, id) ON DELETE CASCADE
);
CREATE INDEX lesson_waiting_seen_idx ON public.lesson_waiting (last_seen_at);

CREATE TABLE public.recording_consent_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  consent boolean NOT NULL,
  recorded_by uuid REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX recording_consent_history_student_idx ON public.recording_consent_history (school_id, student_id, recorded_at DESC);

ALTER TABLE public.lesson_join_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lesson_waiting ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recording_consent_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lesson_join_links, public.lesson_presence, public.lesson_waiting, public.recording_consent_history FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.lesson_join_links, public.lesson_presence, public.lesson_waiting, public.recording_consent_history TO service_role;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- N8: two lessons of one tutor must not start at the same instant. A clash that only overlaps is still a warning
-- (05 LW-2); two lessons at exactly the same start for one tutor are never wanted, and two moves into the same free slot
-- used to both succeed because each checked before the other committed.
-- The lock is taken the moment the new time is written, so the second move waits for the first to commit. The check
-- itself is deferred to the end of the transaction, so a "this and following" move that shifts a whole series by one
-- week (each lesson lands on the old time of the next) is judged on where the lessons end up.
CREATE OR REPLACE FUNCTION public.live_classes_slot_guard_lock()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lesson_slot:' || NEW.tutor_id::text, 0));
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.live_classes_slot_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IN ('scheduled', 'starting', 'ready', 'live', 'ending') AND EXISTS (
    SELECT 1 FROM public.live_classes other
    WHERE other.school_id = NEW.school_id
      AND other.tutor_id = NEW.tutor_id
      AND other.scheduled_at = NEW.scheduled_at
      AND other.id <> NEW.id
      AND other.status IN ('scheduled', 'starting', 'ready', 'live', 'ending')
  ) THEN
    RAISE EXCEPTION 'SLOT_TAKEN';
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER live_classes_slot_guard_lock
  BEFORE UPDATE OF scheduled_at, tutor_id ON public.live_classes
  FOR EACH ROW
  WHEN (OLD.scheduled_at IS DISTINCT FROM NEW.scheduled_at OR OLD.tutor_id IS DISTINCT FROM NEW.tutor_id)
  EXECUTE FUNCTION public.live_classes_slot_guard_lock();

CREATE CONSTRAINT TRIGGER live_classes_slot_guard
  AFTER UPDATE OF scheduled_at, tutor_id ON public.live_classes
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (OLD.scheduled_at IS DISTINCT FROM NEW.scheduled_at OR OLD.tutor_id IS DISTINCT FROM NEW.tutor_id)
  EXECUTE FUNCTION public.live_classes_slot_guard();

-- One history row per change of a student's recording consent (20 DM-09). Setting the same value again is not a change.
CREATE OR REPLACE FUNCTION public.student_details_consent_history()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.recording_consent IS NOT TRUE THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.recording_consent IS NOT DISTINCT FROM OLD.recording_consent THEN RETURN NEW; END IF;
  INSERT INTO public.recording_consent_history (school_id, student_id, consent, recorded_by, recorded_at)
  VALUES (NEW.school_id, NEW.student_id, NEW.recording_consent, NEW.recording_consent_by, pg_catalog.now());
  RETURN NEW;
END;
$$;

CREATE TRIGGER student_details_consent_history
  AFTER INSERT OR UPDATE OF recording_consent ON public.student_details
  FOR EACH ROW EXECUTE FUNCTION public.student_details_consent_history();

-- A recording is kept for the account's Keep recordings for (12 CFG-L, default 90 days) from the moment it is ready.
CREATE OR REPLACE FUNCTION public.live_class_recordings_retention()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_days integer;
BEGIN
  IF NEW.status = 'ready' AND NEW.delete_after IS NULL AND NEW.deleted_at IS NULL THEN
    SELECT COALESCE(school.keep_recordings_days, 90) INTO v_days
    FROM public.live_classes lesson JOIN public.schools school ON school.id = lesson.school_id
    WHERE lesson.id = NEW.live_class_id;
    NEW.delete_after := pg_catalog.now() + COALESCE(v_days, 90) * interval '1 day';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER live_class_recordings_retention
  BEFORE INSERT OR UPDATE OF status ON public.live_class_recordings
  FOR EACH ROW EXECUTE FUNCTION public.live_class_recordings_retention();

-- ---------------------------------------------------------------------------
-- Recording consent (00 section 14d, 07 CR-01)
-- ---------------------------------------------------------------------------

-- Recorded only when the account records lessons and every student on the lesson has consent. A lesson whose students
-- are not managed yet (an older lesson) counts the students enrolled on its course. A lesson with nobody on it has nobody
-- who consented, so it is not recorded (consent_missing with no names).
CREATE OR REPLACE FUNCTION public.lesson_recording_decision(p_school_id uuid, p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lesson public.live_classes%ROWTYPE;
  v_record boolean;
  v_students uuid[];
  v_missing uuid[];
BEGIN
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  SELECT COALESCE(school.record_lessons, true) INTO v_record FROM public.schools school WHERE school.id = p_school_id;
  IF v_record IS NOT TRUE THEN
    RETURN pg_catalog.jsonb_build_object('decision', 'recording_off', 'missing_student_ids', '[]'::jsonb);
  END IF;

  IF v_lesson.students_managed THEN
    v_students := ARRAY(SELECT member.student_id FROM public.lesson_students member
                        WHERE member.lesson_id = p_lesson_id AND member.school_id = p_school_id AND member.removed_at IS NULL);
  ELSE
    v_students := ARRAY(SELECT DISTINCT enrolment.student_id FROM public.enrolments enrolment
                        WHERE enrolment.school_id = p_school_id AND enrolment.course_id = v_lesson.course_id);
  END IF;
  IF pg_catalog.cardinality(v_students) = 0 THEN
    RETURN pg_catalog.jsonb_build_object('decision', 'consent_missing', 'missing_student_ids', '[]'::jsonb);
  END IF;

  v_missing := ARRAY(
    SELECT student FROM pg_catalog.unnest(v_students) AS student
    WHERE NOT EXISTS (SELECT 1 FROM public.student_details details
                      WHERE details.school_id = p_school_id AND details.student_id = student AND details.recording_consent)
    ORDER BY student
  );
  IF pg_catalog.cardinality(v_missing) > 0 THEN
    RETURN pg_catalog.jsonb_build_object('decision', 'consent_missing', 'missing_student_ids', pg_catalog.to_jsonb(v_missing));
  END IF;
  RETURN pg_catalog.jsonb_build_object('decision', 'recorded', 'missing_student_ids', '[]'::jsonb);
END;
$$;

-- Works out the decision and keeps it on the lesson (called at entry, at start and at restart).
CREATE OR REPLACE FUNCTION public.decide_lesson_recording(p_school_id uuid, p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb := public.lesson_recording_decision(p_school_id, p_lesson_id);
BEGIN
  UPDATE public.live_classes
  SET recording_decision = v_result ->> 'decision',
      recording_missing_student_ids = ARRAY(SELECT pg_catalog.jsonb_array_elements_text(v_result -> 'missing_student_ids')::uuid),
      recording_decided_at = pg_catalog.now()
  WHERE id = p_lesson_id AND school_id = p_school_id;
  RETURN v_result;
END;
$$;

-- ---------------------------------------------------------------------------
-- Join links (05 LP-05, 07 CR-05)
-- ---------------------------------------------------------------------------

-- Makes a person's link for a lesson, and stops the one they had (Get a new link). The caller (the API) made the token
-- from the link's id and a server secret (so Copy can show the link again), and passes the id and the hash. A student must be on the lesson; the tutor and admin links are for the lesson's own tutor
-- and for admins. Who may ask is checked by the API; this only protects the data.
CREATE OR REPLACE FUNCTION public.issue_lesson_join_link(
  p_school_id uuid,
  p_actor_id uuid,
  p_lesson_id uuid,
  p_person_id uuid,
  p_role text,
  p_link_id uuid,
  p_token_hash text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_old uuid;
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_actor = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_role NOT IN ('student', 'tutor', 'admin_lead', 'admin_watch') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_role = 'student' AND NOT (
    CASE WHEN v_lesson.students_managed
      THEN EXISTS (SELECT 1 FROM public.lesson_students member WHERE member.lesson_id = p_lesson_id AND member.student_id = p_person_id AND member.removed_at IS NULL)
      ELSE EXISTS (SELECT 1 FROM public.enrolments enrolment WHERE enrolment.school_id = p_school_id AND enrolment.course_id = v_lesson.course_id AND enrolment.student_id = p_person_id)
    END) THEN
    RAISE EXCEPTION 'LINK_PERSON_NOT_ON_LESSON';
  END IF;
  IF p_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_person_id THEN RAISE EXCEPTION 'LINK_PERSON_NOT_ON_LESSON'; END IF;

  UPDATE public.lesson_join_links SET revoked_at = pg_catalog.now()
  WHERE lesson_id = p_lesson_id AND person_id = p_person_id AND role = p_role AND revoked_at IS NULL
  RETURNING id INTO v_old;

  INSERT INTO public.lesson_join_links (id, school_id, lesson_id, person_id, role, token_hash, created_by)
  VALUES (p_link_id, p_school_id, p_lesson_id, p_person_id, p_role, p_token_hash, p_actor_id)
  RETURNING id INTO v_id;

  IF v_old IS NOT NULL THEN
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, student_id, details)
    VALUES (p_school_id, p_lesson_id, 'link_replaced', p_actor_id, CASE WHEN p_role = 'student' THEN p_person_id END,
            pg_catalog.jsonb_build_object('role', p_role));
  END IF;
  RETURN v_id;
END;
$$;

-- Whether a link may be used now, from the lesson (05 LP-05):
--   * a replaced link never works; a cancelled lesson or a removed student stops it (Undo brings it back);
--   * until the lesson starts it works until 2 hours after the scheduled end;
--   * once the lesson started, it works while the lesson runs and until 2 hours after the actual end (a restart moves that);
--   * a link that had run out works again when the lesson starts.
-- Returns {valid, reason, link_id, lesson_id, school_id, person_id, role, lesson_status, started}. reason is one of
-- unknown, replaced, cancelled, removed, expired when valid is false.
CREATE OR REPLACE FUNCTION public.lesson_link_state(p_token_hash text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_link public.lesson_join_links%ROWTYPE;
  v_lesson public.live_classes%ROWTYPE;
  v_ref timestamptz;
  v_reason text;
  v_on boolean := true;
BEGIN
  SELECT * INTO v_link FROM public.lesson_join_links WHERE token_hash = p_token_hash;
  IF NOT FOUND THEN RETURN pg_catalog.jsonb_build_object('valid', false, 'reason', 'unknown'); END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = v_link.lesson_id;
  IF v_link.revoked_at IS NOT NULL THEN v_reason := 'replaced';
  ELSIF v_lesson.status = 'cancelled' THEN v_reason := 'cancelled';
  ELSE
    IF v_link.role = 'student' THEN
      v_on := CASE WHEN v_lesson.students_managed
        THEN EXISTS (SELECT 1 FROM public.lesson_students member WHERE member.lesson_id = v_lesson.id AND member.student_id = v_link.person_id AND member.removed_at IS NULL)
        ELSE EXISTS (SELECT 1 FROM public.enrolments enrolment WHERE enrolment.school_id = v_lesson.school_id AND enrolment.course_id = v_lesson.course_id AND enrolment.student_id = v_link.person_id)
      END;
    END IF;
    IF NOT v_on THEN v_reason := 'removed';
    ELSIF v_lesson.status IN ('starting', 'ready', 'live', 'ending') OR (v_lesson.lesson_started_at IS NOT NULL AND v_lesson.ended_at IS NULL) THEN
      v_reason := NULL;
    ELSE
      v_ref := COALESCE(v_lesson.ended_at, v_lesson.scheduled_at + v_lesson.duration_minutes * interval '1 minute');
      IF pg_catalog.now() > v_ref + interval '2 hours' THEN v_reason := 'expired'; END IF;
    END IF;
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'valid', v_reason IS NULL, 'reason', v_reason, 'link_id', v_link.id, 'lesson_id', v_lesson.id, 'school_id', v_lesson.school_id,
    'person_id', v_link.person_id, 'role', v_link.role, 'lesson_status', v_lesson.status, 'started', v_lesson.lesson_started_at IS NOT NULL);
END;
$$;

-- One connection per person (07 CR-05). Returns {claimed, held}. With p_replace false and another device in the lesson,
-- nothing changes except other_device_opened_at (the tutor's notice) and claimed is false. With p_replace true the new device
-- takes over; the old one finds its connection id no longer matches. A connection that has not been seen for 90 seconds is
-- free.
CREATE OR REPLACE FUNCTION public.claim_lesson_connection(p_link_id uuid, p_connection_id uuid, p_replace boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_link public.lesson_join_links%ROWTYPE;
  v_held boolean;
BEGIN
  SELECT * INTO v_link FROM public.lesson_join_links WHERE id = p_link_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  v_held := v_link.active_connection_id IS NOT NULL
    AND v_link.active_connection_id <> p_connection_id
    AND v_link.active_connection_seen_at > pg_catalog.now() - interval '90 seconds';
  IF v_held AND NOT COALESCE(p_replace, false) THEN
    UPDATE public.lesson_join_links SET other_device_opened_at = pg_catalog.now() WHERE id = p_link_id;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, student_id, details)
    VALUES (v_link.school_id, v_link.lesson_id, 'link_opened_elsewhere', CASE WHEN v_link.role = 'student' THEN v_link.person_id END,
            pg_catalog.jsonb_build_object('role', v_link.role));
    RETURN pg_catalog.jsonb_build_object('claimed', false, 'held', true);
  END IF;
  UPDATE public.lesson_join_links
  SET active_connection_id = p_connection_id, active_connection_seen_at = pg_catalog.now(),
      last_opened_at = pg_catalog.now(), open_count = open_count + 1
  WHERE id = p_link_id;
  RETURN pg_catalog.jsonb_build_object('claimed', true, 'held', v_held);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_lesson_connection(p_link_id uuid, p_connection_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.lesson_join_links SET active_connection_id = NULL, active_connection_seen_at = NULL
  WHERE id = p_link_id AND active_connection_id = p_connection_id;
$$;

-- ---------------------------------------------------------------------------
-- Start, end, restart (07 CR-01, CR-06)
-- ---------------------------------------------------------------------------

-- Who may start, end or restart: the lesson's tutor, or an admin (who leads; an admin never counts as the tutor).
CREATE OR REPLACE FUNCTION public.start_lesson(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_first boolean;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  -- The room must exist (the tutor entered), or the lesson already runs.
  IF v_lesson.status NOT IN ('ready', 'live') THEN RAISE EXCEPTION 'LESSON_NOT_STARTABLE'; END IF;
  v_first := v_lesson.lesson_started_at IS NULL;
  IF v_first THEN
    UPDATE public.live_classes
    SET lesson_started_at = pg_catalog.now(), lesson_started_by = p_actor_id,
        started_at = COALESCE(started_at, pg_catalog.now())
    WHERE id = p_lesson_id;
    INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
    VALUES (p_school_id, p_lesson_id, 'started', p_actor_id, pg_catalog.jsonb_build_object('as', v_role));
  END IF;
  RETURN pg_catalog.jsonb_build_object('first_start', v_first,
    'started_at', (SELECT lesson_started_at FROM public.live_classes WHERE id = p_lesson_id));
END;
$$;

-- Marks the lesson as ending. The room closing (webhook or reconciler) completes it. p_automatic is true when Kanvise ends
-- it because everyone left (ended by nobody; a restart is offered for 60 minutes).
CREATE OR REPLACE FUNCTION public.end_lesson(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_automatic boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text;
  v_lesson public.live_classes%ROWTYPE;
BEGIN
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF NOT COALESCE(p_automatic, false) THEN
    v_role := public.lesson_actor_role(p_school_id, p_actor_id);
    IF v_role IS NULL OR (v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  END IF;
  IF v_lesson.status = 'ending' THEN
    RETURN pg_catalog.jsonb_build_object('ending', true, 'already', true);
  END IF;
  IF v_lesson.status NOT IN ('ready', 'live') THEN RAISE EXCEPTION 'LESSON_NOT_RUNNING'; END IF;
  UPDATE public.live_classes
  SET status = 'ending', provider_room_checked_at = pg_catalog.now(),
      ended_by = CASE WHEN COALESCE(p_automatic, false) THEN NULL ELSE p_actor_id END,
      ended_automatically_at = CASE WHEN COALESCE(p_automatic, false) THEN pg_catalog.now() END,
      restart_until = CASE WHEN COALESCE(p_automatic, false) AND lesson_started_at IS NOT NULL THEN pg_catalog.now() + interval '60 minutes' END
  WHERE id = p_lesson_id;
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, CASE WHEN COALESCE(p_automatic, false) THEN 'ended_automatically' ELSE 'ended' END,
          CASE WHEN COALESCE(p_automatic, false) THEN NULL ELSE p_actor_id END, '{}'::jsonb);
  RETURN pg_catalog.jsonb_build_object('ending', true, 'already', false, 'automatic', COALESCE(p_automatic, false));
END;
$$;

-- Restart after an automatic end, for 60 minutes, until a summary is started (07 CR-06). The lesson goes back to
-- scheduled with a fresh room generation (the API then opens the room, as for any entry), started stays set, so students
-- are let straight in. The recording, if there is one, moves to its next version when the new part is added.
CREATE OR REPLACE FUNCTION public.restart_lesson(p_school_id uuid, p_actor_id uuid, p_lesson_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  -- A lesson the tutor ended, or one that never started, cannot be restarted.
  IF v_lesson.status NOT IN ('completed', 'interrupted') OR v_lesson.ended_automatically_at IS NULL OR v_lesson.restart_until IS NULL THEN
    RAISE EXCEPTION 'RESTART_NOT_AVAILABLE';
  END IF;
  IF pg_catalog.now() > v_lesson.restart_until THEN RAISE EXCEPTION 'RESTART_EXPIRED'; END IF;
  IF EXISTS (SELECT 1 FROM public.live_class_recaps recap WHERE recap.live_class_id = p_lesson_id
             AND (recap.published_at IS NOT NULL OR recap.closed_without_summary OR COALESCE(recap.draft_body, '') <> '')) THEN
    RAISE EXCEPTION 'RESTART_EXPIRED';
  END IF;
  UPDATE public.live_classes
  SET status = 'scheduled', ended_at = NULL, ended_automatically_at = NULL, restart_until = NULL, ended_by = NULL,
      provider_generation = provider_generation + 1, provider_room_id = NULL, provider_room_status = 'ended',
      provider_room_checked_at = pg_catalog.now()
  WHERE id = p_lesson_id;
  UPDATE public.live_class_recordings SET version = version + 1 WHERE live_class_id = p_lesson_id AND deleted_at IS NULL;
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, 'restarted', p_actor_id, '{}'::jsonb);
  RETURN pg_catalog.jsonb_build_object('restarted', true, 'generation', v_lesson.provider_generation + 1);
END;
$$;

-- ---------------------------------------------------------------------------
-- No summary needed (08 SM-07)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.close_lesson_without_summary(
  p_school_id uuid, p_actor_id uuid, p_lesson_id uuid, p_reason text, p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := public.lesson_actor_role(p_school_id, p_actor_id);
  v_lesson public.live_classes%ROWTYPE;
  v_note text := NULLIF(pg_catalog.btrim(COALESCE(p_note, '')), '');
BEGIN
  IF v_role IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF p_reason IS NOT NULL AND p_reason NOT IN ('trial', 'cut_short', 'covered', 'other') THEN RAISE EXCEPTION 'INVALID_REASON'; END IF;
  IF v_note IS NOT NULL AND (p_reason IS DISTINCT FROM 'other' OR pg_catalog.char_length(v_note) > 200) THEN RAISE EXCEPTION 'INVALID_REASON'; END IF;
  SELECT * INTO v_lesson FROM public.live_classes WHERE id = p_lesson_id AND school_id = p_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'LESSON_NOT_FOUND'; END IF;
  IF v_role = 'tutor' AND v_lesson.tutor_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF v_lesson.status NOT IN ('completed', 'interrupted') THEN RAISE EXCEPTION 'LESSON_NOT_RUNNING'; END IF;
  IF v_lesson.course_id IS NULL THEN RAISE EXCEPTION 'LESSON_NOT_RUNNING'; END IF;

  INSERT INTO public.live_class_recaps
    (live_class_id, school_id, course_id, tutor_id, status, published_at, closed_without_summary, closed_reason, closed_note, closed_by)
  VALUES
    (p_lesson_id, p_school_id, v_lesson.course_id, v_lesson.tutor_id, 'published', pg_catalog.now(), true, p_reason, v_note, p_actor_id)
  ON CONFLICT (live_class_id) DO UPDATE
    SET status = 'published', published_at = COALESCE(public.live_class_recaps.published_at, pg_catalog.now()),
        closed_without_summary = true, closed_reason = EXCLUDED.closed_reason, closed_note = EXCLUDED.closed_note,
        closed_by = EXCLUDED.closed_by, updated_at = pg_catalog.now()
    WHERE NOT public.live_class_recaps.closed_without_summary AND public.live_class_recaps.published_at IS NULL;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.live_class_recaps WHERE live_class_id = p_lesson_id AND closed_without_summary) THEN
    -- A summary is already published: nothing to close.
    RAISE EXCEPTION 'LESSON_NOT_RUNNING';
  END IF;
  INSERT INTO public.lesson_activity (school_id, lesson_id, event, actor_id, details)
  VALUES (p_school_id, p_lesson_id, 'summary_closed', p_actor_id, pg_catalog.jsonb_build_object('reason', p_reason));
  RETURN pg_catalog.jsonb_build_object('closed', true, 'reason', p_reason);
END;
$$;

-- ---------------------------------------------------------------------------
-- Erasing a student (06 STU-11): also their links, waiting rows and consent history.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.erase_student_lesson_data(p_school_id uuid, p_student_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_students integer;
  v_activity integer;
BEGIN
  DELETE FROM public.lesson_students WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_students = ROW_COUNT;
  UPDATE public.lesson_activity SET student_id = NULL WHERE school_id = p_school_id AND student_id = p_student_id;
  GET DIAGNOSTICS v_activity = ROW_COUNT;
  DELETE FROM public.lesson_join_links WHERE school_id = p_school_id AND person_id = p_student_id;
  DELETE FROM public.lesson_waiting WHERE school_id = p_school_id AND student_id = p_student_id;
  DELETE FROM public.recording_consent_history WHERE school_id = p_school_id AND student_id = p_student_id;
  RETURN pg_catalog.jsonb_build_object('lesson_students', v_students, 'lesson_activity', v_activity);
END;
$$;

REVOKE ALL ON FUNCTION public.live_classes_slot_guard_lock() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.live_classes_slot_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.student_details_consent_history() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.live_class_recordings_retention() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_recording_decision(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.decide_lesson_recording(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.issue_lesson_join_link(uuid, uuid, uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lesson_link_state(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_lesson_connection(uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_lesson_connection(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_lesson(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.end_lesson(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restart_lesson(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.close_lesson_without_summary(uuid, uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erase_student_lesson_data(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_recording_decision(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.decide_lesson_recording(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.issue_lesson_join_link(uuid, uuid, uuid, uuid, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.lesson_link_state(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_lesson_connection(uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_lesson_connection(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.start_lesson(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.end_lesson(uuid, uuid, uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.restart_lesson(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.close_lesson_without_summary(uuid, uuid, uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erase_student_lesson_data(uuid, uuid) TO service_role;
