import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, any>

const state = vi.hoisted(() => ({
  tables: {} as Record<string, Row[]>,
  user: { id: 'tutor-1', school_id: 'school-1' } as any,
  role: 'tutor' as 'admin' | 'tutor' | 'learner',
  accountId: 'school-1',
  usage: { bytes: 0, uploads_today: 0 },
  reachable: new Set<string>(),
  studentCourses: [] as string[],
  manageable: new Set<string>(),
  nextId: 1,
}))

const intents = vi.hoisted(() => ({
  recordUploadIntent: vi.fn(async () => undefined),
  consumeUploadIntent: vi.fn(async () => 'consumed'),
  releaseUploadIntent: vi.fn(async () => undefined),
}))
const r2 = vi.hoisted(() => ({
  presign: vi.fn(async () => ({ presignedUrl: 'https://upload.test/x', fileKey: 'schools/school-1/private/note/library/abc.pdf', expiresInSeconds: 900 })),
  download: vi.fn(async () => 'https://signed.test/file'),
  verify: vi.fn(async () => ({ checksum: 'x' })),
}))

vi.mock('../storage/upload-intents', () => intents)
vi.mock('../storage/r2', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../storage/r2')>()
  return { ...actual, createPresignedUpload: r2.presign, createPresignedDownload: r2.download, verifyPrivateUpload: r2.verify }
})
vi.mock('../lib/course-reach', () => ({
  reachProductCourse: async (_c: any, id: string) => (state.reachable.has(id) ? { id, name: `Course ${id}` } : null),
}))
vi.mock('../lib/course-management-access', () => ({
  tutorCanManageCourse: async (_user: any, id: string) => ({ allowed: state.manageable.has(id) }),
}))
vi.mock('../lib/student-course-access', () => ({
  loadStudentCourseIds: async () => state.studentCourses,
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => { c.set('user', state.user); await next() },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => {
    c.set('account', { id: state.accountId, membershipId: 'm-1', role: state.role })
    await next()
  },
  requireMembershipRole: (...roles: string[]) => async (c: any, next: () => Promise<void>) => {
    if (!roles.includes(c.get('account')?.role)) return c.json({ error: 'Insufficient role', code: 'INSUFFICIENT_ROLE' }, 403)
    await next()
  },
}))

vi.mock('../lib/supabase', () => {
  type Pred = (row: Row) => boolean
  function orPredicate(expression: string): Pred {
    const parts = expression.split(/,(?![^()]*\))/)
    const preds = parts.map((part): Pred => {
      const [column, op, ...rest] = part.split('.')
      const value = rest.join('.')
      if (op === 'eq') return (row) => String(row[column]) === value
      if (op === 'in') return (row) => value.slice(1, -1).split(',').includes(String(row[column]))
      return () => false
    })
    return (row) => preds.some((pred) => pred(row))
  }
  function builder(name: string) {
    let mode: 'select' | 'insert' | 'update' | 'delete' = 'select'
    let payload: any
    let count = false
    let head = false
    let order: Array<[string, boolean]> = []
    let range: [number, number] | null = null
    const preds: Pred[] = []
    const table = () => (state.tables[name] ||= [])
    const run = () => {
      const rows = table()
      if (mode === 'insert') {
        const list = (Array.isArray(payload) ? payload : [payload]).map((row: Row) => ({ id: `id-${state.nextId++}`, created_at: '2026-12-08T10:00:00Z', deleted_at: null, team_shared: false, folder_id: null, ...row }))
        if (name === 'resource_folders' && list.some((item: Row) => rows.some((row) => row.owner_id === item.owner_id && String(row.name).toLowerCase() === String(item.name).toLowerCase()))) {
          return { data: null, error: { code: '23505' } }
        }
        rows.push(...list)
        return { data: list, error: null }
      }
      const matched = rows.filter((row) => preds.every((pred) => pred(row)))
      if (mode === 'update') { matched.forEach((row) => Object.assign(row, payload)); return { data: matched, error: null } }
      if (mode === 'delete') { state.tables[name] = rows.filter((row) => !matched.includes(row)); return { data: matched, error: null } }
      let out = [...matched]
      for (const [column, ascending] of [...order].reverse()) {
        out.sort((a, b) => (a[column] > b[column] ? 1 : a[column] < b[column] ? -1 : 0) * (ascending ? 1 : -1))
      }
      if (range) out = out.slice(range[0], range[1] + 1)
      return { data: head ? null : out, error: null, count: count ? matched.length : undefined }
    }
    const value: any = {
      select: (_columns?: string, options?: any) => { if (mode === 'select') { count = Boolean(options?.count); head = Boolean(options?.head) } return value },
      insert: (rows: any) => { mode = 'insert'; payload = rows; return value },
      update: (patch: any) => { mode = 'update'; payload = patch; return value },
      delete: () => { mode = 'delete'; return value },
      eq: (column: string, expected: any) => { preds.push((row) => row[column] === expected); return value },
      in: (column: string, values: any[]) => { preds.push((row) => values.includes(row[column])); return value },
      is: (column: string, expected: any) => { preds.push((row) => (row[column] ?? null) === expected); return value },
      not: (column: string, _op: string, expected: any) => { preds.push((row) => (row[column] ?? null) !== expected); return value },
      or: (expression: string) => { preds.push(orPredicate(expression)); return value },
      ilike: (column: string, pattern: string) => {
        const needle = pattern.replace(/^%|%$/g, '').toLowerCase()
        preds.push((row) => String(row[column]).toLowerCase().includes(needle)); return value
      },
      gte: (column: string, v: any) => { preds.push((row) => row[column] >= v); return value },
      lte: (column: string, v: any) => { preds.push((row) => row[column] <= v); return value },
      order: (column: string, options?: any) => { order.push([column, options?.ascending !== false]); return value },
      range: (from: number, to: number) => { range = [from, to]; return value },
      limit: () => value,
      maybeSingle: async () => { const r: any = run(); return { data: r.data?.[0] ?? null, error: r.error } },
      single: async () => { const r: any = run(); return { data: r.data?.[0] ?? null, error: r.error } },
      then: (resolve: (v: any) => void, reject?: (e: any) => void) => Promise.resolve(run()).then(resolve, reject),
    }
    return value
  }
  return {
    supabase: {
      from: (name: string) => builder(name),
      rpc: async (name: string) => (name === 'resource_usage' ? { data: state.usage, error: null } : { data: null, error: null }),
    },
  }
})

import { resourcesRouter } from './resources'

const CA = '11111111-1111-4111-8111-00000000000a'
const CB = '11111111-1111-4111-8111-00000000000b'
const F1 = '22222222-2222-4222-8222-000000000001'
const N = (n: number) => `33333333-3333-4333-8333-00000000000${n}`
const MB = 1024 * 1024

function note(n: number, extra: Row = {}): Row {
  return {
    id: N(n), school_id: 'school-1', tutor_id: 'tutor-1', title: `File ${n}`, file_key: `schools/school-1/private/note/library/${n}.pdf`,
    file_name: `file-${n}.pdf`, file_type: 'pdf', file_size_bytes: MB, folder_id: null, team_shared: false, deleted_at: null,
    created_at: `2026-12-0${n}T10:00:00Z`, origin: 'library', ...extra,
  }
}

function seed() {
  state.tables = {
    schools: [{ id: 'school-1', account_type: 'centre' }, { id: 'school-2', account_type: 'centre' }],
    user_profiles: [
      { id: 'tutor-1', first_name: 'Tia', last_name: 'Tutor' },
      { id: 'tutor-2', first_name: 'Tom', last_name: 'Other' },
      { id: 'admin-1', first_name: 'Ada', last_name: 'Admin' },
    ],
    courses: [{ id: CA, school_id: 'school-1', name: 'Algebra', colour: '#123456', kind: 'course', status: 'active', is_sample: false }, { id: CB, school_id: 'school-1', name: 'Biology', colour: null, kind: 'course', status: 'active', is_sample: false }],
    resource_folders: [{ id: F1, school_id: 'school-1', owner_id: 'tutor-2', name: 'Team worksheets', team_shared: true, created_at: '2026-12-01T00:00:00Z' }],
    notes: [
      note(1),
      note(2, { tutor_id: 'tutor-2', title: 'Private of Tom' }),
      note(3, { tutor_id: 'tutor-2', team_shared: true, title: 'Shared by Tom' }),
      note(4, { tutor_id: 'tutor-2', folder_id: F1, title: 'In team folder' }),
      note(5, { school_id: 'school-2', tutor_id: 'tutor-9', title: 'Other account' }),
    ],
    course_resources: [],
  }
  state.user = { id: 'tutor-1', school_id: 'school-1' }
  state.role = 'tutor'
  state.accountId = 'school-1'
  state.usage = { bytes: 10 * MB, uploads_today: 2 }
  state.reachable = new Set([CA])
  state.manageable = new Set([CA])
  state.studentCourses = []
  state.nextId = 1
}

const json = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const send = (method: string, body?: unknown) => ({ method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })

describe('resources library', () => {
  beforeEach(() => { vi.clearAllMocks(); seed() })

  describe('who sees which files', () => {
    it('shows a tutor their own files, team-shared files and files in team folders, nothing else', async () => {
      const response = await resourcesRouter.request('/library?all=1')
      expect(response.status).toBe(200)
      const body = await response.json() as any
      expect(body.data.files.map((f: any) => f.title).sort()).toEqual(['File 1', 'In team folder', 'Shared by Tom'])
      expect(body.data.files.find((f: any) => f.title === 'Shared by Tom').can_change).toBe(false)
      expect(body.data.files.find((f: any) => f.title === 'File 1').can_change).toBe(true)
    })

    it('shows only files outside folders until "Show files in folders" is on', async () => {
      const body = await (await resourcesRouter.request('/library')).json() as any
      expect(body.data.files.map((f: any) => f.title).sort()).toEqual(['File 1', 'Shared by Tom'])
      expect(body.data.folders).toHaveLength(1)
      expect(body.data.folders[0]).toMatchObject({ name: 'Team worksheets', file_count: 1, can_change: false })
    })

    it('shows an admin every file of the account and none of another account', async () => {
      state.role = 'admin'
      state.user = { id: 'admin-1', school_id: 'school-1' }
      const body = await (await resourcesRouter.request('/library?all=1')).json() as any
      expect(body.data.files).toHaveLength(4)
      expect(body.data.files.map((f: any) => f.title)).not.toContain('Other account')
    })

    it('does not show deleted files, and hides a private folder of someone else', async () => {
      state.tables.notes[0].deleted_at = '2026-12-05T00:00:00Z'
      state.tables.resource_folders[0].team_shared = false
      const body = await (await resourcesRouter.request('/library?all=1')).json() as any
      expect(body.data.files.map((f: any) => f.title)).toEqual(['Shared by Tom'])
      expect(body.data.folders).toHaveLength(0)
      expect((await resourcesRouter.request(`/library?folder_id=${F1}`)).status).toBe(404)
    })

    it('searches, filters by type and sorts', async () => {
      state.tables.notes.push(note(6, { title: 'Photo of board', file_type: 'png', file_name: 'b.png' }))
      const search = await (await resourcesRouter.request('/library?all=1&q=photo')).json() as any
      expect(search.data.files.map((f: any) => f.title)).toEqual(['Photo of board'])
      const images = await (await resourcesRouter.request('/library?all=1&type=images')).json() as any
      expect(images.data.files).toHaveLength(1)
      const sorted = await (await resourcesRouter.request('/library?all=1&sort=name&dir=asc')).json() as any
      expect(sorted.data.files.map((f: any) => f.title)).toEqual(['File 1', 'In team folder', 'Photo of board', 'Shared by Tom'])
      expect((await resourcesRouter.request('/library?type=videos')).status).toBe(400)
    })

    it('rejects students from the library', async () => {
      state.role = 'learner'
      expect((await resourcesRouter.request('/library')).status).toBe(403)
    })

    it('reports storage use and flags 80 percent', async () => {
      state.usage = { bytes: 4.1 * 1024 * MB, uploads_today: 3 }
      const body = await (await resourcesRouter.request('/library')).json() as any
      expect(body.data.usage).toMatchObject({ nearly_full: true, full: false, uploads_today: 3, uploads_per_day: 200 })
    })
  })

  describe('folders', () => {
    it('creates a folder and refuses a duplicate name', async () => {
      const first = await resourcesRouter.request('/folders', json({ name: 'Algebra worksheets' }))
      expect(first.status).toBe(201)
      const second = await resourcesRouter.request('/folders', json({ name: 'algebra worksheets' }))
      expect(second.status).toBe(409)
      expect(await second.json()).toMatchObject({ code: 'FOLDER_EXISTS' })
    })

    it('lets only an agency admin share a folder with the team', async () => {
      expect((await resourcesRouter.request('/folders', json({ name: 'A', team_shared: true }))).status).toBe(403)
      state.role = 'admin'
      state.user = { id: 'admin-1', school_id: 'school-1' }
      expect((await resourcesRouter.request('/folders', json({ name: 'B', team_shared: true }))).status).toBe(201)
      state.tables.schools[0].account_type = 'independent'
      expect((await resourcesRouter.request('/folders', json({ name: 'C', team_shared: true }))).status).toBe(403)
    })

    it('does not let a tutor rename or delete a folder of someone else, but lets an admin', async () => {
      expect((await resourcesRouter.request(`/folders/${F1}`, send('PATCH', { name: 'Mine' }))).status).toBe(403)
      expect((await resourcesRouter.request(`/folders/${F1}`, send('DELETE'))).status).toBe(403)
      state.role = 'admin'
      state.user = { id: 'admin-1', school_id: 'school-1' }
      expect((await resourcesRouter.request(`/folders/${F1}`, send('PATCH', { name: 'Renamed' }))).status).toBe(200)
    })

    it('asks for confirmation before deleting a folder that holds files or is attached', async () => {
      state.role = 'admin'
      state.user = { id: 'admin-1', school_id: 'school-1' }
      state.tables.course_resources.push({ id: 'cr-1', school_id: 'school-1', course_id: CA, folder_id: F1, note_id: null })
      const first = await resourcesRouter.request(`/folders/${F1}`, send('DELETE'))
      expect(first.status).toBe(409)
      expect(await first.json()).toMatchObject({ code: 'FOLDER_IN_USE', details: { files: 1, courses: 1 } })
      expect((await resourcesRouter.request(`/folders/${F1}?confirm=1`, send('DELETE'))).status).toBe(200)
      expect(state.tables.resource_folders).toHaveLength(0)
    })
  })

  describe('uploads', () => {
    const presign = (body: Row) => resourcesRouter.request('/uploads/presign', json(body))
    const good = { file_name: 'sheet.pdf', content_type: 'application/pdf', file_size_bytes: 2 * MB }

    it('names the file type that is not accepted', async () => {
      const response = await presign({ file_name: 'setup.exe', content_type: 'application/x-msdownload', file_size_bytes: 1000 })
      expect(response.status).toBe(400)
      expect((await response.json() as any).error).toBe("Kanvise can't use .exe files. Upload a PDF, Word, PowerPoint or image file.")
    })

    it('refuses a name that does not match its type, and video', async () => {
      expect((await presign({ ...good, file_name: 'sheet.exe' })).status).toBe(400)
      const video = await presign({ file_name: 'a.mp4', content_type: 'video/mp4', file_size_bytes: 1000 })
      expect((await video.json() as any).error).toBe("Kanvise can't store videos yet. Put a link in the instructions instead.")
    })

    it('refuses a file over 20 MB and accepts exactly 20 MB', async () => {
      const big = await presign({ ...good, file_size_bytes: 20 * MB + 1 })
      expect(big.status).toBe(413)
      expect((await big.json() as any).error).toBe('That file is too big. The limit is 20 MB.')
      expect((await presign({ ...good, file_size_bytes: 20 * MB })).status).toBe(200)
    })

    it('accepts Word and PowerPoint files, old and new', async () => {
      for (const [name, type] of [['a.doc', 'application/msword'], ['a.ppt', 'application/vnd.ms-powerpoint']]) {
        expect((await presign({ file_name: name, content_type: type, file_size_bytes: 1000 })).status).toBe(200)
      }
    })

    it('stops at 5 GB of storage and at 200 uploads a day', async () => {
      state.usage = { bytes: 5 * 1024 * MB - 1000, uploads_today: 0 }
      const full = await presign(good)
      expect(full.status).toBe(409)
      expect((await full.json() as any).error).toBe("Your account's storage is full. Delete files you no longer need to upload more.")
      state.usage = { bytes: 0, uploads_today: 200 }
      const busy = await presign(good)
      expect(busy.status).toBe(429)
      expect((await busy.json() as any).error).toBe("You've uploaded a lot today. Try again tomorrow.")
      expect(r2.presign).not.toHaveBeenCalled()
    })

    it('records a library intent for the signed-in person', async () => {
      const response = await presign(good)
      expect(response.status).toBe(200)
      expect(intents.recordUploadIntent).toHaveBeenCalledWith(expect.objectContaining({
        schoolId: 'school-1', requesterId: 'tutor-1', entityType: 'note', contextId: 'library',
      }))
      expect(r2.presign).toHaveBeenCalledWith(expect.objectContaining({ contextId: 'library', entityType: 'note' }))
    })

    it('registers a file in the library with its folder and courses', async () => {
      state.tables.resource_folders.push({ id: '44444444-4444-4444-8444-000000000001', school_id: 'school-1', owner_id: 'tutor-1', name: 'Mine', team_shared: false })
      const response = await resourcesRouter.request('/files', json({
        file_key: 'schools/school-1/private/note/library/abc.pdf', file_name: 'Past paper.pdf', content_type: 'application/pdf',
        file_size_bytes: 2 * MB, folder_id: '44444444-4444-4444-8444-000000000001', course_ids: [CA],
      }))
      expect(response.status).toBe(201)
      expect(intents.consumeUploadIntent).toHaveBeenCalledOnce()
      const saved = state.tables.notes.find((row) => row.file_key.endsWith('abc.pdf'))!
      expect(saved).toMatchObject({ origin: 'library', course_id: null, tutor_id: 'tutor-1', title: 'Past paper', file_type: 'pdf' })
      expect(state.tables.course_resources).toEqual([expect.objectContaining({ course_id: CA, note_id: saved.id })])
    })

    it('keeps the saved file and answers 201 when sharing it with the courses fails', async () => {
      const original = state.tables.course_resources.push
      state.tables.course_resources.push = () => { throw new Error('insert failed') }
      try {
        const response = await resourcesRouter.request('/files', json({
          file_key: 'schools/school-1/private/note/library/xyz.pdf', file_name: 'Notes.pdf', content_type: 'application/pdf',
          file_size_bytes: 2 * MB, course_ids: [CA],
        }))
        expect(response.status).toBe(201)
        expect((await response.json() as any).attach_failed).toBe(true)
        expect(state.tables.notes.some((row) => row.file_key.endsWith('xyz.pdf'))).toBe(true)
      } finally { state.tables.course_resources.push = original }
    })

    it('refuses to register into a course the tutor does not teach, without using the upload', async () => {
      const response = await resourcesRouter.request('/files', json({
        file_key: 'schools/school-1/private/note/library/abc.pdf', file_name: 'a.pdf', content_type: 'application/pdf',
        file_size_bytes: MB, course_ids: [CB],
      }))
      expect(response.status).toBe(403)
      expect(intents.consumeUploadIntent).not.toHaveBeenCalled()
    })

    it('refuses a key outside the library path and another person\'s folder', async () => {
      const outside = await resourcesRouter.request('/files', json({
        file_key: 'schools/school-2/private/note/library/abc.pdf', file_name: 'a.pdf', content_type: 'application/pdf', file_size_bytes: MB,
      }))
      expect(outside.status).toBe(403)
      const folder = await resourcesRouter.request('/files', json({
        file_key: 'schools/school-1/private/note/library/abc.pdf', file_name: 'a.pdf', content_type: 'application/pdf', file_size_bytes: MB, folder_id: F1,
      }))
      expect(folder.status).toBe(404)
    })
  })

  describe('changing and deleting files', () => {
    it('renames and moves the tutor\'s own file, not someone else\'s', async () => {
      expect((await resourcesRouter.request(`/files/${N(1)}`, send('PATCH', { title: 'Renamed' }))).status).toBe(200)
      expect(state.tables.notes[0].title).toBe('Renamed')
      const shared = await resourcesRouter.request(`/files/${N(3)}`, send('PATCH', { title: 'Mine now' }))
      expect(shared.status).toBe(403)
      const hidden = await resourcesRouter.request(`/files/${N(2)}`, send('PATCH', { title: 'Peek' }))
      expect(hidden.status).toBe(404)
    })

    it('does not let a tutor put team sharing on a file', async () => {
      expect((await resourcesRouter.request(`/files/${N(1)}`, send('PATCH', { team_shared: true }))).status).toBe(403)
    })

    it('asks first when a file is attached to courses, then deletes softly', async () => {
      state.tables.course_resources.push({ id: 'cr-1', school_id: 'school-1', course_id: CA, note_id: N(1), folder_id: null })
      const first = await resourcesRouter.request(`/files/${N(1)}`, send('DELETE'))
      expect(first.status).toBe(409)
      expect(await first.json()).toMatchObject({ code: 'RESOURCE_IN_USE', details: { courses: 1 } })
      expect(state.tables.notes[0].deleted_at).toBeNull()
      const confirmed = await resourcesRouter.request(`/files/${N(1)}?confirm=1`, send('DELETE'))
      expect(confirmed.status).toBe(200)
      expect(state.tables.notes[0].deleted_at).not.toBeNull()
      expect(state.tables.notes).toHaveLength(5)
    })

    it('lists recently deleted files with days left and restores them', async () => {
      state.tables.notes[0].deleted_at = new Date(Date.now() - 5 * 86_400_000).toISOString()
      const list = await (await resourcesRouter.request('/deleted')).json() as any
      expect(list.data).toHaveLength(1)
      expect(list.data[0].days_left).toBe(25)
      expect((await resourcesRouter.request(`/files/${N(1)}/restore`, send('POST'))).status).toBe(200)
      expect(state.tables.notes[0].deleted_at).toBeNull()
    })

    it('does not let a tutor delete or restore another tutor\'s file', async () => {
      expect((await resourcesRouter.request(`/files/${N(3)}?confirm=1`, send('DELETE'))).status).toBe(403)
      state.tables.notes[2].deleted_at = '2026-12-05T00:00:00Z'
      expect((await resourcesRouter.request(`/files/${N(3)}/restore`, send('POST'))).status).toBe(404)
    })

    it('lets an admin delete any file of the account but not another account\'s', async () => {
      state.role = 'admin'
      state.user = { id: 'admin-1', school_id: 'school-1' }
      expect((await resourcesRouter.request(`/files/${N(2)}?confirm=1`, send('DELETE'))).status).toBe(200)
      expect((await resourcesRouter.request(`/files/${N(5)}?confirm=1`, send('DELETE'))).status).toBe(404)
    })
  })

  describe('sharing to courses', () => {
    it('shares a file to a course the tutor teaches and removes it again', async () => {
      const added = await resourcesRouter.request(`/files/${N(1)}/courses`, send('PUT', { course_ids: [CA] }))
      expect(added.status).toBe(200)
      expect((await added.json() as any).data.courses).toMatchObject([{ id: CA, name: 'Algebra', colour: '#123456' }])
      const removed = await resourcesRouter.request(`/files/${N(1)}/courses`, send('PUT', { course_ids: [] }))
      expect((await removed.json() as any).data.courses).toEqual([])
      expect(state.tables.course_resources).toHaveLength(0)
    })

    it('refuses a course the tutor does not teach', async () => {
      const response = await resourcesRouter.request(`/files/${N(1)}/courses`, send('PUT', { course_ids: [CB] }))
      expect(response.status).toBe(403)
      expect(state.tables.course_resources).toHaveLength(0)
    })

    it('keeps attachments to courses the tutor cannot reach when they change their own', async () => {
      state.tables.course_resources.push({ id: 'cr-b', school_id: 'school-1', course_id: CB, note_id: N(1), folder_id: null })
      await resourcesRouter.request(`/files/${N(1)}/courses`, send('PUT', { course_ids: [CA] }))
      expect(state.tables.course_resources.map((row) => row.course_id).sort()).toEqual([CA, CB].sort())
    })

    it('lets a tutor use a team-shared file in their course, not a private one', async () => {
      expect((await resourcesRouter.request(`/files/${N(3)}/courses`, send('PUT', { course_ids: [CA] }))).status).toBe(200)
      expect((await resourcesRouter.request(`/files/${N(2)}/courses`, send('PUT', { course_ids: [CA] }))).status).toBe(404)
    })

    it('lets an admin share to any course of the account', async () => {
      state.role = 'admin'
      state.user = { id: 'admin-1', school_id: 'school-1' }
      state.reachable = new Set([CA, CB])
      expect((await resourcesRouter.request(`/files/${N(2)}/courses`, send('PUT', { course_ids: [CA, CB] }))).status).toBe(200)
      expect(state.tables.course_resources).toHaveLength(2)
    })
  })

  describe('a course\'s Resources tab', () => {
    it('lists attached files and folders with the files in them for staff', async () => {
      state.tables.course_resources.push(
        { id: 'cr-1', school_id: 'school-1', course_id: CA, note_id: N(1), folder_id: null, created_at: '2026-12-02T00:00:00Z' },
        { id: 'cr-2', school_id: 'school-1', course_id: CA, note_id: null, folder_id: F1, created_at: '2026-12-03T00:00:00Z' },
      )
      const body = await (await resourcesRouter.request(`/courses/${CA}`)).json() as any
      expect(body.data.can_edit).toBe(true)
      expect(body.data.items.map((i: any) => i.kind)).toEqual(['folder', 'file'])
      expect(body.data.items[0].folder.files.map((f: any) => f.title)).toEqual(['In team folder'])
      expect(body.data.items[1].attachment_id).toBe('cr-1')
    })

    it('answers 404 for a course the tutor cannot reach', async () => {
      expect((await resourcesRouter.request(`/courses/${CB}`)).status).toBe(404)
    })

    it('attaches a file and a folder from the library, once each', async () => {
      const body = { note_ids: [N(1), N(3)], folder_ids: [F1] }
      expect((await resourcesRouter.request(`/courses/${CA}/attachments`, json(body))).status).toBe(201)
      expect((await resourcesRouter.request(`/courses/${CA}/attachments`, json(body))).status).toBe(201)
      expect(state.tables.course_resources).toHaveLength(3)
    })

    it('refuses to attach a file the tutor cannot see', async () => {
      expect((await resourcesRouter.request(`/courses/${CA}/attachments`, json({ note_ids: [N(2)] }))).status).toBe(404)
      expect((await resourcesRouter.request(`/courses/${CB}/attachments`, json({ note_ids: [N(1)] }))).status).toBe(404)
      expect(state.tables.course_resources).toHaveLength(0)
    })

    it('removes from the course only, keeping the file', async () => {
      state.tables.course_resources.push({ id: 'cr-1', school_id: 'school-1', course_id: CA, note_id: N(1), folder_id: null })
      expect((await resourcesRouter.request(`/courses/${CA}/attachments/cr-1`, send('DELETE'))).status).toBe(404)
      state.tables.course_resources[0].id = '55555555-5555-4555-8555-000000000001'
      expect((await resourcesRouter.request(`/courses/${CA}/attachments/55555555-5555-4555-8555-000000000001`, send('DELETE'))).status).toBe(200)
      expect(state.tables.course_resources).toHaveLength(0)
      expect(state.tables.notes.some((row) => row.id === N(1))).toBe(true)
    })
  })

  describe('students', () => {
    beforeEach(() => {
      state.role = 'learner'
      state.user = { id: 'student-1', school_id: 'school-1' }
      state.studentCourses = [CA]
      state.tables.course_resources.push(
        { id: 'cr-1', school_id: 'school-1', course_id: CA, note_id: N(1), folder_id: null, created_at: '2026-12-02T00:00:00Z' },
        { id: 'cr-2', school_id: 'school-1', course_id: CA, note_id: null, folder_id: F1, created_at: '2026-12-03T00:00:00Z' },
        { id: 'cr-3', school_id: 'school-1', course_id: CB, note_id: N(3), folder_id: null, created_at: '2026-12-03T00:00:00Z' },
      )
    })

    it('lists what is shared with their course, without owners, keys or other courses\' files', async () => {
      const response = await resourcesRouter.request(`/courses/${CA}`)
      expect(response.status).toBe(200)
      const body = await response.json() as any
      expect(body.data.can_edit).toBe(false)
      expect(JSON.stringify(body)).not.toContain('file_key')
      expect(JSON.stringify(body)).not.toContain('owner_name')
      expect(JSON.stringify(body)).not.toContain('Shared by Tom')
      expect(body.data.items.flatMap((i: any) => i.kind === 'file' ? [i.file.title] : i.folder.files.map((f: any) => f.title)).sort()).toEqual(['File 1', 'In team folder'])
    })

    it('answers 404 for a course they are not on', async () => {
      expect((await resourcesRouter.request(`/courses/${CB}`)).status).toBe(404)
    })

    it('answers 404 for the files of an archived course, in the list and on download', async () => {
      state.tables.courses[0].status = 'archived'
      expect((await resourcesRouter.request(`/courses/${CA}`)).status).toBe(404)
      expect((await resourcesRouter.request(`/files/${N(1)}/download`)).status).toBe(404)
    })

    it('hides files that were deleted', async () => {
      state.tables.notes[0].deleted_at = '2026-12-05T00:00:00Z'
      const body = await (await resourcesRouter.request(`/courses/${CA}`)).json() as any
      expect(body.data.items.filter((i: any) => i.kind === 'file')).toHaveLength(0)
      expect((await resourcesRouter.request(`/files/${N(1)}/download`)).status).toBe(404)
    })

    it('opens an attached file and a file in an attached folder through a signed link', async () => {
      for (const n of [1, 4]) {
        const response = await resourcesRouter.request(`/files/${N(n)}/download`)
        expect(response.status).toBe(200)
        expect((await response.json() as any).data.download_url).toBe('https://signed.test/file')
      }
      expect(r2.download).toHaveBeenCalledWith('schools/school-1/private/note/library/1.pdf', 'school-1', 900, undefined)
    })

    it('does not open a file that is only attached to another course, or not attached at all', async () => {
      expect((await resourcesRouter.request(`/files/${N(3)}/download`)).status).toBe(404)
      expect((await resourcesRouter.request(`/files/${N(2)}/download`)).status).toBe(404)
      expect((await resourcesRouter.request(`/files/${N(5)}/download`)).status).toBe(404)
      expect(r2.download).not.toHaveBeenCalled()
    })

    it('opens a library file on homework set for them or their whole course, and not homework set for someone else', async () => {
      state.tables.assignments = [
        { id: 'hw-all', school_id: 'school-1', course_id: CA, is_published: true, for_student_ids: null },
        { id: 'hw-other', school_id: 'school-1', course_id: CA, is_published: true, for_student_ids: ['student-2'] },
        { id: 'hw-draft', school_id: 'school-1', course_id: CA, is_published: false, for_student_ids: null },
      ]
      state.tables.assignment_resources = [{ school_id: 'school-1', assignment_id: 'hw-other', note_id: N(2) }]
      expect((await resourcesRouter.request(`/files/${N(2)}/download`)).status).toBe(404)
      state.tables.assignment_resources.push({ school_id: 'school-1', assignment_id: 'hw-draft', note_id: N(2) })
      expect((await resourcesRouter.request(`/files/${N(2)}/download`)).status).toBe(404)
      state.tables.assignment_resources.push({ school_id: 'school-1', assignment_id: 'hw-all', note_id: N(2) })
      expect((await resourcesRouter.request(`/files/${N(2)}/download`)).status).toBe(200)
      state.user = { id: 'student-2', school_id: 'school-1' }
      state.tables.assignment_resources = [{ school_id: 'school-1', assignment_id: 'hw-other', note_id: N(2) }]
      expect((await resourcesRouter.request(`/files/${N(2)}/download`)).status).toBe(200)
    })

    it('cannot list the library, upload, attach or delete', async () => {
      expect((await resourcesRouter.request('/library')).status).toBe(403)
      expect((await resourcesRouter.request('/uploads/presign', json({ file_name: 'a.pdf', content_type: 'application/pdf', file_size_bytes: 1 }))).status).toBe(403)
      expect((await resourcesRouter.request(`/courses/${CA}/attachments`, json({ note_ids: [N(1)] }))).status).toBe(403)
      expect((await resourcesRouter.request(`/files/${N(1)}?confirm=1`, send('DELETE'))).status).toBe(403)
    })
  })

  describe('staff opening files', () => {
    it('opens a tutor\'s own file and a team file, and a file attached to a course they teach, not a private one', async () => {
      expect((await resourcesRouter.request(`/files/${N(1)}/download`)).status).toBe(200)
      expect((await resourcesRouter.request(`/files/${N(3)}/download`)).status).toBe(200)
      expect((await resourcesRouter.request(`/files/${N(2)}/download`)).status).toBe(404)
      state.tables.course_resources.push({ id: 'cr-1', school_id: 'school-1', course_id: CA, note_id: N(2), folder_id: null })
      expect((await resourcesRouter.request(`/files/${N(2)}/download`)).status).toBe(200)
    })

    it('asks for an attachment when downloading, with a safe file name', async () => {
      state.tables.notes[0].file_name = 'Past "paper"; 1.pdf'
      expect((await resourcesRouter.request(`/files/${N(1)}/download?download=1`)).status).toBe(200)
      expect(r2.download).toHaveBeenCalledWith(expect.any(String), 'school-1', 900, { responseContentDisposition: 'attachment; filename="Past _paper__ 1.pdf"' })
    })

    it('does not let a tutor open a deleted file of someone else', async () => {
      state.tables.notes[2].deleted_at = '2026-12-05T00:00:00Z'
      expect((await resourcesRouter.request(`/files/${N(3)}/download`)).status).toBe(404)
    })
  })
})
