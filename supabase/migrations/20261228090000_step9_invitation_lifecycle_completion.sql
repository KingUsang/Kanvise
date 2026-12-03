-- Step 9 invitation lifecycle completion (NTF-102).
--
-- Invitation links are opaque one-time tokens. The reminder worker may rotate
-- the hash and receive a fresh token in-process, but the raw token is never
-- stored in account_invitations or durable_jobs. Existing NTF-104/105/107
-- route sends and NTF-103/106/108/109 lifecycle triggers remain unchanged.

CREATE OR REPLACE FUNCTION public.prepare_student_invitation_reminder(
  p_invitation_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation public.account_invitations%ROWTYPE;
  v_key text;
BEGIN
  SELECT * INTO v_invitation
  FROM public.account_invitations
  WHERE id = p_invitation_id
  FOR UPDATE;

  IF NOT FOUND
    OR v_invitation.role <> 'student'
    OR v_invitation.status <> 'pending'
    OR v_invitation.reminder_sent_at IS NOT NULL
    OR v_invitation.expires_at <= pg_catalog.now()
    OR coalesce((v_invitation.metadata ->> 'not_sent'), 'false') = 'true'
    OR v_invitation.student_profile_id IS NULL
    OR v_invitation.email IS NULL THEN
    RETURN NULL;
  END IF;

  -- A provider-accepted reminder may have completed delivery but lost the
  -- final marker write. Do not rotate its already-sent link on retry.
  v_key := 'student_invitation_reminder:' || v_invitation.id::text || ':' || v_invitation.student_profile_id::text;
  IF EXISTS (
    SELECT 1
    FROM public.email_deliveries
    WHERE idempotency_key = v_key
      AND (status = 'sent' OR delivery_state IN ('accepted', 'delivered'))
  ) THEN
    UPDATE public.account_invitations
    SET reminder_sent_at = pg_catalog.now(), updated_at = pg_catalog.now()
    WHERE id = v_invitation.id AND reminder_sent_at IS NULL;
    RETURN pg_catalog.jsonb_build_object('already_sent', true, 'id', v_invitation.id);
  END IF;

  UPDATE public.account_invitations
  SET token_hash = p_token_hash,
      expires_at = p_expires_at,
      updated_at = pg_catalog.now()
  WHERE id = v_invitation.id AND status = 'pending' AND reminder_sent_at IS NULL;

  RETURN pg_catalog.jsonb_build_object(
    'already_sent', false,
    'id', v_invitation.id,
    'school_id', v_invitation.school_id,
    'invited_by', v_invitation.invited_by,
    'student_profile_id', v_invitation.student_profile_id,
    'email', v_invitation.email,
    'expires_at', p_expires_at,
    'metadata', v_invitation.metadata
  );
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_student_invitation_reminder(uuid, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_student_invitation_reminder(uuid, text, timestamptz) TO service_role;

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
    -- NTF-102 is scheduled for every emailed Student invitation. The worker
    -- rechecks pending/expiry/removal state and safely rotates the one-time
    -- token only when the 72-hour reminder is actually due.
    IF NEW.role = 'student'
      AND NEW.status = 'pending'
      AND NEW.email IS NOT NULL
      AND coalesce((NEW.metadata ->> 'not_sent'), 'false') <> 'true' THEN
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

REVOKE ALL ON FUNCTION public.queue_account_invitation_notification() FROM PUBLIC, anon, authenticated;
