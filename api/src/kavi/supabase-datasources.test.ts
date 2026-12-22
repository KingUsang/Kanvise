import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({
  supabase: {},
}))
import { SupabaseAssessmentsDataSource } from './features/assessments'
import { SupabaseCoursePlanDataSource } from './features/course-plan'
import { SupabaseHomeworkDataSource } from './features/homework'
import { SupabaseInsightsDataSource } from './features/insights'
import { SupabaseLessonsDataSource } from './features/lessons'
import { SupabaseLegacyRecapMigrationDataSource } from './jobs/recap-migration'
import { SupabaseRecordingSummaryDataSource } from './jobs/recording-summary'
import { issueLessonNotesAccessGrant } from './privacy-guard'
import { createSupabaseRelatedResourceAuthorizer } from './resource-auth'
import { KaviAccessError, type KaviActor } from './service'
import { SupabaseKaviStore } from './store'

/**
 * Exact columns from `supabase/migrations/` (including `20261219090000_kavi_tables_and_recap_fold.sql`).
 * Any query in `api/src/kavi/` referencing an unknown table or column fails immediately.
 */
const SCHEMA_COLUMNS: Record<string, ReadonlySet<string>> = {
  account_kavi_settings: new Set([
    'school_id',
    'writing_style',
    'level_scheme',
    'draft_lesson_summaries',
    'dashboard_suggestions',
    'read_handed_in_work',
    'created_at',
    'updated_at',
  ]),
  account_onboarding_answers: new Set([
    'school_id',
    'teaching_mode',
    'audience',
    'class_format',
    'subjects',
  ]),
  account_memberships: new Set(['person_id', 'school_id', 'role', 'status']),
  kavi_requests: new Set([
    'id',
    'school_id',
    'requested_by',
    'feature',
    'route_kind',
    'read_lesson_notes',
    'template_id',
    'template_version',
    'provider',
    'model',
    'related_type',
    'related_id',
    'status',
    'retried',
    'failure_code',
    'input_tokens',
    'output_tokens',
    'audio_seconds',
    'estimated_cost_usd',
    'currency',
    'price_table_date',
    'durable_job_id',
    'started_at',
    'finished_at',
  ]),
  kavi_drafts: new Set([
    'id',
    'school_id',
    'request_id',
    'feature',
    'related_type',
    'related_id',
    'recording_version',
    'transcript_id',
    'output',
    'status',
    'used_by',
    'used_at',
    'expires_at',
    'created_at',
  ]),
  kavi_feedback: new Set([
    'id',
    'school_id',
    'draft_id',
    'rule_card_key',
    'feature',
    'template_id',
    'template_version',
    'person_id',
    'rating',
    'reason_chip',
    'comment',
    'created_at',
  ]),
  kavi_usage: new Set([
    'school_id',
    'usage_date',
    'feature',
    'requests_count',
    'succeeded_count',
    'failed_count',
    'input_tokens',
    'output_tokens',
    'audio_seconds',
    'estimated_cost_usd',
    'updated_at',
  ]),
  lesson_transcripts: new Set([
    'id',
    'school_id',
    'lesson_id',
    'recording_id',
    'recording_version',
    'storage_key',
    'provider',
    'model',
    'language',
    'audio_seconds',
    'speaker_count',
    'status',
    'skipped_reason',
    'delete_after',
    'ready_at',
    'deleted_at',
    'created_at',
  ]),
  courses: new Set(['id', 'school_id', 'name', 'subject', 'description', 'level', 'status']),
  tutor_course_assignments: new Set(['id', 'school_id', 'course_id', 'tutor_id']),
  course_plans: new Set(['id', 'school_id', 'course_id', 'status']),
  plan_modules: new Set([
    'id',
    'school_id',
    'plan_id',
    'title',
    'description',
    'why_this_order',
    'position',
    'is_edited',
  ]),
  plan_topics: new Set(['id', 'school_id', 'module_id', 'course_id', 'title', 'position']),
  plan_objectives: new Set(['id', 'school_id', 'topic_id', 'text', 'position']),
  topic_statuses: new Set(['topic_id', 'student_id', 'school_id', 'course_id', 'status']),
  starting_checks: new Set(['id', 'school_id', 'course_id', 'status']),
  starting_check_attempts: new Set([
    'id',
    'school_id',
    'check_id',
    'student_id',
    'started_at',
    'finished_at',
    'revoked_at',
  ]),
  starting_check_results: new Set([
    'school_id',
    'attempt_id',
    'topic_id',
    'correct_count',
    'question_count',
    'result',
  ]),
  live_classes: new Set([
    'id',
    'school_id',
    'course_id',
    'tutor_id',
    'title',
    'status',
    'scheduled_at',
    'duration_minutes',
    'plan_topic_id',
    'students_managed',
  ]),
  live_class_recordings: new Set([
    'id',
    'live_class_id',
    'r2_file_key',
    'content_type',
    'status',
    'duration_seconds',
    'version',
    'delete_after',
    'started_at',
    'ended_at',
  ]),
  live_class_recaps: new Set([
    'id',
    'school_id',
    'live_class_id',
    'course_id',
    'tutor_id',
    'status',
    'draft_body',
    'published_body',
    'raw_transcript_key',
    'approved_by',
    'published_at',
    'created_at',
    'updated_at',
  ]),
  lesson_students: new Set(['school_id', 'lesson_id', 'student_id', 'removed_at']),
  lesson_notes: new Set(['school_id', 'lesson_id', 'body', 'updated_by', 'updated_at']),
  lesson_objective_ticks: new Set(['school_id', 'lesson_id', 'objective_id']),
  lesson_summaries: new Set([
    'lesson_id',
    'school_id',
    'course_id',
    'status',
    'went_well',
    'work_on',
    'extra_covered',
    'earlier_summary',
    'kavi_draft_used',
    'completed_by',
    'completed_at',
    'updated_at',
  ]),
  lesson_summary_topics: new Set(['lesson_id', 'topic_id', 'school_id']),
  assignments: new Set([
    'id',
    'school_id',
    'course_id',
    'title',
    'description',
    'lesson_id',
    'topic_ids',
  ]),
  submissions: new Set([
    'id',
    'school_id',
    'assignment_id',
    'student_id',
    'file_key',
    'file_name',
    'answer_text',
    'score',
    'feedback',
    'reviewed_at',
  ]),
  submission_files: new Set([
    'id',
    'school_id',
    'submission_id',
    'position',
    'file_key',
    'file_name',
    'content_type',
    'size_bytes',
  ]),
  quizzes: new Set(['id', 'school_id', 'course_id', 'title', 'status']),
  quiz_attempts: new Set(['id', 'quiz_id', 'student_id', 'school_id', 'score', 'total', 'finished_at']),
  lesson_presence: new Set(['id', 'school_id', 'lesson_id', 'person_id', 'role', 'joined_at']),
  enrolments: new Set(['id', 'school_id', 'student_id', 'course_id']),
  student_details: new Set(['school_id', 'student_id', 'goal', 'recording_consent']),
  user_profiles: new Set(['id', 'school_id', 'first_name', 'last_name']),
  durable_jobs: new Set(['id', 'job_type', 'dedupe_key', 'payload', 'status']),
}

type Row = Record<string, any>

function assertColumns(table: string, cols: Iterable<string>) {
  const allowed = SCHEMA_COLUMNS[table]
  if (!allowed) {
    throw new Error(`Unknown table queried: "${table}"`)
  }
  for (const col of cols) {
    if (col === '*') continue
    if (!allowed.has(col)) {
      throw new Error(`Unknown column "${col}" queried on table "${table}"`)
    }
  }
}

function createStrictSchemaSupabase(seed: Record<string, Row[]>) {
  const tables: Record<string, Row[]> = {}
  for (const name of Object.keys(SCHEMA_COLUMNS)) {
    tables[name] = (seed[name] ?? []).map((r) => ({ ...r }))
  }

  const makeBuilder = (table: string) => {
    if (!SCHEMA_COLUMNS[table]) {
      throw new Error(`Unknown table "${table}"`)
    }

    let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select'
    let payload: any = null
    let upsertConflict: string | undefined
    const filters: Array<(r: Row) => boolean> = []
    const orders: Array<{ col: string; ascending: boolean }> = []
    let limitCount: number | null = null

    const execute = async (singleMode: 'many' | 'single' | 'maybeSingle') => {
      const rows = tables[table]
      let result: Row[] = []

      if (op === 'select') {
        result = rows.filter((r) => filters.every((f) => f(r))).map((r) => ({ ...r }))
        for (const ord of [...orders].reverse()) {
          result.sort((a, b) => {
            const av = a[ord.col]
            const bv = b[ord.col]
            if (av === bv) return 0
            if (av === undefined || av === null) return 1
            if (bv === undefined || bv === null) return -1
            return (av < bv ? -1 : 1) * (ord.ascending ? 1 : -1)
          })
        }
        if (limitCount !== null) result = result.slice(0, limitCount)
      } else if (op === 'insert') {
        const list = Array.isArray(payload) ? payload : [payload]
        for (const item of list) {
          assertColumns(table, Object.keys(item))
          const inserted = { id: item.id ?? `gen-${rows.length + 1}`, ...item }
          rows.push(inserted)
          result.push({ ...inserted })
        }
      } else if (op === 'upsert') {
        const list = Array.isArray(payload) ? payload : [payload]
        const conflictCols = (upsertConflict ?? 'id').split(',').map((c) => c.trim())
        assertColumns(table, conflictCols)
        for (const item of list) {
          assertColumns(table, Object.keys(item))
          const idx = rows.findIndex((r) => conflictCols.every((c) => r[c] === item[c]))
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item }
            result.push({ ...rows[idx] })
          } else {
            const inserted = { id: item.id ?? `gen-${rows.length + 1}`, ...item }
            rows.push(inserted)
            result.push({ ...inserted })
          }
        }
      } else if (op === 'update') {
        assertColumns(table, Object.keys(payload))
        for (let i = 0; i < rows.length; i += 1) {
          if (filters.every((f) => f(rows[i]))) {
            rows[i] = { ...rows[i], ...payload }
            result.push({ ...rows[i] })
          }
        }
      } else if (op === 'delete') {
        const kept: Row[] = []
        for (const row of rows) {
          if (filters.every((f) => f(row))) result.push({ ...row })
          else kept.push(row)
        }
        tables[table] = kept
      }

      if (singleMode === 'single') {
        return { data: result[0] ?? null, error: result[0] ? null : { code: 'PGRST116' } }
      }
      if (singleMode === 'maybeSingle') {
        return { data: result[0] ?? null, error: null }
      }
      return { data: result, error: null }
    }

    const chain: any = {
      select(cols = '*') {
        const parsed = cols
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean)
        assertColumns(table, parsed)
        return chain
      },
      insert(data: any) {
        op = 'insert'
        payload = data
        return chain
      },
      upsert(data: any, opts?: { onConflict?: string }) {
        op = 'upsert'
        payload = data
        upsertConflict = opts?.onConflict
        return chain
      },
      update(data: any) {
        op = 'update'
        payload = data
        return chain
      },
      delete() {
        op = 'delete'
        return chain
      },
      eq(col: string, val: any) {
        assertColumns(table, [col])
        filters.push((r) => r[col] === val)
        return chain
      },
      neq(col: string, val: any) {
        assertColumns(table, [col])
        filters.push((r) => r[col] !== val)
        return chain
      },
      in(col: string, vals: any[]) {
        assertColumns(table, [col])
        filters.push((r) => vals.includes(r[col]))
        return chain
      },
      is(col: string, val: any) {
        assertColumns(table, [col])
        filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val))
        return chain
      },
      not(col: string, operator: string, val: any) {
        assertColumns(table, [col])
        filters.push((r) => {
          if (operator === 'is' && val === null) return r[col] !== null && r[col] !== undefined
          if (operator === 'in') {
            const list = String(val)
              .replace(/^\(|\)$/g, '')
              .split(',')
              .map((s) => s.replace(/^"|"$/g, '').trim())
            return !list.includes(String(r[col]))
          }
          return true
        })
        return chain
      },
      lt(col: string, val: any) {
        assertColumns(table, [col])
        filters.push((r) => r[col] < val)
        return chain
      },
      gt(col: string, val: any) {
        assertColumns(table, [col])
        filters.push((r) => r[col] > val)
        return chain
      },
      gte(col: string, val: any) {
        assertColumns(table, [col])
        filters.push((r) => r[col] >= val)
        return chain
      },
      lte(col: string, val: any) {
        assertColumns(table, [col])
        filters.push((r) => r[col] <= val)
        return chain
      },
      like(col: string, pattern: string) {
        assertColumns(table, [col])
        const prefix = pattern.replace(/%$/, '')
        filters.push((r) => String(r[col] ?? '').startsWith(prefix))
        return chain
      },
      order(col: string, opts?: { ascending?: boolean }) {
        assertColumns(table, [col])
        orders.push({ col, ascending: opts?.ascending ?? true })
        return chain
      },
      limit(n: number) {
        limitCount = n
        return chain
      },
      single() {
        return execute('single')
      },
      maybeSingle() {
        return execute('maybeSingle')
      },
      then(resolve: any, reject: any) {
        return execute('many').then(resolve, reject)
      },
    }

    return chain
  }

  return {
    from(table: string) {
      return makeBuilder(table)
    },
  } as any
}

const SCHOOL = '00000000-0000-4000-8000-000000000001'
const TUTOR = '00000000-0000-4000-8000-000000000010'
const STUDENT = '00000000-0000-4000-8000-000000000020'
const COURSE = '00000000-0000-4000-8000-000000000100'
const PLAN = '00000000-0000-4000-8000-000000000200'
const MOD = '00000000-0000-4000-8000-000000000210'
const TOPIC_1 = '00000000-0000-4000-8000-000000000221'
const TOPIC_2 = '00000000-0000-4000-8000-000000000222'
const OBJ_1 = '00000000-0000-4000-8000-000000000231'
const LESSON_1 = '00000000-0000-4000-8000-000000000301'
const LESSON_2 = '00000000-0000-4000-8000-000000000302'
const CHECK_1 = '00000000-0000-4000-8000-000000000401'
const ATTEMPT_1 = '00000000-0000-4000-8000-000000000411'
const HW_1 = '00000000-0000-4000-8000-000000000501'
const SUB_1 = '00000000-0000-4000-8000-000000000511'
const QUIZ_1 = '00000000-0000-4000-8000-000000000601'
const REC_1 = '00000000-0000-4000-8000-000000000701'

function createPopulatedDb() {
  return createStrictSchemaSupabase({
    account_onboarding_answers: [
      {
        school_id: SCHOOL,
        teaching_mode: 'solo',
        audience: 'children_teens',
        class_format: 'one_to_one',
        subjects: ['Mathematics'],
      },
    ],
    account_memberships: [
      { person_id: STUDENT, school_id: SCHOOL, role: 'student', status: 'active' },
    ],
    user_profiles: [
      { id: TUTOR, school_id: SCHOOL, first_name: 'Tess', last_name: 'Tutor' },
      { id: STUDENT, school_id: SCHOOL, first_name: 'Casey', last_name: 'Student' },
    ],
    student_details: [
      {
        school_id: SCHOOL,
        student_id: STUDENT,
        goal: 'Pass WAEC Mathematics with distinction',
        recording_consent: true,
      },
    ],
    courses: [
      {
        id: COURSE,
        school_id: SCHOOL,
        name: 'JSS2 Algebra',
        subject: 'Mathematics',
        description: 'Linear equations and algebraic fractions.',
        level: 'JSS2',
        status: 'active',
      },
    ],
    tutor_course_assignments: [
      { id: 'tca-1', school_id: SCHOOL, course_id: COURSE, tutor_id: TUTOR },
    ],
    enrolments: [{ id: 'enr-1', school_id: SCHOOL, student_id: STUDENT, course_id: COURSE }],
    course_plans: [{ id: PLAN, school_id: SCHOOL, course_id: COURSE, status: 'active' }],
    plan_modules: [
      {
        id: MOD,
        school_id: SCHOOL,
        plan_id: PLAN,
        title: 'Module 1: Equations',
        description: 'Foundations',
        why_this_order: 'Builds balancing intuition first.',
        position: 1,
        is_edited: false,
      },
    ],
    plan_topics: [
      { id: TOPIC_1, school_id: SCHOOL, module_id: MOD, course_id: COURSE, title: 'Linear equations', position: 1 },
      { id: TOPIC_2, school_id: SCHOOL, module_id: MOD, course_id: COURSE, title: 'Factorising', position: 2 },
    ],
    plan_objectives: [
      { id: OBJ_1, school_id: SCHOOL, topic_id: TOPIC_1, text: 'Solve one-step equations', position: 1 },
    ],
    topic_statuses: [
      { topic_id: TOPIC_2, student_id: STUDENT, school_id: SCHOOL, course_id: COURSE, status: 'needs_work' },
    ],
    live_classes: [
      {
        id: LESSON_1,
        school_id: SCHOOL,
        course_id: COURSE,
        tutor_id: TUTOR,
        title: 'Balancing Equations',
        status: 'completed',
        scheduled_at: '2026-11-28T10:00:00.000Z',
        duration_minutes: 45,
        plan_topic_id: TOPIC_1,
        students_managed: true,
      },
      {
        id: LESSON_2,
        school_id: SCHOOL,
        course_id: COURSE,
        tutor_id: TUTOR,
        title: 'Factorising Practice',
        status: 'scheduled',
        scheduled_at: '2099-01-15T10:00:00.000Z',
        duration_minutes: 45,
        plan_topic_id: TOPIC_2,
        students_managed: true,
      },
    ],
    lesson_students: [
      { school_id: SCHOOL, lesson_id: LESSON_1, student_id: STUDENT, removed_at: null },
      { school_id: SCHOOL, lesson_id: LESSON_2, student_id: STUDENT, removed_at: null },
    ],
    lesson_notes: [
      {
        school_id: SCHOOL,
        lesson_id: LESSON_1,
        body: 'Casey balanced linear equations well, though negative signs on both sides need drill.',
      },
    ],
    lesson_objective_ticks: [{ school_id: SCHOOL, lesson_id: LESSON_1, objective_id: OBJ_1 }],
    lesson_summaries: [
      {
        lesson_id: LESSON_1,
        school_id: SCHOOL,
        course_id: COURSE,
        status: 'complete',
        went_well: 'Set up every balance equation accurately.',
        work_on: 'Watch negative signs when subtracting across the equals sign.',
        extra_covered: ['Word problems'],
        earlier_summary: null,
        kavi_draft_used: false,
        completed_by: TUTOR,
        completed_at: '2026-11-28T11:00:00.000Z',
        updated_at: '2026-11-28T11:00:00.000Z',
      },
    ],
    lesson_summary_topics: [{ lesson_id: LESSON_1, topic_id: TOPIC_1, school_id: SCHOOL }],
    starting_checks: [{ id: CHECK_1, school_id: SCHOOL, course_id: COURSE, status: 'sent' }],
    starting_check_attempts: [
      {
        id: ATTEMPT_1,
        school_id: SCHOOL,
        check_id: CHECK_1,
        student_id: STUDENT,
        started_at: '2026-11-25T10:00:00.000Z',
        finished_at: '2026-11-25T10:12:00.000Z',
        revoked_at: null,
      },
    ],
    starting_check_results: [
      { school_id: SCHOOL, attempt_id: ATTEMPT_1, topic_id: TOPIC_1, correct_count: 2, question_count: 2, result: 'knows_it' },
      { school_id: SCHOOL, attempt_id: ATTEMPT_1, topic_id: TOPIC_2, correct_count: 0, question_count: 2, result: 'needs_work' },
    ],
    assignments: [
      {
        id: HW_1,
        school_id: SCHOOL,
        course_id: COURSE,
        title: 'Equations Sheet 1',
        description: 'Solve 5 linear equations.',
        lesson_id: LESSON_1,
        topic_ids: [TOPIC_1],
      },
    ],
    submissions: [
      {
        id: SUB_1,
        school_id: SCHOOL,
        assignment_id: HW_1,
        student_id: STUDENT,
        file_key: null,
        file_name: null,
        answer_text: 'x + 4 = 10 so x = 6',
        score: 9,
        feedback: 'Clear steps.',
        reviewed_at: '2026-11-29T10:00:00.000Z',
      },
    ],
    submission_files: [],
    quizzes: [{ id: QUIZ_1, school_id: SCHOOL, course_id: COURSE, title: 'Algebra Check', status: 'sent' }],
    quiz_attempts: [
      {
        id: 'qa-1',
        quiz_id: QUIZ_1,
        student_id: STUDENT,
        school_id: SCHOOL,
        score: 4,
        total: 5,
        finished_at: '2026-11-29T12:00:00.000Z',
      },
    ],
    lesson_presence: [
      {
        id: 'att-1',
        school_id: SCHOOL,
        lesson_id: LESSON_1,
        person_id: STUDENT,
        role: 'student',
        joined_at: '2026-11-28T10:01:00.000Z',
      },
    ],
    live_class_recordings: [
      {
        id: REC_1,
        live_class_id: LESSON_1,
        r2_file_key: `accounts/${SCHOOL}/live_class_recording/${LESSON_1}/rec.mp4`,
        content_type: 'video/mp4',
        status: 'ready',
        duration_seconds: 1800,
        version: 1,
        delete_after: '2027-01-01T00:00:00.000Z',
        started_at: '2026-11-28T10:00:00.000Z',
        ended_at: '2026-11-28T10:30:00.000Z',
      },
    ],
    live_class_recaps: [
      {
        id: 'recap-1',
        school_id: SCHOOL,
        live_class_id: LESSON_1,
        course_id: COURSE,
        tutor_id: TUTOR,
        status: 'published',
        draft_body: null,
        published_body: 'Earlier summary text.',
        raw_transcript_key: null,
        approved_by: TUTOR,
        published_at: '2026-11-28T11:00:00.000Z',
        created_at: '2026-11-28T10:45:00.000Z',
        updated_at: '2026-11-28T11:00:00.000Z',
      },
    ],
  })
}

const TUTOR_ACTOR: KaviActor = { personId: TUTOR, schoolId: SCHOOL, role: 'tutor' }

describe('Supabase*DataSource & SupabaseKaviStore schema conformance', () => {
  it('executes every SupabaseKaviStore read/write against real Kavi table columns', async () => {
    const db = createPopulatedDb()
    const store = new SupabaseKaviStore(db)

    const initialSettings = await store.getAccountSettings(SCHOOL)
    expect(initialSettings.audience).toBe('children_teens')
    const updatedSettings = await store.updateAccountSettings(SCHOOL, { writing_style: 'concise' })
    expect(updatedSettings.writing_style).toBe('concise')

    const req = await store.createRequest({
      school_id: SCHOOL,
      requested_by: TUTOR,
      feature: 'course_plan',
      route_kind: 'stream',
      read_lesson_notes: false,
      template_id: 'course_plan',
      template_version: 1,
      provider: 'fake',
      model: 'claude-haiku-5-5',
      related_type: 'course',
      related_id: COURSE,
      status: 'running',
      price_table_date: '2026-11-29',
    })
    await store.completeRequest({
      school_id: SCHOOL,
      id: req.id,
      status: 'succeeded',
      input_tokens: 100,
      output_tokens: 200,
      estimated_cost_usd: '0.000110',
    })

    const draft = await store.createDraft({
      school_id: SCHOOL,
      request_id: req.id,
      feature: 'course_plan',
      related_type: 'course',
      related_id: COURSE,
      output: { modules: [] },
    })
    expect((await store.getLatestDraft({ schoolId: SCHOOL, feature: 'course_plan', relatedType: 'course', relatedId: COURSE }))?.id).toBe(draft.id)
    await store.updateDraftStatus({ schoolId: SCHOOL, draftId: draft.id, status: 'used', usedBy: TUTOR })
    await store.createFeedback({
      school_id: SCHOOL,
      draft_id: draft.id,
      feature: 'course_plan',
      template_id: 'course_plan',
      template_version: 1,
      person_id: TUTOR,
      rating: 'up',
    })
    const rollup = await store.rollupDailyUsage(SCHOOL, req.started_at.slice(0, 10))
    expect(rollup).toHaveLength(1)
  })

  it('executes SupabaseCoursePlanDataSource & SupabaseAssessmentsDataSource against real columns', async () => {
    const db = createPopulatedDb()
    const courseDs = new SupabaseCoursePlanDataSource(db)
    const assessDs = new SupabaseAssessmentsDataSource(db)

    expect((await courseDs.getCourse(SCHOOL, COURSE))?.subject).toBe('Mathematics')
    expect(await courseDs.isTutorAssignedToCourse(SCHOOL, COURSE, TUTOR)).toBe(true)
    expect((await courseDs.getAccountTeachingContext(SCHOOL))?.audience).toBe('children_teens')
    const modules = await courseDs.getCoursePlanModules(SCHOOL, COURSE)
    expect(modules[0].topics[0].objectives).toEqual(['Solve one-step equations'])

    await assessDs.authorizeCourseAccess(TUTOR_ACTOR, COURSE)
    const topics = await assessDs.getCourseTopicsByIds(SCHOOL, COURSE, [TOPIC_1, TOPIC_2])
    expect(topics).toHaveLength(2)

    const attempt = await assessDs.getStartingCheckAttempt(SCHOOL, CHECK_1, ATTEMPT_1)
    expect(attempt?.status).toBe('finished')
    expect(attempt?.outcomes).toEqual([
      { topicId: TOPIC_1, topicTitle: 'Linear equations', modulePosition: 1, topicPosition: 1, result: 'knew' },
      { topicId: TOPIC_2, topicTitle: 'Factorising', modulePosition: 1, topicPosition: 2, result: 'didnt_know' },
    ])
  })

  it('executes SupabaseLessonsDataSource & SupabaseHomeworkDataSource against real columns', async () => {
    const db = createPopulatedDb()
    const lessonsDs = new SupabaseLessonsDataSource(db)
    const homeworkDs = new SupabaseHomeworkDataSource(db, async () => new Uint8Array())

    await lessonsDs.authorizeLessonAccess(TUTOR_ACTOR, LESSON_1)
    const lp = await lessonsDs.getLessonForPlan(SCHOOL, LESSON_1)
    expect(lp?.lastCompletedSummary?.whatWeCovered).toContain('Linear equations')
    expect(lp?.lastCompletedSummary?.whatWeCovered).toContain('Word problems')

    const sumCtx = await lessonsDs.getLessonForSummary(SCHOOL, LESSON_1)
    expect(sumCtx?.studentFirstNames).toEqual(['Casey'])
    expect(sumCtx?.tickedObjectivesInLesson).toEqual(['Solve one-step equations'])
    expect(sumCtx?.lastWhatToWorkOn).toContain('negative signs')

    const notes = await lessonsDs.readSingleLessonNotesWithGrant(
      issueLessonNotesAccessGrant({
        feature: 'summary_from_notes',
        routeKind: 'stream',
        schoolId: SCHOOL,
        lessonId: LESSON_1,
      }),
    )
    expect(notes).toContain('negative signs')

    const hwLesson = await homeworkDs.authorizeLessonForHomework(TUTOR_ACTOR, LESSON_1)
    expect(hwLesson.completedSummary?.whatWentWell).toContain('balance equation')

    const sub = await homeworkDs.authorizeSubmissionForFeedback(TUTOR_ACTOR, HW_1, SUB_1)
    expect(sub.linkedTopicTitles).toEqual(['Linear equations'])
    expect(sub.typedAnswer).toContain('x = 6')
    expect(sub.studentFirstName).toBe('Casey')
  })

  it('executes SupabaseInsightsDataSource, SupabaseRecordingSummaryDataSource & SupabaseLegacyRecapMigrationDataSource against real columns', async () => {
    const db = createPopulatedDb()
    const insightsDs = new SupabaseInsightsDataSource(db)
    const recDs = new SupabaseRecordingSummaryDataSource(db)
    const migDs = new SupabaseLegacyRecapMigrationDataSource(db)

    const studentSnap = await insightsDs.getStudentInsightsSnapshot(TUTOR_ACTOR, STUDENT)
    expect(studentSnap.goal).toContain('WAEC')
    expect(studentSnap.completedSummaries[0].whatWeCovered).toContain('Linear equations')
    expect(studentSnap.topicStatuses[0].topicTitle).toBe('Factorising')
    expect(studentSnap.markedHomework[0].title).toBe('Equations Sheet 1')
    expect(studentSnap.quizResults[0].maxScore).toBe(5)
    expect(studentSnap.startingCheckResults[0]).toMatchObject({
      checkedTopicsCount: 2,
      knewCount: 1,
      needsTeachingCount: 1,
    })
    expect(studentSnap.attendance[0].courseId).toBe(COURSE)

    const dashSnap = await insightsDs.getDashboardInsightsSnapshot(TUTOR_ACTOR)
    expect(dashSnap.completedSummaries).toHaveLength(1)
    expect(dashSnap.startingCheckResults).toHaveLength(1)

    const recSnap = await recDs.getRecordingSnapshot(SCHOOL, LESSON_1, REC_1)
    expect(recSnap?.allStudentsConsented).toBe(true)
    expect(recSnap?.currentRecordingVersion).toBe(1)
    expect(recSnap?.tickedObjectivesInLesson).toEqual(['Solve one-step equations'])

    const recaps = await migDs.listRecapsForSchool(SCHOOL)
    expect(recaps[0].allStudentsConsented).toBe(true)
    await migDs.updateLessonStatusFromRecap(SCHOOL, LESSON_1, 'complete')
  })

  it('authorizes every KaviRelatedEntityType for assigned tutors and admins while blocking unassigned tutors and cross-school IDs', async () => {
    const db = createPopulatedDb()
    const authorize = createSupabaseRelatedResourceAuthorizer({
      db,
      assessmentsDataSource: new SupabaseAssessmentsDataSource(db),
      lessonsDataSource: new SupabaseLessonsDataSource(db),
      insightsDataSource: new SupabaseInsightsDataSource(db),
    })

    const OTHER_TUTOR: KaviActor = {
      personId: '00000000-0000-4000-8000-000000000099',
      schoolId: SCHOOL,
      role: 'tutor',
    }
    const ADMIN_ACTOR: KaviActor = {
      personId: '00000000-0000-4000-8000-000000000088',
      schoolId: SCHOOL,
      role: 'admin',
    }
    const OTHER_SCHOOL_ACTOR: KaviActor = {
      personId: TUTOR,
      schoolId: '00000000-0000-4000-8000-000000000999',
      role: 'admin',
    }
    const MISSING_ID = '00000000-0000-4000-8000-000000009999'

    const tutorOwnedTargets = [
      { relatedType: 'course' as const, relatedId: COURSE },
      { relatedType: 'lesson' as const, relatedId: LESSON_1 },
      { relatedType: 'starting_check' as const, relatedId: CHECK_1 },
      { relatedType: 'submission' as const, relatedId: SUB_1 },
      { relatedType: 'homework' as const, relatedId: HW_1 },
      { relatedType: 'quiz' as const, relatedId: QUIZ_1 },
      { relatedType: 'student' as const, relatedId: STUDENT },
    ]

    for (const target of tutorOwnedTargets) {
      await expect(authorize({ actor: TUTOR_ACTOR, ...target })).resolves.toBeUndefined()
      await expect(authorize({ actor: ADMIN_ACTOR, ...target })).resolves.toBeUndefined()
      await expect(authorize({ actor: OTHER_TUTOR, ...target })).rejects.toMatchObject({
        name: 'KaviAccessError',
        status: 403,
        code: 'FORBIDDEN',
      })
      await expect(
        authorize({ actor: ADMIN_ACTOR, relatedType: target.relatedType, relatedId: MISSING_ID }),
      ).rejects.toMatchObject({
        name: 'KaviAccessError',
        status: 404,
        code: 'NOT_FOUND',
      })
      await expect(authorize({ actor: OTHER_SCHOOL_ACTOR, ...target })).rejects.toMatchObject({
        name: 'KaviAccessError',
        status: 404,
        code: 'NOT_FOUND',
      })
    }

    // Account-scoped drafts belong to the actor (or school for admin)
    await expect(
      authorize({ actor: TUTOR_ACTOR, relatedType: 'account', relatedId: TUTOR_ACTOR.personId }),
    ).resolves.toBeUndefined()
    await expect(
      authorize({ actor: TUTOR_ACTOR, relatedType: 'account', relatedId: ADMIN_ACTOR.personId }),
    ).rejects.toBeInstanceOf(KaviAccessError)
    await expect(
      authorize({ actor: ADMIN_ACTOR, relatedType: 'account', relatedId: ADMIN_ACTOR.personId }),
    ).resolves.toBeUndefined()
    await expect(
      authorize({ actor: ADMIN_ACTOR, relatedType: 'account', relatedId: SCHOOL }),
    ).resolves.toBeUndefined()
    await expect(
      authorize({ actor: ADMIN_ACTOR, relatedType: 'account', relatedId: TUTOR_ACTOR.personId }),
    ).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    })
  })
})
