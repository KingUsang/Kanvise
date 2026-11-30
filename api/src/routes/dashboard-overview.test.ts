import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tables: {} as Record<string, any>,
  filters: [] as Array<{ table: string; op: string; args: any[] }>,
  user: { id: 'tutor-1', school_id: 'legacy', role: 'tutor' } as any,
  account: { id: 'account-1', membershipId: 'm-1', role: 'tutor' } as any,
  learners: vi.fn(),
  attention: null as null | (() => Promise<any>),
  suggestions: null as null | (() => Promise<any>),
  links: null as null | (() => Promise<any>),
  live: null as null | (() => Promise<any>),
  toWrite: null as null | (() => Promise<any>),
  overdue: null as null | (() => Promise<any>),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const builder: any = {}
      const calls: Array<{ op: string; args: any[] }> = []
      // A table can be a function of the filters this one query applied.
      const answer = () => (typeof mocks.tables[table] === 'function' ? mocks.tables[table](calls) : mocks.tables[table])
      for (const op of ['select', 'eq', 'neq', 'gte', 'lte', 'gt', 'in', 'not', 'is', 'order', 'limit']) {
        builder[op] = vi.fn((...args: any[]) => {
          mocks.filters.push({ table, op, args })
          calls.push({ op, args })
          return builder
        })
      }
      builder.maybeSingle = async () => answer()
      builder.then = (resolve: (value: any) => void) => Promise.resolve(answer()).then(resolve)
      return builder
    },
    rpc: vi.fn(),
  },
}))
vi.mock('../middleware/auth', () => ({
  jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
  profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => {
    c.set('user', mocks.user)
    await next()
  },
  accountContextMiddleware: async (c: any, next: () => Promise<void>) => {
    c.set('account', mocks.account)
    await next()
  },
}))
vi.mock('../lib/student-course-access', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/student-course-access')>()),
  listCourseLearnerIds: mocks.learners,
}))

vi.mock('../lib/dashboard-lessons', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/dashboard-lessons')>()
  return {
    ...actual,
    loadLessonAttention: (...args: Parameters<typeof actual.loadLessonAttention>) => (mocks.attention ? mocks.attention() : actual.loadLessonAttention(...args)),
    loadLinksToSend: (...args: Parameters<typeof actual.loadLinksToSend>) => (mocks.links ? mocks.links() : actual.loadLinksToSend(...args)),
    loadSummariesToWrite: (...args: Parameters<typeof actual.loadSummariesToWrite>) => (mocks.toWrite ? mocks.toWrite() : actual.loadSummariesToWrite(...args)),
    loadSummariesOverdue: (...args: Parameters<typeof actual.loadSummariesOverdue>) => (mocks.overdue ? mocks.overdue() : actual.loadSummariesOverdue(...args)),
    countLiveLessons: (...args: Parameters<typeof actual.countLiveLessons>) => (mocks.live ? mocks.live() : actual.countLiveLessons(...args)),
    loadLessonSuggestions: (...args: Parameters<typeof actual.loadLessonSuggestions>) => (mocks.suggestions ? mocks.suggestions() : actual.loadLessonSuggestions(...args)),
  }
})

import { dashboardRouter } from './dashboard'

const soon = new Date(Date.now() + 10 * 60_000).toISOString()
const lesson = (overrides: Record<string, unknown> = {}) => ({
  id: 'l-1',
  title: 'Quadratics',
  scheduled_at: soon,
  duration_minutes: 60,
  status: 'scheduled',
  course_id: 'c-1',
  tutor_id: 'tutor-1',
  courses: { name: 'Algebra 1 Small Group' },
  ...overrides,
})

function setup(opts: {
  role?: 'admin' | 'tutor'
  accountType?: 'independent' | 'centre'
  teaches?: boolean
  lessons?: any[]
  owner?: boolean
} = {}) {
  mocks.user = { id: 'tutor-1', school_id: 'legacy', role: opts.role ?? 'tutor' }
  mocks.account = { id: 'account-1', membershipId: 'm-1', role: opts.role ?? 'tutor' }
  mocks.tables = {
    schools: { data: { account_type: opts.accountType ?? 'centre' }, error: null },
    tutor_course_assignments: { data: opts.teaches ? { id: 'a-1' } : null, error: null },
    live_classes: { data: opts.lessons ?? [], error: null },
    user_profiles: { data: [{ id: 'tutor-1', first_name: 'Michael', last_name: 'Chen' }], error: null },
    account_invitations: { data: [], error: null },
    // The earliest active admin owns the account (the Welcome banner is for everyone else).
    account_memberships: { data: { person_id: opts.owner === false ? 'owner-1' : 'tutor-1' }, error: null },
  }
}

const get = (query = '') => dashboardRouter.request(`/overview${query}`)

describe('GET /dashboard/overview', () => {
  beforeEach(() => {
    mocks.filters.length = 0
    mocks.learners.mockReset().mockResolvedValue(['s-1'])
    mocks.attention = null
    mocks.suggestions = null
    mocks.links = null
    mocks.live = null
  })

  it('returns an agency tutor only their own lessons, without tutor names', async () => {
    setup({ role: 'tutor', lessons: [lesson()] })
    const body = (await (await get()).json()).data
    expect(body.view).toBe('agency_tutor')
    expect(body.scope).toBe('own')
    expect(body.today[0]).toMatchObject({
      title: 'Quadratics',
      course_name: 'Algebra 1 Small Group',
      student_count: 1,
      tutor_name: null,
      status: 'starting-soon',
    })
    expect(mocks.filters.some((f) => f.table === 'live_classes' && f.op === 'eq' && f.args[0] === 'tutor_id' && f.args[1] === 'tutor-1')).toBe(true)
    expect(mocks.filters.some((f) => f.table === 'user_profiles')).toBe(false)
  })

  it('shows an agency admin every tutor with names, and narrows with mine=1', async () => {
    setup({ role: 'admin', lessons: [lesson({ tutor_id: 'tutor-2' })] })
    mocks.tables.user_profiles = { data: [{ id: 'tutor-2', first_name: 'Priya', last_name: 'Shah' }], error: null }
    const body = (await (await get()).json()).data
    expect(body.view).toBe('agency_admin')
    expect(body.scope).toBe('all')
    expect(body.today[0].tutor_name).toBe('Priya Shah')
    expect(mocks.filters.some((f) => f.table === 'live_classes' && f.args[0] === 'tutor_id' && f.op === 'eq')).toBe(false)

    mocks.filters.length = 0
    const mine = (await (await get('?mine=1')).json()).data
    expect(mine.scope).toBe('own')
    expect(mocks.filters.some((f) => f.table === 'live_classes' && f.op === 'eq' && f.args[0] === 'tutor_id')).toBe(true)
  })

  it('treats an independent account as its own tutor view', async () => {
    setup({ role: 'admin', accountType: 'independent', teaches: true, lessons: [lesson()] })
    const body = (await (await get('?mine=1')).json()).data
    expect(body.view).toBe('independent')
    expect(body.scope).toBe('own')
    expect(body.teaches).toBe(true)
  })

  it('groups the week by day and reports the empty states', async () => {
    setup({ role: 'tutor', lessons: [] })
    const body = (await (await get('?tz=Africa/Lagos')).json()).data
    expect(body.today).toEqual([])
    expect(body.next_lesson).toBeNull()
    expect(body.has_any_lesson).toBe(false)
    expect(body.week.days).toHaveLength(7)
    expect(body.week.days.every((day: any) => day.lesson_count === 0)).toBe(true)
    expect(body.classroom_opens_minutes).toBe(15)
  })

  it('counts lessons per day and keeps a null student count when the lookup fails', async () => {
    setup({ role: 'tutor', lessons: [lesson()] })
    mocks.learners.mockRejectedValue(new Error('boom'))
    const body = (await (await get('?tz=UTC')).json()).data
    expect(body.today[0].student_count).toBeNull()
    expect(body.week.lessons[0].day_index).toBeGreaterThanOrEqual(0)
    expect(body.week.days.reduce((sum: number, day: any) => sum + day.lesson_count, 0)).toBe(body.week.lessons.length)
  })

  it('clamps the week offset and rejects non-staff roles', async () => {
    setup({ role: 'tutor' })
    expect((await (await get('?week=999')).json()).data.week.offset).toBe(52)
    expect((await (await get('?week=abc')).json()).data.week.offset).toBe(0)
    mocks.user = { id: 's-1', school_id: 'legacy', role: 'student' }
    mocks.account = { id: 'account-1', membershipId: 'm-2', role: 'learner' }
    expect((await get()).status).toBe(403)
  })

  describe('Needs attention: Students not joined yet (DB-05)', () => {
    const waiting = (id: string, email: string | null = `${id}@example.com`) => ({ id, email, onboarding_status: 'invited' })
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

    it('counts invited students for an independent tutor and dates the longest wait', async () => {
      setup({ role: 'admin', accountType: 'independent', teaches: true })
      mocks.tables.user_profiles = { data: [waiting('s-1'), waiting('s-2'), waiting('s-3', null)], error: null }
      mocks.tables.account_invitations = { data: [
        { student_profile_id: 's-1', created_at: daysAgo(9) }, { student_profile_id: 's-1', created_at: daysAgo(3) },
        { student_profile_id: 's-2', created_at: daysAgo(1) },
      ], error: null }
      const body = (await (await get('?mine=1')).json()).data
      expect(body.needs_attention.students_not_joined.count).toBe(2)
      expect(Date.parse(body.needs_attention.students_not_joined.oldest_invited_at)).toBeCloseTo(Date.parse(daysAgo(3)), -4)
      expect(mocks.filters.some((f) => f.table === 'user_profiles' && f.op === 'eq' && f.args[0] === 'school_id' && f.args[1] === 'account-1')).toBe(true)
    })

    describe('people who must accept an invitation from this account first', () => {
      // Sam was added here with no sign-in. Wendy and Winnie already use Kanvise elsewhere, so they are not
      // profiles of this account: only the invitation says they are waiting here.
      const NEW = 's-new'
      const WENDY = 'w-1'
      const WINNIE = 'w-2'
      const sent = (id: string, days: number, metadata: Record<string, unknown> = {}) => ({
        student_profile_id: id, email: `${id}@example.com`, status: 'pending', created_at: daysAgo(days), metadata,
      })
      const held = (id: string) => sent(id, 1, { not_sent: true })
      const profiles = (home: string[], joined: string[]) => (calls: Array<{ op: string; args: any[] }>) => {
        const wantsJoined = calls.some((call) => call.op === 'eq' && call.args[0] === 'onboarding_status' && call.args[1] === 'active')
        if (wantsJoined) return { data: joined.map((id) => ({ id })), error: null }
        const homeOnly = calls.some((call) => call.op === 'eq' && call.args[0] === 'school_id')
        return { data: homeOnly ? home.map((id) => waiting(id)) : [], error: null }
      }
      const members = (ids: string[], owner = 'tutor-1') => (calls: Array<{ op: string; args: any[] }>) =>
        calls.some((call) => call.op === 'in') ? { data: ids.map((person_id) => ({ person_id })), error: null } : { data: { person_id: owner }, error: null }
      const students = async () => (await (await get('?mine=1')).json()).data.needs_attention.students_not_joined

      beforeEach(() => setup({ role: 'admin', accountType: 'independent', teaches: true }))

      it('counts them with the students added here and dates the oldest invitation that was sent', async () => {
        mocks.tables.user_profiles = profiles([NEW], [WENDY, WINNIE])
        mocks.tables.account_memberships = members([])
        mocks.tables.account_invitations = { data: [sent(NEW, 2), sent(WENDY, 6), held(WINNIE)], error: null }
        const result = await students()
        expect(result.count).toBe(3)
        expect(Date.parse(result.oldest_invited_at)).toBeCloseTo(Date.parse(daysAgo(6)), -4)
      })

      it('answers the same for a person who must accept as for a student added here, with and without a sent invitation', async () => {
        // Sent: one new person, or one person who must accept (the same moment for both).
        const when = daysAgo(4)
        mocks.tables.user_profiles = profiles([NEW], [])
        mocks.tables.account_memberships = members([])
        mocks.tables.account_invitations = { data: [{ ...sent(NEW, 4), created_at: when }], error: null }
        const newSent = await students()
        mocks.tables.user_profiles = profiles([], [WENDY])
        mocks.tables.account_invitations = { data: [{ ...sent(WENDY, 4), created_at: when }], error: null }
        const mustAcceptSent = await students()
        expect(newSent.count).toBe(1)
        expect(mustAcceptSent).toEqual({ count: newSent.count, oldest_invited_at: newSent.oldest_invited_at })
        // Never sent (invitations off): a new person has no record, a person who must accept has a held one.
        mocks.tables.user_profiles = profiles([NEW], [])
        mocks.tables.account_invitations = { data: [], error: null }
        const newHeld = await students()
        mocks.tables.user_profiles = profiles([], [WENDY])
        mocks.tables.account_invitations = { data: [held(WENDY)], error: null }
        const mustAcceptHeld = await students()
        expect(newHeld).toEqual({ count: 1, oldest_invited_at: null })
        expect(mustAcceptHeld).toEqual(newHeld)
      })

      it('does not count a person twice, or someone who is already a student here', async () => {
        // Wendy has a record and is also a profile of this account that has not joined: one person.
        mocks.tables.user_profiles = profiles([WENDY], [WENDY, WINNIE])
        mocks.tables.account_memberships = members([WINNIE])
        mocks.tables.account_invitations = { data: [sent(WENDY, 3), sent(WINNIE, 5)], error: null }
        const result = await students()
        expect(result.count).toBe(1)
        expect(Date.parse(result.oldest_invited_at)).toBeCloseTo(Date.parse(daysAgo(3)), -4)
      })

      it('leaves out a person whose invitation was withdrawn or who has not joined Kanvise', async () => {
        mocks.tables.user_profiles = profiles([], [])
        mocks.tables.account_memberships = members([])
        mocks.tables.account_invitations = { data: [sent(WENDY, 3)], error: null }
        expect(await students()).toEqual({ count: 0, oldest_invited_at: null })
        // Only pending and expired invitations of this account are read.
        expect(mocks.filters.some((f) => f.table === 'account_invitations' && f.op === 'in' && f.args[0] === 'status' && f.args[1].join() === 'pending,expired')).toBe(true)
        expect(mocks.filters.some((f) => f.table === 'account_invitations' && f.op === 'eq' && f.args[0] === 'school_id' && f.args[1] === 'account-1')).toBe(true)
      })

      it('fails the dashboard load when the waiting people cannot be read', async () => {
        mocks.tables.user_profiles = profiles([], [WENDY])
        mocks.tables.account_memberships = () => { throw new Error('database down') }
        mocks.tables.account_invitations = { data: [sent(WENDY, 3)], error: null }
        const response = await get('?mine=1')
        expect(response.status).toBe(500)
      })
    })

    it('shows an agency admin the row at zero, quietly', async () => {
      setup({ role: 'admin' })
      mocks.tables.user_profiles = { data: [], error: null }
      const body = (await (await get()).json()).data
      expect(body.needs_attention.students_not_joined).toEqual({ count: 0, oldest_invited_at: null })
    })

    it('does not give an agency tutor the row or read other people', async () => {
      setup({ role: 'tutor' })
      const body = (await (await get()).json()).data
      expect(body.needs_attention).toBeNull()
      expect(mocks.filters.some((f) => f.table === 'account_invitations')).toBe(false)
    })
  })

  describe('Needs attention: Tutors not joined yet (DB-05)', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
    const open = (email: string, days: number, over: Record<string, unknown> = {}) => ({
      email, status: 'pending', expires_at: new Date(Date.now() + 86_400_000).toISOString(), created_at: daysAgo(days), ...over,
    })

    it('counts open and run-out invitations for an agency admin and dates the longest wait', async () => {
      setup({ role: 'admin' })
      mocks.tables.user_profiles = { data: [], error: null }
      mocks.tables.account_invitations = { data: [
        open('a@example.com', 6), open('a@example.com', 8, { status: 'revoked' }),
        open('b@example.com', 2), open('c@example.com', 12, { status: 'accepted' }),
        open('d@example.com', 9, { status: 'declined' }), open('e@example.com', 10, { expires_at: daysAgo(3) }),
      ], error: null }
      const body = (await (await get()).json()).data
      expect(body.needs_attention.tutors_not_joined.count).toBe(3)
      expect(Date.parse(body.needs_attention.tutors_not_joined.oldest_invited_at)).toBeCloseTo(Date.parse(daysAgo(10)), -4)
    })

    it('shows the row at zero for an agency admin, and never to an independent tutor', async () => {
      setup({ role: 'admin' })
      mocks.tables.user_profiles = { data: [], error: null }
      expect((await (await get()).json()).data.needs_attention.tutors_not_joined).toEqual({ count: 0, oldest_invited_at: null })
      setup({ role: 'admin', accountType: 'independent', teaches: true })
      mocks.tables.user_profiles = { data: [], error: null }
      expect((await (await get('?mine=1')).json()).data.needs_attention.tutors_not_joined).toBeUndefined()
    })
  })

  describe('Welcome banner (DB-02, D-03)', () => {
    it('is for an agency tutor (an invited tutor, or an admin in the Tutor view)', async () => {
      setup({ role: 'tutor' })
      expect((await (await get()).json()).data.welcome).toBe('tutor')
    })

    it('is for an invited admin but not the admin who created the account', async () => {
      setup({ role: 'admin', owner: false })
      mocks.tables.user_profiles = { data: [], error: null }
      expect((await (await get()).json()).data.welcome).toBe('admin')
      setup({ role: 'admin', owner: true })
      mocks.tables.user_profiles = { data: [], error: null }
      expect((await (await get()).json()).data.welcome).toBeNull()
    })

    it('is not shown to an independent tutor', async () => {
      setup({ role: 'admin', accountType: 'independent', teaches: true })
      mocks.tables.user_profiles = { data: [], error: null }
      expect((await (await get('?mine=1')).json()).data.welcome).toBeNull()
    })
  })

  it('returns a generic error when a source fails', async () => {
    setup({ role: 'tutor' })
    mocks.tables.live_classes = { data: null, error: { code: 'XX', message: 'secret detail' } }
    const response = await get()
    expect(response.status).toBe(500)
    expect(JSON.stringify(await response.json())).not.toContain('secret detail')
  })

  describe('lesson rows (DB-05, DB-06)', () => {
    const attention = {
      lessons_not_started: { count: 2, latest: { id: 'l-9', title: 'Quadratics', course_name: 'Algebra', scheduled_at: '2026-12-01T10:00:00Z' } },
      lessons_without_tutor: { count: 1, courses: [{ id: 'c-1', name: 'Algebra', lessons: 1 }] },
    }
    const suggestion = { kind: 'nothing_booked_next_week', course_id: 'c-1', course_name: 'Algebra' }

    it('gives an agency admin Lessons that didn\'t start and Lessons without a tutor', async () => {
      setup({ role: 'admin' })
      mocks.tables.user_profiles = { data: [], error: null }
      mocks.attention = async () => attention
      const body = (await (await get()).json()).data
      expect(body.needs_attention.lessons_not_started).toEqual(attention.lessons_not_started)
      expect(body.needs_attention.lessons_without_tutor).toEqual(attention.lessons_without_tutor)
    })

    it('leaves Lessons without a tutor out when there is nothing', async () => {
      setup({ role: 'admin' })
      mocks.tables.user_profiles = { data: [], error: null }
      mocks.attention = async () => ({ ...attention, lessons_without_tutor: { count: 0, courses: [] } })
      const body = (await (await get()).json()).data
      expect(body.needs_attention.lessons_not_started.count).toBe(2)
      expect(body.needs_attention).not.toHaveProperty('lessons_without_tutor')
    })

    it('never gives these rows to a tutor or an independent tutor', async () => {
      mocks.attention = async () => attention
      setup({ role: 'tutor' })
      expect((await (await get()).json()).data.needs_attention).toBeNull()
      setup({ role: 'admin', accountType: 'independent', teaches: true })
      mocks.tables.user_profiles = { data: [], error: null }
      const independent = (await (await get()).json()).data.needs_attention
      expect(independent).not.toHaveProperty('lessons_not_started')
    })

    it('gives suggestions to someone who teaches, and none to an admin who does not', async () => {
      mocks.suggestions = async () => [suggestion]
      setup({ role: 'tutor' })
      expect((await (await get()).json()).data.suggestions).toEqual([suggestion])
      setup({ role: 'admin' })
      mocks.tables.user_profiles = { data: [], error: null }
      expect((await (await get()).json()).data.suggestions).toEqual([])
    })

    it('still loads the dashboard when the lesson rows or suggestions fail', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      mocks.attention = async () => { throw new Error('boom') }
      mocks.suggestions = async () => { throw new Error('boom') }
      setup({ role: 'admin', teaches: true })
      mocks.tables.user_profiles = { data: [], error: null }
      const response = await get()
      expect(response.status).toBe(200)
      const body = (await response.json()).data
      expect(body.suggestions).toEqual([])
      expect(body.needs_attention).not.toHaveProperty('lessons_not_started')
    })
  })
})

describe('GET /dashboard/overview: Links to send and Live now', () => {
  beforeEach(() => { mocks.links = null; mocks.live = null; mocks.toWrite = null; mocks.overdue = null; mocks.attention = null; mocks.suggestions = null; mocks.learners.mockReset().mockResolvedValue(['s-1']) })

  it('returns Links to send for someone who teaches, and null when nothing is waiting', async () => {
    setup({ role: 'tutor', lessons: [lesson()] })
    mocks.links = async () => ({ count: 2, lesson_id: 'l-1', students: [{ first_name: 'Alex', lessons: 2 }] })
    expect((await (await get()).json()).data.links_to_send).toEqual({ count: 2, lesson_id: 'l-1', students: [{ first_name: 'Alex', lessons: 2 }] })
    mocks.links = async () => null
    expect((await (await get()).json()).data.links_to_send).toBeNull()
  })
  it('returns the Live now count to agency admins only', async () => {
    mocks.live = async () => 2
    setup({ role: 'admin' })
    expect((await (await get()).json()).data.live_count).toBe(2)
    setup({ role: 'tutor' })
    expect((await (await get()).json()).data.live_count).toBeNull()
  })
  it('leaves the extras out when they fail and still loads the page', async () => {
    setup({ role: 'admin', teaches: true })
    mocks.links = async () => { throw new Error('boom') }
    mocks.live = async () => { throw new Error('boom') }
    const response = await get()
    expect(response.status).toBe(200)
    const data = (await response.json()).data
    expect(data.links_to_send).toBeNull()
    expect(data.live_count).toBeNull()
  })
})

describe('GET /dashboard/overview: lesson summary rows (DB-05)', () => {
  beforeEach(() => { mocks.links = null; mocks.live = null; mocks.toWrite = null; mocks.overdue = null; mocks.attention = null; mocks.suggestions = null; mocks.learners.mockReset().mockResolvedValue(['s-1']) })

  it('gives every tutor Lesson summaries to write, and only agency admins Summaries overdue', async () => {
    mocks.toWrite = async () => ({ count: 2, lesson_id: 'l-1' })
    mocks.overdue = async () => ({ count: 3, tutors: [{ id: 't-1', name: 'Michael Chen', count: 2 }, { id: 't-2', name: 'Priya Shah', count: 1 }] })
    setup({ role: 'tutor', lessons: [lesson()] })
    let data = (await (await get()).json()).data
    expect(data.summaries_to_write).toEqual({ count: 2, lesson_id: 'l-1' })
    expect(data.summaries_overdue).toBeNull()
    setup({ role: 'admin', teaches: true })
    data = (await (await get()).json()).data
    expect(data.summaries_overdue).toEqual({ count: 3, tutors: [{ id: 't-1', name: 'Michael Chen', count: 2 }, { id: 't-2', name: 'Priya Shah', count: 1 }] })
  })
  it('leaves the rows out when they fail', async () => {
    mocks.toWrite = async () => { throw new Error('boom') }
    mocks.overdue = async () => { throw new Error('boom') }
    setup({ role: 'admin', teaches: true })
    const response = await get()
    expect(response.status).toBe(200)
    const data = (await response.json()).data
    expect(data.summaries_to_write).toBeNull()
    expect(data.summaries_overdue).toBeNull()
  })
})
