import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, any>

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  user: { id: 'student-1' } as any,
  enrolled: {} as Record<string, string[]>,
  fail: '' as string,
}))
const r2 = vi.hoisted(() => ({ download: vi.fn(async () => 'https://signed.test/file') }))

vi.mock('../storage/r2', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../storage/r2')>()
  return { ...actual, createPresignedDownload: r2.download, assertPrivateFileKey: () => undefined }
})
vi.mock('../lib/student-course-access', () => ({
  loadStudentCourseIds: async (studentId: string, schoolId: string) => (studentId === state.user.id ? state.enrolled[schoolId] || [] : []),
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', state.user); await next() },
}))
vi.mock('../lib/supabase', () => {
  function builder(name: string) {
    const preds: Array<(row: Row) => boolean> = []
    let order: Array<[string, boolean]> = []
    let range: [number, number] | null = null
    const run = () => {
      if (state.fail === name) return { data: null, error: { message: 'boom' } }
      let out = (state.tables[name] || []).filter((row) => preds.every((pred) => pred(row)))
      for (const [column, asc] of [...order].reverse()) out = [...out].sort((a, b) => (a[column] > b[column] ? 1 : a[column] < b[column] ? -1 : 0) * (asc ? 1 : -1))
      if (range) out = out.slice(range[0], range[1] + 1)
      return { data: out, error: null }
    }
    const value: any = {
      select: () => value,
      eq: (column: string, expected: any) => { preds.push((row) => row[column] === expected); return value },
      in: (column: string, values: any[]) => { preds.push((row) => values.includes(row[column])); return value },
      is: (column: string, expected: any) => { preds.push((row) => (row[column] ?? null) === expected); return value },
      order: (column: string, options?: any) => { order.push([column, options?.ascending !== false]); return value },
      range: (from: number, to: number) => { range = [from, to]; return value },
      maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
      then: (resolve: (v: any) => void, reject?: (e: any) => void) => Promise.resolve(run()).then(resolve, reject),
    }
    return value
  }
  return { supabase: { from: (name: string) => builder(name) } }
})

import { studentCoursesRouter } from './student-courses'

const A = 'school-a'
const B = 'school-b'
const C1 = '11111111-1111-4111-8111-000000000001'
const C2 = '11111111-1111-4111-8111-000000000002'
const C3 = '11111111-1111-4111-8111-000000000003'
const CSAMPLE = '11111111-1111-4111-8111-000000000004'
const CARCH = '11111111-1111-4111-8111-000000000005'
const CSUBJECT = '11111111-1111-4111-8111-000000000006'
const T = (n: number) => `22222222-2222-4222-8222-00000000000${n}`
const N1 = '33333333-3333-4333-8333-000000000001'
const N2 = '33333333-3333-4333-8333-000000000002'
const N3 = '33333333-3333-4333-8333-000000000003'
const F1 = '44444444-4444-4444-8444-000000000001'

const course = (id: string, school: string, name: string, extra: Row = {}): Row => ({ id, school_id: school, name, subject: 'Maths', level: null, colour: '#112233', description: null, is_trial: false, status: 'active', is_sample: false, archived_at: null, created_at: '2026-12-01T00:00:00Z', created_by: 'x', kind: 'course', ...extra })

function seed() {
  state.fail = ''
  state.user = { id: 'student-1' }
  state.enrolled = { [A]: [C1, C3, CSAMPLE, CARCH, CSUBJECT], [B]: [C2] }
  state.tables = {
    account_memberships: [
      { person_id: 'student-1', school_id: A, role: 'learner', status: 'active' },
      { person_id: 'student-1', school_id: B, role: 'learner', status: 'active' },
      { person_id: 'student-2', school_id: A, role: 'learner', status: 'active' },
    ],
    schools: [{ id: A, name: 'Chen Maths', is_active: true }, { id: B, name: 'Bright Minds', is_active: true }],
    courses: [
      course(C1, A, 'Algebra 1'), course(C2, B, 'Physics'), course(C3, A, 'Biology'),
      course(CSAMPLE, A, 'Sample', { is_sample: true }), course(CARCH, A, 'Old', { status: 'archived' }), course(CSUBJECT, A, 'Subject', { kind: 'subject' }),
    ],
    tutor_course_assignments: [{ school_id: A, course_id: C1, tutor_id: T(1) }, { school_id: B, course_id: C2, tutor_id: T(2) }],
    user_profiles: [{ id: T(1), first_name: 'Michael', last_name: 'Chen', email: 'm@x.test' }, { id: T(2), first_name: 'Bea', last_name: 'Bright', email: null }],
    course_plans: [{ id: 'p1', school_id: A, course_id: C1, status: 'active' }, { id: 'p3', school_id: A, course_id: C3, status: 'draft' }],
    plan_modules: [{ id: 'm1', school_id: A, plan_id: 'p1', title: 'Algebra', description: null, position: 1 }],
    plan_topics: [
      { id: 'tp1', school_id: A, module_id: 'm1', course_id: C1, title: 'Expanding', position: 1 },
      { id: 'tp2', school_id: A, module_id: 'm1', course_id: C1, title: 'Factorising', position: 2 },
      { id: 'tp3', school_id: A, module_id: 'm1', course_id: C1, title: 'Quadratics', position: 3 },
      { id: 'tp4', school_id: A, module_id: 'm1', course_id: C1, title: 'Graphs', position: 4 },
      { id: 'tp5', school_id: A, module_id: 'm1', course_id: C1, title: 'Surds', position: 5 },
    ],
    topic_statuses: [
      { school_id: A, course_id: C1, topic_id: 'tp1', student_id: 'student-1', status: 'knows_it', next_position: null, why: 'secret why', source: 'quiz' },
      { school_id: A, course_id: C1, topic_id: 'tp2', student_id: 'student-1', status: 'needs_work', next_position: null, why: 'secret', source: 'homework' },
      { school_id: A, course_id: C1, topic_id: 'tp3', student_id: 'student-1', status: 'needs_work', next_position: null, why: 'secret', source: 'starting_check' },
      { school_id: A, course_id: C1, topic_id: 'tp4', student_id: 'student-1', status: 'next', next_position: 1, why: null, source: 'by_hand' },
      { school_id: A, course_id: C1, topic_id: 'tp5', student_id: 'student-2', status: 'taught', next_position: null, why: null, source: 'by_hand' },
    ],
    topic_status_events: [
      { id: 'e1', school_id: A, course_id: C1, topic_id: 'tp2', student_id: 'student-1', event_type: 'changed', new_status: 'taught' },
      { id: 'e2', school_id: A, course_id: C1, topic_id: 'tp2', student_id: 'student-1', event_type: 'changed', new_status: 'needs_work' },
      { id: 'e3', school_id: A, course_id: C1, topic_id: 'tp3', student_id: 'student-1', event_type: 'changed', new_status: 'needs_work' },
      { id: 'e4', school_id: A, course_id: C1, topic_id: 'tp3', student_id: 'student-2', event_type: 'changed', new_status: 'taught' },
    ],
    course_resources: [
      { school_id: A, course_id: C1, note_id: N1, folder_id: null, created_at: '2026-12-02T00:00:00Z' },
      { school_id: A, course_id: C1, note_id: null, folder_id: F1, created_at: '2026-12-03T00:00:00Z' },
      { school_id: A, course_id: C3, note_id: N3, folder_id: null, created_at: '2026-12-03T00:00:00Z' },
    ],
    resource_folders: [{ id: F1, school_id: A, name: 'Worksheets' }],
    notes: [
      { id: N1, school_id: A, title: 'Notes', file_name: 'n.pdf', file_type: 'pdf', file_size_bytes: 10, folder_id: null, deleted_at: null, created_at: '2026-12-01T00:00:00Z', file_key: 'secret/key1', tutor_id: T(1) },
      { id: N2, school_id: A, title: 'In folder', file_name: 'f.pdf', file_type: 'pdf', file_size_bytes: 10, folder_id: F1, deleted_at: null, created_at: '2026-12-01T00:00:00Z', file_key: 'secret/key2', tutor_id: T(1) },
      { id: N3, school_id: A, title: 'Biology file', file_name: 'b.pdf', file_type: 'pdf', file_size_bytes: 10, folder_id: null, deleted_at: null, created_at: '2026-12-01T00:00:00Z', file_key: 'secret/key3', tutor_id: T(1) },
    ],
  }
  r2.download.mockClear()
}

const get = async (path: string) => {
  const response = await studentCoursesRouter.request(path)
  const text = await response.text()
  return { status: response.status, text, body: JSON.parse(text) as any }
}

describe('student courses', () => {
  beforeEach(seed)

  it('lists only the courses the student is enrolled in, across tutors, never sample, archived or subjects', async () => {
    const { status, body } = await get('/')
    expect(status).toBe(200)
    expect(body.data.items.map((item: any) => item.name)).toEqual(['Physics', 'Algebra 1', 'Biology'])
    expect(body.data.items[1]).toMatchObject({ account: { id: A, name: 'Chen Maths' }, tutors: [{ first_name: 'Michael', last_name: 'Chen' }], progress: { covered: 2, total: 5 }, next_topic: 'Graphs' })
  })

  it('has no progress for a course with no plan or only a Draft', async () => {
    const { body } = await get('/')
    expect(body.data.items.find((item: any) => item.name === 'Physics').progress).toBeNull()
    expect(body.data.items.find((item: any) => item.name === 'Biology').progress).toBeNull()
  })

  it('shows Needs work as Taught only when the topic was ever Taught, and as no mark otherwise', async () => {
    const { body } = await get(`/${C1}`)
    const topics = body.data.plan.modules[0].topics.map((topic: any) => [topic.title, topic.status])
    expect(topics).toEqual([['Expanding', 'knows_it'], ['Factorising', 'taught'], ['Quadratics', 'none'], ['Graphs', 'next'], ['Surds', 'none']])
    expect(body.data.plan).toMatchObject({ covered: 2, total: 5, next_topic: 'Graphs' })
  })

  it('never returns Needs work, why lines, sources, keys or another student\'s rows anywhere', async () => {
    for (const path of ['/', `/${C1}`, `/${C3}`]) {
      const { text } = await get(path)
      expect(text).not.toMatch(/needs[_ ]work/i)
      for (const secret of ['secret', '"why"', '"source"', 'file_key', 'student-2', 'proposal', 'history', 'email']) expect(text).not.toContain(secret)
    }
  })

  it('answers 404 without leaking for other people\'s, sample, archived, subject and unknown courses', async () => {
    for (const id of [CSAMPLE, CARCH, CSUBJECT, '11111111-1111-4111-8111-0000000000ff', 'not-a-uuid']) {
      const result = await get(`/${id}`)
      expect(result.status).toBe(404)
      expect(result.text).not.toMatch(/needs[_ ]work/i)
    }
    state.user = { id: 'student-3' }
    expect((await get(`/${C1}`)).status).toBe(404)
    expect((await get('/')).body.data.items).toEqual([])
  })

  it('lists resources shared with the course, including files in attached folders, and nothing from other courses', async () => {
    const { body } = await get(`/${C1}`)
    expect(body.data.resources).toHaveLength(2)
    const titles = body.data.resources.flatMap((item: any) => item.kind === 'file' ? [item.file.title] : item.folder.files.map((file: any) => file.title)).sort()
    expect(titles).toEqual(['In folder', 'Notes'])
  })

  it('opens a shared file and a file in an attached folder, and refuses others', async () => {
    expect((await get(`/${C1}/files/${N1}/download`)).body.data.download_url).toBe('https://signed.test/file')
    expect((await get(`/${C1}/files/${N2}/download?download=1`)).status).toBe(200)
    expect((await get(`/${C1}/files/${N3}/download`)).status).toBe(404)
    state.tables.notes[0].deleted_at = '2026-12-05T00:00:00Z'
    expect((await get(`/${C1}/files/${N1}/download`)).status).toBe(404)
    expect((await get(`/${CARCH}/files/${N1}/download`)).status).toBe(404)
  })

  it('answers 503 with no internals when a lookup fails', async () => {
    state.fail = 'account_memberships'
    const result = await get('/')
    state.fail = ''
    expect(result.status).toBe(503)
    expect(result.body.code).toBe('STUDENT_COURSES_UNAVAILABLE')
  })
})
