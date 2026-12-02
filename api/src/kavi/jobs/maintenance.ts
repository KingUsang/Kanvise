import { type DurableJobStore, durableJobStore } from '../../jobs/durable-jobs'
import { supabase } from '../../lib/supabase'
import { loadKaviConfig } from '../config'
import type { KaviSuggestionRefreshJobPayload } from '../contracts'
import { enqueueKaviSuggestionRefresh } from '../features/insights'
import { type KaviStore, SupabaseKaviStore } from '../store'
import {
  type RecordingSummaryDataSource,
  SupabaseRecordingSummaryDataSource,
  handleLessonRestartForKavi,
  handleLessonSummaryFinalizedForKavi,
  purgeLessonTranscriptsAndUnusedDrafts,
} from './recording-summary'

const DEFAULT_DB = supabase as any

function isoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/**
 * Non-throwing domain hook (`03 DB-06`, `08 SM-04`):
 * Enqueues `kavi_suggestion_refresh` on `durable_jobs` when a lesson summary is
 * completed, homework is marked, or a starting check finishes.
 */
export async function enqueueKaviSuggestionRefreshSafe(
  params: {
    schoolId: string
    courseId: string
    trigger: KaviSuggestionRefreshJobPayload['trigger']
    sourceEntityId: string
    tutorId?: string | null
  },
  deps?: {
    db?: any
    store?: KaviStore
    jobStore?: DurableJobStore
  },
): Promise<void> {
  try {
    const config = loadKaviConfig()
    if (config.mode === 'off') return

    const db = deps?.db ?? DEFAULT_DB
    let tutorIds: string[] = []
    if (typeof params.tutorId === 'string' && params.tutorId.trim().length > 0) {
      tutorIds = [params.tutorId.trim()]
    } else {
      const { data: assignments, error } = await db
        .from('tutor_course_assignments')
        .select('tutor_id')
        .eq('school_id', params.schoolId)
        .eq('course_id', params.courseId)
      if (error) {
        throw new Error(`Failed to load tutor assignments (${error.code ?? 'db_error'})`)
      }
      tutorIds = Array.from(
        new Set(
          (Array.isArray(assignments) ? assignments : [])
            .map((r: any) => (typeof r?.tutor_id === 'string' ? r.tutor_id.trim() : ''))
            .filter((id: string) => id.length > 0),
        ),
      )
    }

    if (tutorIds.length === 0) return

    const store = deps?.store ?? new SupabaseKaviStore(db)
    const jobStore = deps?.jobStore ?? durableJobStore

    for (const tutorId of tutorIds) {
      await enqueueKaviSuggestionRefresh(
        {
          schoolId: params.schoolId,
          tutorId,
          courseId: params.courseId,
          trigger: params.trigger,
          sourceEntityId: params.sourceEntityId,
        },
        { store, jobStore, config },
      )
    }
  } catch (error) {
    console.error('[kavi] failed to enqueue suggestion refresh', {
      schoolId: params.schoolId,
      courseId: params.courseId,
      trigger: params.trigger,
      sourceEntityId: params.sourceEntityId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Non-throwing hook (`07 CR-06`, `20 DM-24`):
 * Cancels older recording transcription/summary jobs and expires earlier recording
 * drafts when a lesson is restarted.
 */
export async function handleLessonRestartForKaviSafe(
  params: {
    schoolId: string
    lessonId: string
    newRecordingVersion?: number
  },
  deps?: {
    db?: any
    store?: KaviStore
    dataSource?: RecordingSummaryDataSource
  },
): Promise<void> {
  try {
    const config = loadKaviConfig()
    if (config.mode === 'off') return

    const db = deps?.db ?? DEFAULT_DB
    let newRecordingVersion = params.newRecordingVersion
    if (newRecordingVersion === undefined) {
      const { data: latestRec } = await db
        .from('live_class_recordings')
        .select('version')
        .eq('live_class_id', params.lessonId)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle()
      const latestVersion = typeof latestRec?.version === 'number' ? latestRec.version : 1
      newRecordingVersion = Math.max(2, latestVersion + 1)
    }

    const store = deps?.store ?? new SupabaseKaviStore(db)
    const dataSource = deps?.dataSource ?? new SupabaseRecordingSummaryDataSource(db)

    await handleLessonRestartForKavi(
      {
        schoolId: params.schoolId,
        lessonId: params.lessonId,
        newRecordingVersion,
      },
      { store, dataSource },
    )
  } catch (error) {
    console.error('[kavi] failed to handle lesson restart cleanup', {
      schoolId: params.schoolId,
      lessonId: params.lessonId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Non-throwing hook (`08 SM-04, SM-07`, `20 DM-24`):
 * Cancels any pending step-2 `kavi_summary_draft` job when the tutor completes
 * the summary manually or closes the lesson without a summary.
 */
export async function handleLessonSummaryFinalizedForKaviSafe(
  params: {
    schoolId: string
    lessonId: string
  },
  deps?: {
    db?: any
    dataSource?: RecordingSummaryDataSource
  },
): Promise<void> {
  try {
    const config = loadKaviConfig()
    if (config.mode === 'off') return

    const db = deps?.db ?? DEFAULT_DB
    const dataSource = deps?.dataSource ?? new SupabaseRecordingSummaryDataSource(db)
    await handleLessonSummaryFinalizedForKavi(params, { dataSource })
  } catch (error) {
    console.error('[kavi] failed to cancel pending summary draft job', {
      schoolId: params.schoolId,
      lessonId: params.lessonId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Non-throwing hook (`17 REC-06`, `12 CFG-L`, `20 DM-25`):
 * Purges lesson transcripts and unused recording summary drafts when a recording
 * is deleted manually or by retention sweep.
 */
export async function purgeLessonTranscriptsAndUnusedDraftsSafe(
  params: {
    schoolId: string
    lessonId: string
    summaryAlreadyCompleted?: boolean
  },
  deps?: {
    db?: any
    store?: KaviStore
    dataSource?: RecordingSummaryDataSource
  },
): Promise<void> {
  try {
    const config = loadKaviConfig()
    if (config.mode === 'off') return

    const db = deps?.db ?? DEFAULT_DB
    let summaryAlreadyCompleted = params.summaryAlreadyCompleted
    if (summaryAlreadyCompleted === undefined) {
      const { data: sumRow } = await db
        .from('lesson_summaries')
        .select('status')
        .eq('school_id', params.schoolId)
        .eq('lesson_id', params.lessonId)
        .maybeSingle()
      summaryAlreadyCompleted = sumRow?.status === 'complete'
    }

    const store = deps?.store ?? new SupabaseKaviStore(db)
    const dataSource = deps?.dataSource ?? new SupabaseRecordingSummaryDataSource(db)

    await purgeLessonTranscriptsAndUnusedDrafts(
      {
        schoolId: params.schoolId,
        lessonId: params.lessonId,
        summaryAlreadyCompleted,
      },
      { store, dataSource },
    )
  } catch (error) {
    console.error('[kavi] failed to purge lesson transcripts and unused drafts', {
      schoolId: params.schoolId,
      lessonId: params.lessonId,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Scheduled job (`20 DM-27, DM-28`):
 * Idempotently aggregates `kavi_requests` into `kavi_usage` for yesterday and today (UTC).
 */
export async function runKaviDailyUsageRollup(
  now = new Date(),
  deps?: {
    db?: any
    store?: KaviStore
  },
): Promise<{ rolledUpPairs: number; rowsUpserted: number; failures: number }> {
  const db = deps?.db ?? DEFAULT_DB
  const store = deps?.store ?? new SupabaseKaviStore(db)

  const today = isoDateUtc(now)
  const yesterday = isoDateUtc(new Date(now.getTime() - 24 * 60 * 60 * 1000))

  const { data: reqRows, error } = await db
    .from('kavi_requests')
    .select('school_id, started_at')
    .gte('started_at', `${yesterday}T00:00:00.000Z`)
    .lte('started_at', `${today}T23:59:59.999Z`)

  if (error) {
    throw new Error(`Failed to scan kavi_requests for usage rollup (${error.code ?? 'db_error'})`)
  }

  const pairs = new Map<string, { schoolId: string; usageDate: string }>()
  for (const row of Array.isArray(reqRows) ? reqRows : []) {
    if (typeof row?.school_id !== 'string' || typeof row?.started_at !== 'string') continue
    const usageDate = row.started_at.slice(0, 10)
    if (usageDate !== today && usageDate !== yesterday) continue
    const key = `${row.school_id}:${usageDate}`
    if (!pairs.has(key)) {
      pairs.set(key, { schoolId: row.school_id, usageDate })
    }
  }

  let rolledUpPairs = 0
  let rowsUpserted = 0
  let failures = 0

  for (const pair of pairs.values()) {
    try {
      const rows = await store.rollupDailyUsage(pair.schoolId, pair.usageDate)
      rolledUpPairs += 1
      rowsUpserted += rows.length
    } catch (failure) {
      failures += 1
      console.error('[kavi] usage rollup failed for school/date', {
        schoolId: pair.schoolId,
        usageDate: pair.usageDate,
        error: failure instanceof Error ? failure.message : String(failure),
      })
    }
  }

  return { rolledUpPairs, rowsUpserted, failures }
}

/**
 * Scheduled job (`20 DM-28`):
 * Marks past-due `ready` drafts as `expired`, and purges `expired`/`discarded`/`failed`
 * drafts older than 30 days past `expires_at`. Never deletes `used` or `partly_used` drafts.
 */
export async function runKaviExpiredDraftSweep(
  now = new Date(),
  deps?: {
    db?: any
  },
): Promise<{ expired: number; purged: number }> {
  const db = deps?.db ?? DEFAULT_DB
  const nowIso = now.toISOString()
  const purgeBeforeIso = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString()

  const { data: expiredRows, error: expireErr } = await db
    .from('kavi_drafts')
    .update({ status: 'expired' })
    .eq('status', 'ready')
    .lte('expires_at', nowIso)
    .select('id')

  if (expireErr) {
    throw new Error(`Failed to expire stale kavi_drafts (${expireErr.code ?? 'db_error'})`)
  }

  const { data: purgedRows, error: purgeErr } = await db
    .from('kavi_drafts')
    .delete()
    .in('status', ['expired', 'discarded', 'failed'])
    .lte('expires_at', purgeBeforeIso)
    .select('id')

  if (purgeErr) {
    throw new Error(`Failed to purge expired kavi_drafts (${purgeErr.code ?? 'db_error'})`)
  }

  return {
    expired: Array.isArray(expiredRows) ? expiredRows.length : 0,
    purged: Array.isArray(purgedRows) ? purgedRows.length : 0,
  }
}
