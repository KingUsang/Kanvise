import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, any>

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  user: { id: 'tutor-1' } as any,
  role: 'tutor' as 'admin' | 'tutor' | 'learner',
  manageable: new Set<string>(),
  learners: [] as string[],
  studentCourses: [] as string[],
  nextId: 1,
  failInsertInto: null as string | null,
}))

vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', state.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => { c.set('account', { id: 'school-1', membershipId: 'm-1', role: state.role }); await next() },
}))
vi.mock('../lib/course-management-access', () => ({
  tutorCanManageCourse: async (_user: any, id: string) => ({ allowed: state.manageable.has(id) }),
}))
vi.mock('../lib/student-course-access', () => ({
  listCourseLearnerIds: async () => state.learners,
  loadStudentCourseIds: async () => state.studentCourses,
  studentHasCourseAccess: async () => true,
  hasActiveLearnerMembership: async () => true,
}))
vi.mock('../kavi/jobs/maintenance', () => ({ enqueueKaviSuggestionRefreshSafe: vi.fn() }))

vi.mock('../lib/supabase', () => {
  type Pred = (row: Row) => boolean
  function builder(name: string) {
    let mode: 'select' | 'insert' | 'update' | 'delete' = 'select'
    let payload: any
    const order: Array<[string, boolean]> = []
    const preds: Pred[] = []
    const table = () => (state.tables[name] ||= [])
    const run = () => {
      const rows = table()
      if (mode === 'insert') {
        if (state.failInsertInto === name) return { data: null, error: { code: 'XX000' } }
        const list = (Array.isArray(payload) ? payload : [payload]).map((row: Row) => ({ id: `55555555-5555-4555-8555-${String(state.nextId++).padStart(12, '0')}`, ...row }))
        rows.push(...list)
        return { data: list, error: null }
      }
      const matched = rows.filter((row) => preds.every((pred) => pred(row)))
      if (mode === 'update') { matched.forEach((row) => Object.assign(row, payload)); return { data: matched, error: null } }
      if (mode === 'delete') { state.tables[name] = rows.filter((row) => !matched.includes(row)); return { data: matched, error: null } }
      const out = [...matched]
      for (const [column, ascending] of [...order].reverse()) {
        out.sort((a, b) => (a[column] > b[column] ? 1 : a[column] < b[column] ? -1 : 0) * (ascending ? 1 : -1))
      }
      return { data: out, error: null }
    }
    const value: any = {
      select: () => value,
      insert: (rows: any) => { mode = 'insert'; payload = rows; return value },
      update: (patch: any) => { mode = 'update'; payload = patch; return value },
      delete: () => { mode = 'delete'; return value },
      eq: (column: string, expected: any) => { preds.push((row) => row[column] === expected); return value },
      in: (column: string, values: any[]) => { preds.push((row) => values.includes(row[column])); return value },
      is: (column: string, expected: any) => { preds.push((row) => (row[column] ?? null) === expected); return value },
      order: (column: string, options?: any) => { order.push([column, options?.ascending !== false]); return value },
      maybeSingle: async () => { const r: any = run(); return { data: r.data?.[0] ?? null, error: r.error } },
      single: async () => { const r: any = run(); return { data: r.data?.[0] ?? null, error: r.error } },
      then: (resolve: (v: any) => void, reject?: (e: any) => void) => Promise.resolve(run()).then(resolve, reject),
    }
    return value
  }
  return { supabase: { from: (name: string) => builder(name), rpc: async () => ({ data: null, error: null }) } }
})

import { homeworkRouter } from './homework'

const CA = '11111111-1111-4111-8111-00000000000a'
const N = (n: number) => `33333333-3333-4333-8333-00000000000${n}`
const S1 = '44444444-4444-4444-8444-000000000001'

function note(n: number, extra: Row = {}): Row {
  return {
    id: N(n), school_id: 'school-1', tutor_id: 'tutor-1', title: `File ${n}`, file_key: `k/${n}.pdf`, file_name: `file-${n}.pdf`,
    file_type: 'pdf', file_size_bytes: 1000 * n, folder_id: null, team_shared: false, deleted_at: null, created_at: '2026-12-01T00:00:00Z', origin: 'library', ...extra,
  }
}

const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const patch = (body: unknown) => ({ method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const setBody = (resourceIds: string[]) => ({ course_id: CA, title: 'Forces worksheet', deadline_at: '2037-03-05T17:00:00.000Z', resource_ids: resourceIds })

describe('homework files (10 HW-01)', () => {
  beforeEach(() => {
    state.tables = {
      schools: [{ id: 'school-1', account_type: 'centre' }],
      notes: [note(1), note(2), note(3, { tutor_id: 'tutor-2' }), note(4, { deleted_at: '2026-12-02T00:00:00Z' }), note(5, { school_id: 'school-2' })],
      course_resources: [], resource_folders: [], assignments: [], assignment_resources: [], submissions: [], user_profiles: [],
    }
    state.user = { id: 'tutor-1' }
    state.role = 'tutor'
    state.manageable = new Set([CA])
    state.learners = [S1]
    state.studentCourses = []
    state.failInsertInto = null
  })

  it('links the chosen library files in order and returns them on the homework page', async () => {
    const response = await homeworkRouter.request('/', post(setBody([N(2), N(1)])))
    expect(response.status).toBe(201)
    const { data } = await response.json() as any
    expect(state.tables.assignment_resources.map((row) => [row.note_id, row.position])).toEqual([[N(2), 0], [N(1), 1]])

    const page = await (await homeworkRouter.request(`/${data.id}`)).json() as any
    expect(page.data.files.map((f: any) => f.title)).toEqual(['File 2', 'File 1'])
    expect(JSON.stringify(page.data.files)).not.toContain('file_key')
  })

  it('refuses files the tutor cannot use: someone else\'s private file, a deleted one, another account\'s', async () => {
    for (const id of [N(3), N(4), N(5)]) {
      const response = await homeworkRouter.request('/', post(setBody([N(1), id])))
      expect(response.status).toBe(400)
      expect((await response.json() as any).code).toBe('RESOURCE_NOT_ALLOWED')
    }
    expect(state.tables.assignments).toHaveLength(0)
    expect(state.tables.assignment_resources).toHaveLength(0)
  })

  it('takes a lesson only when it is on the same course (one-off lessons have their own)', async () => {
    const L1 = '66666666-6666-4666-8666-000000000001'
    const L2 = '66666666-6666-4666-8666-000000000002'
    state.tables.live_classes = [{ id: L1, school_id: 'school-1', course_id: CA }, { id: L2, school_id: 'school-1', course_id: 'other-course' }]
    const ok = await homeworkRouter.request('/', post({ ...setBody([]), lesson_id: L1, for_student_ids: [S1] }))
    expect(ok.status).toBe(201)
    expect(state.tables.assignments.at(-1)).toMatchObject({ lesson_id: L1, for_student_ids: [S1] })
    const wrong = await homeworkRouter.request('/', post({ ...setBody([]), lesson_id: L2 }))
    expect(wrong.status).toBe(400)
    expect(((await wrong.json()) as any).code).toBe('LESSON_NOT_ON_COURSE')
  })

  it('takes at most 10 files', async () => {
    const ids = Array.from({ length: 11 }, (_, i) => `33333333-3333-4333-8333-0000000000${String(i + 10)}`)
    expect((await homeworkRouter.request('/', post(setBody(ids)))).status).toBe(400)
  })

  it('does not leave homework behind when its files cannot be saved', async () => {
    state.failInsertInto = 'assignment_resources'
    expect((await homeworkRouter.request('/', post(setBody([N(1)])))).status).toBe(503)
    expect(state.tables.assignments).toHaveLength(0)
  })

  it('Edit replaces the files, and leaves them alone when only the title changes', async () => {
    const { data } = await (await homeworkRouter.request('/', post(setBody([N(1)])))).json() as any
    expect((await homeworkRouter.request(`/${data.id}`, patch({ resource_ids: [N(2)] }))).status).toBe(200)
    expect(state.tables.assignment_resources.map((row) => row.note_id)).toEqual([N(2)])
    expect((await homeworkRouter.request(`/${data.id}`, patch({ title: 'Forces worksheet 2' }))).status).toBe(200)
    expect(state.tables.assignment_resources.map((row) => row.note_id)).toEqual([N(2)])
  })

  it('shows students the files, leaving out ones deleted from the library since', async () => {
    const { data } = await (await homeworkRouter.request('/', post(setBody([N(1), N(2)])))).json() as any
    state.tables.notes.find((row) => row.id === N(2))!.deleted_at = '2026-12-05T00:00:00Z'
    state.role = 'learner'
    state.user = { id: S1 }
    state.studentCourses = [CA]
    const page = await (await homeworkRouter.request(`/${data.id}`)).json() as any
    expect(page.data.files.map((f: any) => f.title)).toEqual(['File 1'])
  })

  describe('for a one-off lesson (no course)', () => {
    const ONE_OFF = '66666666-6666-4666-8666-000000000010'
    const NOT_MINE = '66666666-6666-4666-8666-000000000011'
    const S2 = '44444444-4444-4444-8444-000000000002'
    const oneOffBody = (lessonId: string, extra: Row = {}) => ({ lesson_id: lessonId, title: 'Fractions', deadline_at: '2037-03-05T17:00:00.000Z', resource_ids: [], ...extra })

    beforeEach(() => {
      state.manageable = new Set()
      state.tables.live_classes = [
        { id: ONE_OFF, school_id: 'school-1', course_id: null, students_managed: true, tutor_id: 'tutor-1', title: 'Maths help', scheduled_at: '2037-03-01T10:00:00Z' },
        { id: NOT_MINE, school_id: 'school-1', course_id: null, students_managed: true, tutor_id: 'tutor-2', title: 'Physics help', scheduled_at: '2037-03-01T10:00:00Z' },
      ]
      state.tables.lesson_students = [{ school_id: 'school-1', lesson_id: ONE_OFF, student_id: S1, removed_at: null }]
    })

    it('lets the tutor teaching it set homework, with no course', async () => {
      const response = await homeworkRouter.request('/', post(oneOffBody(ONE_OFF)))
      expect(response.status).toBe(201)
      expect(state.tables.assignments.at(-1)).toMatchObject({ course_id: null, lesson_id: ONE_OFF })
    })

    it('refuses another tutor, and students who are not in the lesson', async () => {
      expect((await homeworkRouter.request('/', post(oneOffBody(NOT_MINE)))).status).toBe(403)
      const outsider = await homeworkRouter.request('/', post(oneOffBody(ONE_OFF, { for_student_ids: [S2] })))
      expect(outsider.status).toBe(400)
      expect(state.tables.assignments).toHaveLength(0)
    })

    it('shows the homework to a student in the lesson and to nobody else', async () => {
      const { data } = await (await homeworkRouter.request('/', post(oneOffBody(ONE_OFF)))).json() as any
      state.role = 'learner'
      state.user = { id: S1 }
      expect((await homeworkRouter.request(`/${data.id}`)).status).toBe(200)
      state.user = { id: S2 }
      expect((await homeworkRouter.request(`/${data.id}`)).status).toBe(404)
    })
  })
})
