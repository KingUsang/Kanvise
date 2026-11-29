import { supabase } from '../lib/supabase'
import { enqueueKaviRecordingPipelineSafe } from '../kavi/jobs/recording-summary'
import { notifyClassRecapPublished } from '../notifications/triggers'
import { plugNmeet } from '../plugnmeet/client'
import { workerId } from './durable-jobs'

type RecordingJob = {
  id: string
  job_type: 'recording_finalize'
  live_class_id: string
  payload: Record<string, unknown>
  attempts: number
}

type RecordingContext = {
  id: string
  school_id: string
  course_id: string | null
  tutor_id: string
  title: string
  provider_room_id: string | null
  classroom_provider: string
}

async function loadContext(classId: string): Promise<RecordingContext> {
  const { data, error } = await (supabase as any)
    .from('live_classes')
    .select('id, school_id, course_id, tutor_id, title, provider_room_id, classroom_provider')
    .eq('id', classId)
    .maybeSingle()
  if (error || !data) throw error || new Error('Live class not found')
  if (data.classroom_provider !== 'plugnmeet') {
    throw new Error('Only PlugNmeet classes can be processed')
  }
  return data as RecordingContext
}

async function finalizeRecording(job: RecordingJob) {
  const liveClass = await loadContext(job.live_class_id)
  const { data: segments, error } = await (supabase as any)
    .from('live_class_recording_segments')
    .select('provider_recording_id, r2_file_key, content_type, file_size_bytes, checksum, ended_at')
    .eq('live_class_id', liveClass.id)
    .eq('status', 'uploaded')
    .order('created_at', { ascending: true })
  if (error) throw error
  if (!segments?.length) throw new Error('Waiting for recorder upload')

  if (segments.length === 1) {
    const segment = segments[0]
    const { data: savedRecording, error: recordingError } = await (supabase as any)
      .from('live_class_recordings')
      .upsert(
        {
          live_class_id: liveClass.id,
          provider_recording_id: segment.provider_recording_id,
          r2_file_key: segment.r2_file_key,
          status: 'ready',
          content_type: segment.content_type,
          file_size_bytes: segment.file_size_bytes,
          checksum: segment.checksum,
          ended_at: segment.ended_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'live_class_id' },
      )
      .select('id, recording_version, delete_after')
      .maybeSingle()
    if (recordingError) throw recordingError

    if (liveClass.course_id && savedRecording?.id) {
      await enqueueKaviRecordingPipelineSafe({
        schoolId: liveClass.school_id,
        lessonId: liveClass.id,
        recordingId: String(savedRecording.id),
        recordingVersion:
          typeof savedRecording.recording_version === 'number'
            ? savedRecording.recording_version
            : 1,
        deleteAfter:
          typeof savedRecording.delete_after === 'string' ? savedRecording.delete_after : null,
      })
    }
    return false
  }

  await plugNmeet.mergeRecordings({
    room_id: String(liveClass.provider_room_id),
    recording_ids: segments.map((segment: any) => segment.provider_recording_id),
  })
  // PlugNmeet sends recording_proceeded when its asynchronous merge finishes.
  // That event assigns the merged record ID; its recorder hook then supplies
  // the verified R2 object before any student can view it.
  await (supabase as any)
    .from('live_class_jobs')
    .update({
      status: 'waiting',
      payload: { merge_requested: true },
      locked_by: null,
      locked_until: null,
    })
    .eq('id', job.id)
  return true
}

const RECORDING_LEASE_SECONDS = 30 * 60
const RECORDING_MAX_ATTEMPTS = 3

/**
 * Finalizes multi-segment or single-segment PlugNmeet video recordings into
 * `live_class_recordings` (`status = 'ready'`).
 *
 * Note: The legacy unconsented `recording_process` AI recap step has been
 * replaced by Kavi's consent- and duration-gated `kavi_transcribe` +
 * `kavi_summary_draft` durable jobs (`api/src/kavi/jobs/recording-summary.ts`,
 * `20 DM-24`).
 */
export async function runLiveClassRecordingJob(now = new Date(), limit = 3) {
  const nowIso = now.toISOString()
  const { data: jobs, error } = await (supabase as any)
    .from('live_class_jobs')
    .select('id, job_type, live_class_id, payload, attempts, status')
    .eq('job_type', 'recording_finalize')
    .or(
      `and(status.eq.pending,available_at.lte.${nowIso}),and(status.eq.running,or(locked_until.is.null,locked_until.lt.${nowIso}))`,
    )
    .order('created_at', { ascending: true })
    .limit(limit)
  if (error) throw error

  let processed = 0
  let failures = 0

  for (const job of (jobs || []) as (RecordingJob & { status: string })[]) {
    if (job.status === 'running' && (job.attempts || 0) >= RECORDING_MAX_ATTEMPTS) {
      await (supabase as any)
        .from('live_class_jobs')
        .update({
          status: 'failed',
          last_error: 'Worker lease expired after the final attempt',
          locked_by: null,
          locked_until: null,
        })
        .eq('id', job.id)
        .eq('status', 'running')
        .eq('attempts', job.attempts)
      failures += 1
      continue
    }

    const { data: claimed } = await (supabase as any)
      .from('live_class_jobs')
      .update({
        status: 'running',
        attempts: (job.attempts || 0) + 1,
        locked_by: workerId,
        locked_until: new Date(now.getTime() + RECORDING_LEASE_SECONDS * 1000).toISOString(),
      })
      .eq('id', job.id)
      .eq('status', job.status)
      .eq('attempts', job.attempts || 0)
      .select('id')
      .maybeSingle()
    if (!claimed) continue

    try {
      const waitingForMerge = await finalizeRecording(job)
      if (waitingForMerge) {
        processed += 1
        continue
      }
      const { error: completeError } = await (supabase as any)
        .from('live_class_jobs')
        .update({
          status: 'complete',
          completed_at: new Date().toISOString(),
          last_error: null,
          locked_by: null,
          locked_until: null,
        })
        .eq('id', job.id)
      if (completeError) {
        console.error('[recording] could not record job completion', {
          jobId: job.id,
          error: completeError,
        })
      }
      processed += 1
    } catch (jobError: any) {
      failures += 1
      const message = String(jobError?.message || jobError).slice(0, 500)
      const attempt = (job.attempts || 0) + 1
      const { error: retryError } = await (supabase as any)
        .from('live_class_jobs')
        .update({
          status: attempt >= RECORDING_MAX_ATTEMPTS ? 'failed' : 'pending',
          last_error: message,
          locked_by: null,
          locked_until: null,
          available_at: new Date(Date.now() + 5 * 60_000).toISOString(),
        })
        .eq('id', job.id)
      if (retryError) {
        console.error('[recording] could not record job failure', {
          jobId: job.id,
          error: retryError,
        })
      }
      console.error('[recording] finalization failed', {
        liveClassId: job.live_class_id,
        error: message,
      })
    }
  }

  return { name: 'live_class_recording', processed, failures }
}

export async function publishClassRecap(input: {
  classId: string
  tutorId: string
  body: string
}) {
  const { data: liveClass, error: classError } = await (supabase as any)
    .from('live_classes')
    .select('id, school_id, course_id, title, tutor_id, classroom_provider')
    .eq('id', input.classId)
    .maybeSingle()
  if (classError || !liveClass || liveClass.classroom_provider !== 'plugnmeet' || !liveClass.course_id) {
    throw classError || new Error('Enrolled PlugNmeet class not found')
  }
  if (liveClass.tutor_id !== input.tutorId) {
    throw new Error('Only the assigned tutor can publish this summary')
  }
  const draft = input.body.trim().slice(0, 20_000)
  if (!draft) throw new Error('Summary body is required')
  const { data, error } = await (supabase as any)
    .from('live_class_recaps')
    .upsert(
      {
        live_class_id: input.classId,
        school_id: liveClass.school_id,
        course_id: liveClass.course_id,
        tutor_id: liveClass.tutor_id,
        draft_body: draft,
        published_body: draft,
        status: 'published',
        approved_by: input.tutorId,
        published_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'live_class_id' },
    )
    .select('id, live_class_id, published_body, status, published_at')
    .single()
  if (error) throw error
  await notifyClassRecapPublished({
    id: input.classId,
    schoolId: liveClass.school_id,
    courseId: liveClass.course_id,
    title: liveClass.title,
  })
  return data
}
