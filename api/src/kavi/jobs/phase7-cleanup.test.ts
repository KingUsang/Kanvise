import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'

const dbFromSpy = vi.hoisted(() => vi.fn())

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: dbFromSpy,
  },
}))

vi.mock('../../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => {
    c.set('user', { id: 'tutor-1', school_id: 'school-1', role: 'tutor' })
    await next()
  },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => {
    c.set('account', { id: 'school-1', membershipId: 'm-1', role: 'tutor' })
    await next()
  },
  requireRole: () => async (_c: any, next: () => Promise<void>) => next(),
}))

import { liveClassesRouter } from '../../routes/live-classes'
import { InMemoryKaviStore } from '../store'
import {
  InMemoryLegacyRecapMigrationDataSource,
  reconcileLegacyRecapsForSchool,
} from './recap-migration'

const SCHOOL_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const TUTOR_A = '22222222-2222-4222-8222-222222222222'
const COURSE_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const LESSON_PUB = '10000000-0000-4000-8000-000000000001'
const LESSON_DRAFT = '10000000-0000-4000-8000-000000000002'
const LESSON_FAILED = '10000000-0000-4000-8000-000000000003'
const REC_PUB = '30000000-0000-4000-8000-000000000001'
const REC_DRAFT = '30000000-0000-4000-8000-000000000002'

describe('Phase 7 — DM-29 recap folding, retired recap routes, and zero non-Kavi AI calls', () => {
  it('folds published recaps into verbatim earlier_summary, expires unconsented drafts, preserves consented transcripts, and purges unconsented R2 transcripts (20 DM-29)', async () => {
    const store = new InMemoryKaviStore()
    const dataSource = new InMemoryLegacyRecapMigrationDataSource()

    const originalPublishedMarkdown =
      '## Topics covered\nSimultaneous equations by elimination.\n\n## Key explanations\nAlign signs before subtracting.'

    // 1. Published recap WITH full student consent -> verbatim earlier_summary + lesson complete + migrated lesson_transcripts
    dataSource.seedRecap({
      recapId: 'recap-1',
      schoolId: SCHOOL_A,
      lessonId: LESSON_PUB,
      courseId: COURSE_A,
      tutorId: TUTOR_A,
      status: 'published',
      draftBody: originalPublishedMarkdown,
      publishedBody: originalPublishedMarkdown,
      rawTranscriptKey: `schools/${SCHOOL_A}/private/live_class_transcript/${LESSON_PUB}/legacy.json`,
      approvedBy: TUTOR_A,
      publishedAt: '2026-11-10T16:00:00.000Z',
      createdAt: '2026-11-10T15:10:00.000Z',
      updatedAt: '2026-11-10T16:00:00.000Z',
      recordingId: REC_PUB,
      recordingDeleteAfter: '2027-02-08T16:00:00.000Z',
      allStudentsConsented: true,
    })

    // 2. Draft recap WITHOUT full student consent -> expired kavi_drafts + lesson awaiting_summary + R2 transcript deleted!
    const unconsentedKey = `schools/${SCHOOL_A}/private/live_class_transcript/${LESSON_DRAFT}/unconsented.json`
    dataSource.seedRecap({
      recapId: 'recap-2',
      schoolId: SCHOOL_A,
      lessonId: LESSON_DRAFT,
      courseId: COURSE_A,
      tutorId: TUTOR_A,
      status: 'draft',
      draftBody: '## Topics covered\nOld unconsented draft.',
      publishedBody: null,
      rawTranscriptKey: unconsentedKey,
      approvedBy: null,
      publishedAt: null,
      createdAt: '2026-11-12T15:10:00.000Z',
      updatedAt: '2026-11-12T15:12:00.000Z',
      recordingId: REC_DRAFT,
      recordingDeleteAfter: '2027-02-10T15:00:00.000Z',
      allStudentsConsented: false,
    })

    // 3. Failed recap -> keeps lesson status only; creates neither summary nor kavi_drafts
    dataSource.seedRecap({
      recapId: 'recap-3',
      schoolId: SCHOOL_A,
      lessonId: LESSON_FAILED,
      courseId: COURSE_A,
      tutorId: TUTOR_A,
      status: 'failed',
      draftBody: null,
      publishedBody: null,
      rawTranscriptKey: null,
      approvedBy: null,
      publishedAt: null,
      createdAt: '2026-11-14T10:00:00.000Z',
      updatedAt: '2026-11-14T10:15:00.000Z',
      recordingId: null,
      recordingDeleteAfter: null,
      allStudentsConsented: false,
    })

    const summary = await reconcileLegacyRecapsForSchool(SCHOOL_A, { store, dataSource })
    expect(summary).toEqual({
      processed: 3,
      completedSummariesCreated: 1,
      expiredDraftsCreated: 1,
      statusOnlySkipped: 1,
      transcriptsMigrated: 1,
      unconsentedTranscriptsDeleted: 1,
    })

    // Verbatim earlier_summary check (never rewritten by Kavi)
    const migratedSummary = dataSource.earlierSummaries.get(`${SCHOOL_A}:${LESSON_PUB}`)
    expect(migratedSummary?.earlierSummary).toBe(originalPublishedMarkdown)
    expect(dataSource.lessonStatuses.get(`${SCHOOL_A}:${LESSON_PUB}`)).toBe('complete')

    // Consented transcript migrated with recording retention
    const migratedTranscript = await store.getLatestLessonTranscript(SCHOOL_A, LESSON_PUB)
    expect(migratedTranscript?.status).toBe('ready')
    expect(migratedTranscript?.delete_after).toBe('2027-02-08T16:00:00.000Z')

    // Unconsented draft became expired kavi_drafts (so getLatestDraft returns null) & R2 object queued for deletion
    expect(dataSource.lessonStatuses.get(`${SCHOOL_A}:${LESSON_DRAFT}`)).toBe('awaiting_summary')
    expect(
      await store.getLatestDraft({
        schoolId: SCHOOL_A,
        feature: 'summary_from_recording',
        relatedType: 'lesson',
        relatedId: LESSON_DRAFT,
      }),
    ).toBeNull()
    expect(dataSource.deletedTranscriptKeys).toEqual([
      { schoolId: SCHOOL_A, storageKey: unconsentedKey },
    ])

    // Failed recap produced nothing
    expect(dataSource.earlierSummaries.has(`${SCHOOL_A}:${LESSON_FAILED}`)).toBe(false)
    expect(dataSource.lessonStatuses.has(`${SCHOOL_A}:${LESSON_FAILED}`)).toBe(false)
  })

  it('returns 410 RECAP_ROUTE_RETIRED on GET, PATCH, and POST /live-classes/:id/recap* without touching live_class_recaps', async () => {
    dbFromSpy.mockClear()

    for (const [method, subPath] of [
      ['GET', '/class-1/recap'],
      ['PATCH', '/class-1/recap'],
      ['POST', '/class-1/recap/publish'],
    ] as const) {
      const res = await liveClassesRouter.request(subPath, {
        method,
        headers: { 'content-type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify({ body: 'hello' }),
      })
      expect(res.status).toBe(410)
      expect(await res.json()).toEqual({
        error: 'Class recaps have been retired and replaced by lesson summaries.',
        code: 'RECAP_ROUTE_RETIRED',
      })
    }

    expect(dbFromSpy).not.toHaveBeenCalledWith('live_class_recaps')
  })

  it('guarantees api/src has zero non-Kavi Gemini/Deepgram provider calls or ?key= query-string secrets (20 DM-21)', () => {
    const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

    function collectTsFiles(dir: string): string[] {
      const out: string[] = []
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          out.push(...collectTsFiles(full))
        } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
          out.push(full)
        }
      }
      return out
    }

    const runtimeFiles = collectTsFiles(srcRoot)
    const kaviDir = path.join(srcRoot, 'kavi') + path.sep

    for (const file of runtimeFiles) {
      const content = fs.readFileSync(file, 'utf8')
      const rel = path.relative(srcRoot, file)

      // Zero legacy Gemini URL-key calls anywhere in api/src
      expect(content, `${rel} must not reference generativelanguage.googleapis.com`).not.toContain(
        'generativelanguage.googleapis.com',
      )
      expect(content, `${rel} must not read GEMINI_API_KEY`).not.toContain('GEMINI_API_KEY')

      // Outside api/src/kavi/, nothing may read provider API keys directly
      if (!file.startsWith(kaviDir)) {
        expect(content, `${rel} must not read ANTHROPIC_API_KEY outside kavi/`).not.toContain(
          'ANTHROPIC_API_KEY',
        )
        expect(content, `${rel} must not read DEEPGRAM_API_KEY outside kavi/`).not.toContain(
          'DEEPGRAM_API_KEY',
        )
        expect(content, `${rel} must not read GROQ_API_KEY outside kavi/`).not.toContain(
          'GROQ_API_KEY',
        )
        expect(content, `${rel} must not read OPENAI_API_KEY outside kavi/`).not.toContain(
          'OPENAI_API_KEY',
        )
        expect(content, `${rel} must not read OPENROUTER_API_KEY outside kavi/`).not.toContain(
          'OPENROUTER_API_KEY',
        )
      }
    }
  })
})
