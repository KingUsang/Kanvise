-- Step 9 account invitation and course-assignment notification intents (NTF-101--111).
--
-- These triggers only enqueue durable intent. The worker re-reads invitation,
-- membership, course and enrolment state immediately before delivery, so a
-- revoked or stale source cannot notify a former account member. NTF-102 is
-- intentionally scheduled only when a future invitation issuer supplies a
-- safe reissue URL in metadata; the current one-time-token issuer does not
-- persist raw tokens and must not be weakened to make a reminder link.

ALTER TABLE public.account_invitations
  ADD COLUMN IF NOT EXISTS reminder_sent_at timestamptz;

ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'payment_confirmed', 'enrolment_confirmed',
  'submission_graded', 'mock_fully_graded', 'class_cancelled', 'class_recap_ready',
  'lesson_reminder', 'lesson_reminder_day', 'lesson_started', 'student_waiting', 'lesson_not_started', 'lesson_remind',
  'starting_check_sent', 'starting_check_reminder', 'starting_check_finished', 'lesson_start_reminder',
  'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed', 'student_added_to_lesson', 'student_removed_from_lesson',
  'lesson_summary_completed', 'lesson_summary_edited', 'lesson_missed', 'summary_to_write', 'recording_ready', 'recording_failed',
  'homework_set', 'homework_due_changed', 'homework_reminded', 'homework_handed_in', 'homework_marked', 'homework_redo',
  'quiz_set', 'quiz_finished',
  'student_invitation_reminder', 'student_invitation_accepted', 'staff_invitation_accepted',
  'account_access_removed', 'course_assigned', 'course_tutor_changed'
));

ALTER TABLE public.push_deliveries DROP CONSTRAINT IF EXISTS push_deliveries_event_type_check;
ALTER TABLE public.push_deliveries ADD CONSTRAINT push_deliveries_event_type_check CHECK (event_type IN (
  'live_class_reminder', 'assignment_deadline', 'mock_published', 'submission_graded', 'mock_fully_graded',
  'class_cancelled', 'class_recap_ready', 'lesson_reminder', 'lesson_reminder_day', 'lesson_started',
  'student_waiting', 'lesson_not_started', 'lesson_remind', 'starting_check_sent', 'starting_check_reminder',
  'starting_check_finished', 'lesson_start_reminder', 'lesson_scheduled', 'lesson_rescheduled', 'lesson_series_changed',
  'student_added_to_lesson', 'student_removed_from_lesson', 'lesson_summary_completed', 'lesson_summary_edited',
  'lesson_missed', 'summary_to_write', 'recording_ready', 'recording_failed',
  'homework_set', 'homework_due_changed', 'homework_reminded', 'homework_handed_in', 'homework_marked', 'homework_redo',
  'quiz_set', 'quiz_finished',
  'student_invitation_reminder', 'student_invitation_accepted', 'staff_invitation_accepted',
  'account_access_removed', 'course_assigned', 'course_tutor_changed'
));

CREATE OR REPLACE FUNCTION public.queue_account_invitation_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_kind text;
  v_key text;
  v_payload jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- A reminder may only be queued when a trusted issuer has supplied a
    -- replacement URL. Never reconstruct or persist the one-time token here.
    IF NEW.role = 'student'
      AND coalesce((NEW.metadata ->> 'not_sent'), 'false') <> 'true'
      AND nullif(NEW.metadata ->> 'reminder_url', '') IS NOT NULL THEN
      PERFORM public.enqueue_step9_notification(
        'notify_account_lifecycle',
        'student_invitation_reminder:' || NEW.id::text,
        jsonb_build_object('schoolId', NEW.school_id, 'kind', 'student_invitation_reminder', 'invitationId', NEW.id),
        NEW.created_at + interval '72 hours'
      );
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM 'accepted' AND NEW.status = 'accepted' THEN
    IF NEW.role = 'student' THEN
      v_kind := 'student_invitation_accepted';
    ELSIF NEW.role IN ('tutor', 'admin') THEN
      v_kind := 'staff_invitation_accepted';
    END IF;
    IF v_kind IS NOT NULL THEN
      v_key := v_kind || ':' || NEW.school_id::text || ':' || NEW.id::text;
      v_payload := jsonb_build_object(
        'schoolId', NEW.school_id, 'kind', v_kind, 'invitationId', NEW.id,
        'personId', NEW.student_profile_id, 'authUserId', NEW.supabase_auth_id
      );
      PERFORM public.enqueue_step9_notification('notify_account_lifecycle', v_key, v_payload);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS account_invitation_notification_outbox ON public.account_invitations;
CREATE TRIGGER account_invitation_notification_outbox
AFTER INSERT OR UPDATE OF status ON public.account_invitations
FOR EACH ROW EXECUTE FUNCTION public.queue_account_invitation_notification();

CREATE OR REPLACE FUNCTION public.queue_account_membership_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'active' AND NEW.status IN ('revoked', 'suspended')
    AND OLD.role IN ('admin', 'tutor') THEN
    PERFORM public.enqueue_step9_notification(
      'notify_account_lifecycle',
      'account_access_removed:' || NEW.school_id::text || ':' || NEW.person_id::text || ':' || NEW.updated_at::text,
      jsonb_build_object(
        'schoolId', NEW.school_id, 'kind', 'account_access_removed', 'personId', NEW.person_id, 'role', NEW.role
      )
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS account_membership_notification_outbox ON public.account_memberships;
CREATE TRIGGER account_membership_notification_outbox
AFTER UPDATE OF status ON public.account_memberships
FOR EACH ROW EXECUTE FUNCTION public.queue_account_membership_notification();

-- The legacy removal RPC clears user_profiles.school_id before older branches
-- update account_memberships. Reconcile that compatibility path into the
-- canonical membership row so NTF-108/109 has a durable, account-scoped event.
CREATE OR REPLACE FUNCTION public.revoke_staff_membership_on_profile_detach()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.school_id IS NOT NULL AND NEW.school_id IS NULL AND OLD.role IN ('admin', 'tutor') THEN
    UPDATE public.account_memberships
    SET status = 'revoked', revoked_at = pg_catalog.now(), updated_at = pg_catalog.now()
    WHERE person_id = NEW.id AND school_id = OLD.school_id AND status = 'active';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profile_detach_membership_notification ON public.user_profiles;
CREATE TRIGGER profile_detach_membership_notification
AFTER UPDATE OF school_id ON public.user_profiles
FOR EACH ROW EXECUTE FUNCTION public.revoke_staff_membership_on_profile_detach();

CREATE OR REPLACE FUNCTION public.queue_course_assignment_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_group record;
  v_key text;
BEGIN
  -- A statement-level transition table preserves one user action when the
  -- course command inserts several courses for the same Tutor. Self-assigned
  -- rows are excluded here and rechecked by the worker before delivery.
  FOR v_group IN
    SELECT school_id, tutor_id, assigned_by,
           pg_catalog.jsonb_agg(id::text ORDER BY id) AS assignment_ids
    FROM new_rows
    WHERE tutor_id IS DISTINCT FROM assigned_by
    GROUP BY school_id, tutor_id, assigned_by
  LOOP
    v_key := 'course_assigned:' || v_group.school_id::text || ':' || v_group.tutor_id::text || ':' ||
      md5(v_group.assignment_ids::text);
    PERFORM public.enqueue_step9_notification(
      'notify_account_lifecycle',
      v_key,
      jsonb_build_object(
        'schoolId', v_group.school_id, 'kind', 'course_assigned',
        'tutorId', v_group.tutor_id, 'assignmentIds', v_group.assignment_ids
      )
    );
  END LOOP;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS course_assignment_notification_outbox ON public.tutor_course_assignments;
CREATE TRIGGER course_assignment_notification_outbox
AFTER INSERT ON public.tutor_course_assignments
REFERENCING NEW TABLE AS new_rows
FOR EACH STATEMENT EXECUTE FUNCTION public.queue_course_assignment_notification();

-- NTF-111 is a separate transition from NTF-110. When a statement creates the
-- first non-self Tutor assignment for a course, notify that course's Students;
-- adding another Tutor beside an existing one must not create a duplicate
-- Student alert. The transition table lets this remain correct for bulk
-- inserts, while the assignment id makes retries idempotent through the
-- durable_jobs dedupe constraint.
CREATE OR REPLACE FUNCTION public.queue_course_tutor_changed_notification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_group record;
  v_key text;
BEGIN
  FOR v_group IN
    SELECT DISTINCT ON (inserted.school_id, inserted.course_id)
      inserted.school_id, inserted.course_id, inserted.tutor_id, inserted.id AS assignment_id
    FROM new_tutor_rows AS inserted
    WHERE inserted.tutor_id IS DISTINCT FROM inserted.assigned_by
      AND NOT EXISTS (
        SELECT 1
        FROM public.tutor_course_assignments AS prior
        WHERE prior.school_id = inserted.school_id
          AND prior.course_id = inserted.course_id
          AND NOT EXISTS (
            SELECT 1
            FROM new_tutor_rows AS current_insert
            WHERE current_insert.id = prior.id
          )
      )
    ORDER BY inserted.school_id, inserted.course_id, inserted.id
  LOOP
    v_key := 'course_tutor_changed:' || v_group.school_id::text || ':' ||
      v_group.course_id::text || ':' || v_group.assignment_id::text;
    PERFORM public.enqueue_step9_notification(
      'notify_account_lifecycle',
      v_key,
      jsonb_build_object(
        'schoolId', v_group.school_id, 'kind', 'course_tutor_changed',
        'courseId', v_group.course_id, 'tutorId', v_group.tutor_id
      )
    );
  END LOOP;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS course_tutor_changed_notification_outbox ON public.tutor_course_assignments;
CREATE TRIGGER course_tutor_changed_notification_outbox
AFTER INSERT ON public.tutor_course_assignments
REFERENCING NEW TABLE AS new_tutor_rows
FOR EACH STATEMENT EXECUTE FUNCTION public.queue_course_tutor_changed_notification();

REVOKE ALL ON FUNCTION public.queue_account_invitation_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_account_membership_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.revoke_staff_membership_on_profile_detach() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_course_assignment_notification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_course_tutor_changed_notification() FROM PUBLIC, anon, authenticated;
