import { supabase } from './supabase'
import { createPresignedDownload, deletePrivateObject, privateObjectExists } from '../storage/r2'
import { purgeLessonTranscriptsAndUnusedDraftsSafe } from '../kavi/jobs/maintenance'

/*
 * Recordings (17 REC-01 to REC-06). A recording belongs to a lesson. "Deleted" is kept on the row (deleted_at,
 * deleted_by, deleted_reason) and the file is removed from storage, so Recordings can still say what happened.
 * Retention: the database sets delete_after from the account's Keep recordings for when the recording is ready;
 * deleteExpiredRecordings removes the files and marks the rows.
 */

const db = supabase as any

export const PLAYBACK_SECONDS = 600

export type RecordingRow = {
  id: string
  live_class_id: string
  status: string
  r2_file_key: string | null
  content_type: string | null
  file_size_bytes: number | null
  version: number
  duration_seconds: number | null
  delete_after: string | null
  deleted_at: string | null
  started_at: string | null
  ended_at: string | null
}

const RECORDING_COLUMNS = 'id, live_class_id, status, r2_file_key, content_type, file_size_bytes, version, duration_seconds, delete_after, deleted_at, started_at, ended_at'

/** The recordings of the given lessons, not deleted, newest first. */
export async function loadRecordings(lessonIds: string[]): Promise<RecordingRow[]> {
  if (lessonIds.length === 0) return []
  const { data, error } = await db.from('live_class_recordings').select(RECORDING_COLUMNS)
    .in('live_class_id', lessonIds).is('deleted_at', null).order('created_at', { ascending: false }).limit(500)
  if (error) throw error
  return (data || []) as RecordingRow[]
}

/** Every recording row of the given lessons, deleted ones included, so Recordings can say what happened (17 REC-01). */
export async function loadRecordingsIncludingDeleted(lessonIds: string[]): Promise<Array<RecordingRow & { deleted_by: string | null; deleted_reason: string | null }>> {
  if (lessonIds.length === 0) return []
  const { data, error } = await db.from('live_class_recordings').select(`${RECORDING_COLUMNS}, deleted_by, deleted_reason`)
    .in('live_class_id', lessonIds).order('created_at', { ascending: false }).limit(1000)
  if (error) throw error
  return (data || []) as Array<RecordingRow & { deleted_by: string | null; deleted_reason: string | null }>
}

export async function loadRecording(recordingId: string): Promise<(RecordingRow & { school_id: string | null }) | null> {
  const { data, error } = await db.from('live_class_recordings').select(`${RECORDING_COLUMNS}, live_classes!inner(school_id)`).eq('id', recordingId).maybeSingle()
  if (error) throw error
  if (!data) return null
  const { live_classes: lesson, ...row } = data
  return { ...(row as RecordingRow), school_id: lesson?.school_id ?? null }
}

/** A short-lived link to play (or download) a ready recording. Null when the file is gone. */
export async function playbackFor(recording: RecordingRow, schoolId: string, download = false) {
  if (recording.status !== 'ready' || recording.deleted_at || !recording.r2_file_key) return null
  if (!await privateObjectExists(recording.r2_file_key, schoolId)) return null
  const url = await createPresignedDownload(recording.r2_file_key, schoolId, PLAYBACK_SECONDS,
    download ? { responseContentDisposition: 'attachment; filename="lesson-recording.mp4"' } : undefined)
  return { url, expires_at: new Date(Date.now() + PLAYBACK_SECONDS * 1000).toISOString() }
}

/** Delete one recording: the file first, then the row's mark, so a failed file delete can be tried again. */
export async function deleteRecording(recording: RecordingRow, schoolId: string, reason: 'manual' | 'retention' | 'student_erased', actorId: string | null) {
  if (recording.deleted_at) return false
  if (recording.r2_file_key) await deletePrivateObject(recording.r2_file_key, schoolId)
  const { error } = await db.from('live_class_recordings')
    .update({ deleted_at: new Date().toISOString(), deleted_by: actorId, deleted_reason: reason })
    .eq('id', recording.id).is('deleted_at', null)
  if (error) throw error
  await purgeLessonTranscriptsAndUnusedDraftsSafe({
    schoolId,
    lessonId: recording.live_class_id,
  })
  return true
}

/** One batch of the retention sweep: up to `limit` expired recordings. */
async function sweepExpiredBatch(now: Date, limit: number, deps: { db: any; deleteRecording: typeof deleteRecording }, failedIds: Set<string>) {
  const { data, error } = await deps.db.from('live_class_recordings')
    .select(`${RECORDING_COLUMNS}, live_classes!inner(school_id)`)
    .is('deleted_at', null).not('delete_after', 'is', null).lte('delete_after', now.toISOString()).order('delete_after', { ascending: true }).limit(limit + failedIds.size)
  if (error) throw error
  let removed = 0
  let failures = 0
  // Rows that already failed in this run are skipped, so a few permanent failures cannot use up every batch.
  const rows = ((data || []) as Array<{ id: string }>).filter((row) => !failedIds.has(row.id)).slice(0, limit) as any[]
  for (const row of rows) {
    try {
      const { live_classes: lesson, ...recording } = row
      if (await deps.deleteRecording(recording as RecordingRow, lesson.school_id, 'retention', null)) removed += 1
    } catch (failure) {
      failures += 1
      failedIds.add(row.id)
      console.error('job.recording_retention.item_failed', { recordingId: row.id, error: failure })
    }
  }
  return { fetched: (data || []).length, usable: rows.length, removed, failures }
}

/**
 * The scheduled retention sweep. Works through batches until nothing expired is left, so a backlog or a large account
 * does not fall behind an hourly run. It stops after `maxBatches`, or when a batch has no rows left that have not failed (rows that failed
 * in this run are skipped). Returns how many recordings were removed.
 */
export async function deleteExpiredRecordings(now = new Date(), limit = 50, deps = { db, deleteRecording }, maxBatches = 40) {
  let removed = 0
  let failures = 0
  const failedIds = new Set<string>()
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const result = await sweepExpiredBatch(now, limit, deps, failedIds)
    removed += result.removed
    failures += result.failures
    if (result.usable < limit || (result.removed === 0 && result.failures === 0)) break
  }
  return { removed, failures }
}
