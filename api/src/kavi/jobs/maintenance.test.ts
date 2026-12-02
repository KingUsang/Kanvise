import { describe, expect, it, vi } from 'vitest'

vi.mock('../../lib/supabase', () => ({
  supabase: {},
}))

import type { DurableJobStore } from '../../jobs/durable-jobs'
import { InMemoryKaviStore } from '../store'
import {
  enqueueKaviSuggestionRefreshSafe,
  handleLessonRestartForKaviSafe,
  handleLessonSummaryFinalizedForKaviSafe,
  purgeLessonTranscriptsAndUnusedDraftsSafe,
  runKaviDailyUsageRollup,
  runKaviExpiredDraftSweep,
} from './maintenance'
import {
  InMemoryKaviJobQueue,
  InMemoryRecordingSummaryDataSource,
  KAVI_SUMMARY_DRAFT_JOB,
  KAVI_TRANSCRIBE_JOB,
} from './recording-summary'

const SCHOOL_A = '00000000-0000-4000-8000-000000000001'
const SCHOOL_B = '00000000-0000-4000-8000-000000000002'
const TUTOR_1 = '00000000-0000-4000-8000-000000000011'
const TUTOR_2 = '00000000-0000-4000-8000-000000000012'
const COURSE_1 = '00000000-0000-4000-8000-000000000101'
const LESSON_1 = '00000000-0000-4000-8000-000000000201'
const ENTITY_1 = '00000000-0000-4000-8000-000000000301'

function createTableDb(seed: Record<string, Array<Record<string, any>>>) {
  const tables: Record<string, Array<Record<string, any>>> = {}
  for (const [k, v] of Object.entries(seed)) {
    tables[k] = v.map((r) => ({ ...r }))
  }

  const makeChain = (table: string) => {
    let op: 'select' | 'update' | 'delete' = 'select'
    let updatePatch: Record<string, any> = {}
    const filters: Array<(r: Record<string, any>) => boolean> = []

    const exec = async (single = false) => {
      const rows = tables[table] ?? []
      let matched: Array<Record<string, any>> = []
      if (op === 'select') {
        matched = rows.filter((r) => filters.every((f) => f(r))).map((r) => ({ ...r }))
      } else if (op === 'update') {
        for (let i = 0; i < rows.length; i += 1) {
          if (filters.every((f) => f(rows[i]))) {
            rows[i] = { ...rows[i], ...updatePatch }
            matched.push({ ...rows[i] })
          }
        }
      } else if (op === 'delete') {
        const kept: Array<Record<string, any>> = []
        for (const row of rows) {
          if (filters.every((f) => f(row))) matched.push({ ...row })
          else kept.push(row)
        }
        tables[table] = kept
      }
      if (single) return { data: matched[0] ?? null, error: null }
      return { data: matched, error: null }
    }

    const chain: any = {
      select() {
        return chain
      },
      update(patch: Record<string, any>) {
        op = 'update'
        updatePatch = patch
        return chain
      },
      delete() {
        op = 'delete'
        return chain
      },
      eq(col: string, val: any) {
        filters.push((r) => r[col] === val)
        return chain
      },
      in(col: string, vals: any[]) {
        filters.push((r) => vals.includes(r[col]))
        return chain
      },
      gte(col: string, val: any) {
        filters.push((r) => r[col] >= val)
        return chain
      },
      lte(col: string, val: any) {
        filters.push((r) => r[col] <= val)
        return chain
      },
      order() {
        return chain
      },
      limit() {
        return chain
      },
      maybeSingle() {
        return exec(true)
      },
      then(resolve: any, reject: any) {
        return exec(false).then(resolve, reject)
      },
    }
    return chain
  }

  return {
    tables,
    from(table: string) {
      return makeChain(table)
    },
  }
}

function makeFakeJobStore(): DurableJobStore & { jobs: any[] } {
  const jobs: any[] = []
  return {
    jobs,
    async enqueue(input) {
      const id = `job-${jobs.length + 1}`
      jobs.push({ id, ...input })
      return id
    },
    async claim() {
      return []
    },
    async complete() {
      return true
    },
    async fail() {
      return true
    },
  }
}

describe('Kavi scheduled maintenance & safe lifecycle hooks', () => {
  it('runKaviDailyUsageRollup aggregates requests across schools for today and yesterday idempotently', async () => {
    const store = new InMemoryKaviStore()
    const now = new Date('2026-12-01T14:00:00.000Z')

    const reqTodayA = await store.createRequest({
      school_id: SCHOOL_A,
      requested_by: TUTOR_1,
      feature: 'course_plan',
      route_kind: 'stream',
      read_lesson_notes: false,
      template_id: 'course_plan',
      template_version: 1,
      provider: 'fake',
      model: 'claude-haiku-5-5',
      related_type: 'course',
      related_id: COURSE_1,
      status: 'running',
      price_table_date: '2026-11-29',
      started_at: '2026-12-01T09:00:00.000Z',
    })
    await store.completeRequest({
      school_id: SCHOOL_A,
      id: reqTodayA.id,
      status: 'succeeded',
      input_tokens: 150,
      output_tokens: 300,
      estimated_cost_usd: '0.000165',
    })

    const reqYesterdayB = await store.createRequest({
      school_id: SCHOOL_B,
      requested_by: TUTOR_2,
      feature: 'lesson_plan',
      route_kind: 'stream',
      read_lesson_notes: false,
      template_id: 'lesson_plan',
      template_version: 1,
      provider: 'fake',
      model: 'claude-haiku-5-5',
      related_type: 'lesson',
      related_id: LESSON_1,
      status: 'running',
      price_table_date: '2026-11-29',
      started_at: '2026-11-30T22:15:00.000Z',
    })
    await store.completeRequest({
      school_id: SCHOOL_B,
      id: reqYesterdayB.id,
      status: 'failed',
      failure_code: 'provider_timeout',
    })

    const db = createTableDb({
      kavi_requests: [
        { school_id: SCHOOL_A, started_at: '2026-12-01T09:00:00.000Z' },
        { school_id: SCHOOL_B, started_at: '2026-11-30T22:15:00.000Z' },
        { school_id: SCHOOL_A, started_at: '2026-11-20T10:00:00.000Z' },
      ],
    })

    const first = await runKaviDailyUsageRollup(now, { db, store })
    expect(first).toEqual({ rolledUpPairs: 2, rowsUpserted: 2, failures: 0 })

    // Re-running is idempotent
    const second = await runKaviDailyUsageRollup(now, { db, store })
    expect(second).toEqual({ rolledUpPairs: 2, rowsUpserted: 2, failures: 0 })
    expect(store.usage.get(`${SCHOOL_A}:2026-12-01:course_plan`)?.succeeded_count).toBe(1)
    expect(store.usage.get(`${SCHOOL_B}:2026-11-30:lesson_plan`)?.failed_count).toBe(1)
  })

  it('runKaviExpiredDraftSweep expires stale ready drafts and purges old unused drafts while preserving used/partly_used', async () => {
    const now = new Date('2026-12-01T03:35:00.000Z')
    const db = createTableDb({
      kavi_drafts: [
        { id: 'd-ready-expired', status: 'ready', expires_at: '2026-11-30T23:00:00.000Z' },
        { id: 'd-ready-active', status: 'ready', expires_at: '2026-12-15T00:00:00.000Z' },
        { id: 'd-old-discarded', status: 'discarded', expires_at: '2026-10-15T00:00:00.000Z' },
        { id: 'd-old-failed', status: 'failed', expires_at: '2026-10-10T00:00:00.000Z' },
        { id: 'd-old-used', status: 'used', expires_at: '2026-10-01T00:00:00.000Z' },
        { id: 'd-old-partly', status: 'partly_used', expires_at: '2026-10-01T00:00:00.000Z' },
      ],
    })

    const res = await runKaviExpiredDraftSweep(now, { db })
    expect(res).toEqual({ expired: 1, purged: 2 })

    const remainingIds = db.tables.kavi_drafts.map((r) => r.id)
    expect(remainingIds).toEqual(['d-ready-expired', 'd-ready-active', 'd-old-used', 'd-old-partly'])
    expect(db.tables.kavi_drafts.find((r) => r.id === 'd-ready-expired')?.status).toBe('expired')
  })

  it('enqueueKaviSuggestionRefreshSafe resolves tutors, skips empty courses, and swallows errors', async () => {
    const store = new InMemoryKaviStore()
    const jobStore = makeFakeJobStore()
    const db = createTableDb({
      tutor_course_assignments: [
        { school_id: SCHOOL_A, course_id: COURSE_1, tutor_id: TUTOR_1 },
        { school_id: SCHOOL_A, course_id: COURSE_1, tutor_id: TUTOR_2 },
        { school_id: SCHOOL_A, course_id: COURSE_1, tutor_id: TUTOR_1 },
      ],
    })

    await enqueueKaviSuggestionRefreshSafe(
      {
        schoolId: SCHOOL_A,
        courseId: COURSE_1,
        trigger: 'starting_check_finished',
        sourceEntityId: ENTITY_1,
      },
      { db, store, jobStore },
    )
    expect(jobStore.jobs).toHaveLength(2)
    expect(jobStore.jobs.map((j) => j.payload.tutor_id)).toEqual([TUTOR_1, TUTOR_2])

    // Empty tutor assignments -> no jobs enqueued
    const emptyJobStore = makeFakeJobStore()
    await enqueueKaviSuggestionRefreshSafe(
      {
        schoolId: SCHOOL_B,
        courseId: COURSE_1,
        trigger: 'starting_check_finished',
        sourceEntityId: ENTITY_1,
      },
      { db, store, jobStore: emptyJobStore },
    )
    expect(emptyJobStore.jobs).toHaveLength(0)

    // Failing DB/store must never throw
    const brokenDb = {
      from() {
        throw new Error('db down')
      },
    }
    await expect(
      enqueueKaviSuggestionRefreshSafe(
        {
          schoolId: SCHOOL_A,
          courseId: COURSE_1,
          trigger: 'homework_marked',
          sourceEntityId: ENTITY_1,
        },
        { db: brokenDb, store, jobStore },
      ),
    ).resolves.toBeUndefined()
  })

  it('safe recording hooks cancel pending jobs, purge transcripts, and swallow errors', async () => {
    const store = new InMemoryKaviStore()
    const queue = new InMemoryKaviJobQueue()
    const dataSource = new InMemoryRecordingSummaryDataSource()
    dataSource.attachJobQueue(queue)

    await queue.enqueue({
      jobType: KAVI_TRANSCRIBE_JOB,
      dedupeKey: `kavi_transcribe:${LESSON_1}:1`,
      payload: { school_id: SCHOOL_A, lesson_id: LESSON_1 },
    })
    await queue.enqueue({
      jobType: KAVI_SUMMARY_DRAFT_JOB,
      dedupeKey: `kavi_summary_draft:${LESSON_1}:1:1`,
      payload: { school_id: SCHOOL_A, lesson_id: LESSON_1 },
    })

    await handleLessonSummaryFinalizedForKaviSafe(
      { schoolId: SCHOOL_A, lessonId: LESSON_1 },
      { dataSource },
    )
    expect(queue.listJobs().find((j) => j.job_type === KAVI_SUMMARY_DRAFT_JOB)?.status).toBe('cancelled')

    const db = createTableDb({
      live_class_recordings: [{ live_class_id: LESSON_1, version: 1 }],
      lesson_summaries: [{ school_id: SCHOOL_A, lesson_id: LESSON_1, status: 'complete' }],
    })

    await handleLessonRestartForKaviSafe(
      { schoolId: SCHOOL_A, lessonId: LESSON_1 },
      { db, store, dataSource },
    )
    expect(queue.listJobs().find((j) => j.job_type === KAVI_TRANSCRIBE_JOB)?.status).toBe('cancelled')

    await purgeLessonTranscriptsAndUnusedDraftsSafe(
      { schoolId: SCHOOL_A, lessonId: LESSON_1 },
      { db, store, dataSource },
    )

    // Throwing dataSource never propagates
    const brokenDs: any = {
      cancelQueuedJobsByDedupePrefixes() {
        throw new Error('boom')
      },
    }
    await expect(
      handleLessonSummaryFinalizedForKaviSafe(
        { schoolId: SCHOOL_A, lessonId: LESSON_1 },
        { dataSource: brokenDs },
      ),
    ).resolves.toBeUndefined()
  })
})
