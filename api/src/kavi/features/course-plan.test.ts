import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mapApiError, requestIdMiddleware } from '../../lib/api-contract'
import { loadKaviConfig } from '../config'
import type { RegenerateUntouchedModulesDraft } from '../contracts'
import { notifyKaviDraftReady } from '../notifier'
import { FakeWritingProvider } from '../providers/fake'
import { KaviConflictError, KaviService } from '../service'
import { InMemoryKaviStore } from '../store'
import {
  InMemoryCoursePlanDataSource,
  type StoredPlanModule,
  applyConfirmedModuleReplacements,
  createCoursePlanContextBuilder,
  createRegenerateUntouchedModulesContextBuilder,
  partitionPlanModulesForRegeneration,
} from './course-plan'

const authState = vi.hoisted(() => ({
  user: { id: '11111111-1111-4111-8111-111111111111', role: 'admin' } as any,
  account: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    membershipId: 'm-1',
    role: 'admin',
  } as any,
}))

vi.mock('../../lib/supabase', () => ({
  supabase: {},
}))

vi.mock('../../middleware/auth', async () => {
  const actual = await vi.importActual<typeof import('../../middleware/auth')>(
    '../../middleware/auth',
  )
  return {
    ...actual,
    jwtVerificationMiddleware: async (_c: any, next: () => Promise<void>) => next(),
    profileResolutionMiddleware: async (c: any, next: () => Promise<void>) => {
      c.set('user', authState.user)
      await next()
    },
    accountContextMiddleware: async (c: any, next: () => Promise<void>) => {
      c.set('account', authState.account)
      await next()
    },
  }
})

import { createKaviRouter } from '../../routes/kavi'

const SCHOOL_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const SCHOOL_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const ADMIN_A = '11111111-1111-4111-8111-111111111111'
const TUTOR_ASSIGNED = '22222222-2222-4222-8222-222222222222'
const TUTOR_UNASSIGNED = '33333333-3333-4333-8333-333333333333'

const COURSE_ACTIVE = '44444444-4444-4444-8444-444444444444'
const COURSE_ARCHIVED = '55555555-5555-4555-8555-555555555555'
const COURSE_OTHER_SCHOOL = '66666666-6666-4666-8666-666666666666'

const MOD_STATUS_USED = '70000000-0000-4000-8000-000000000001'
const MOD_LESSON_LINKED = '70000000-0000-4000-8000-000000000002'
const MOD_EDITED = '70000000-0000-4000-8000-000000000003'
const MOD_UNTOUCHED_1 = '70000000-0000-4000-8000-000000000004'
const MOD_UNTOUCHED_2 = '70000000-0000-4000-8000-000000000005'

function parseSseFrames(rawSse: string): Array<{ event: string; data: any }> {
  return rawSse
    .split(/\r?\n\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      let event = 'message'
      const dataLines: string[] = []
      for (const line of block.split(/\r?\n/)) {
        if (line.startsWith('event:')) event = line.slice(6).trim()
        if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
      }
      return {
        event,
        data: dataLines.length > 0 ? JSON.parse(dataLines.join('\n')) : null,
      }
    })
}

const SAMPLE_PLAN_MODULES: readonly StoredPlanModule[] = [
  {
    id: MOD_STATUS_USED,
    title: 'Module 1: Linear Equations',
    description: 'Linear solving.',
    whyThisOrder: 'Foundation.',
    position: 0,
    isEdited: false,
    topics: [
      {
        id: '80000000-0000-4000-8000-000000000001',
        title: 'One-variable equations',
        objectives: ['Solve ax + b = c'],
        hasAnyStudentStatus: true,
        hasLinkedLesson: false,
      },
    ],
  },
  {
    id: MOD_LESSON_LINKED,
    title: 'Module 2: Simultaneous Equations',
    description: 'Two unknowns.',
    whyThisOrder: 'Builds on Module 1.',
    position: 1,
    isEdited: false,
    topics: [
      {
        id: '80000000-0000-4000-8000-000000000002',
        title: 'Elimination',
        objectives: ['Eliminate y cleanly'],
        hasAnyStudentStatus: false,
        hasLinkedLesson: true,
      },
    ],
  },
  {
    id: MOD_EDITED,
    title: 'Module 3: Inequalities (Hand-edited)',
    description: 'Tutor custom module.',
    whyThisOrder: 'Tutor sequence.',
    position: 2,
    isEdited: true,
    topics: [
      {
        id: '80000000-0000-4000-8000-000000000003',
        title: 'Linear inequalities',
        objectives: ['Solve and graph on a number line'],
        hasAnyStudentStatus: false,
        hasLinkedLesson: false,
      },
    ],
  },
  {
    id: MOD_UNTOUCHED_1,
    title: 'Module 4: Quadratics',
    description: 'Rough placeholder.',
    whyThisOrder: null,
    position: 3,
    isEdited: false,
    topics: [
      {
        id: '80000000-0000-4000-8000-000000000004',
        title: 'Factorising',
        objectives: ['Factorise monic quadratics'],
        hasAnyStudentStatus: false,
        hasLinkedLesson: false,
      },
    ],
  },
  {
    id: MOD_UNTOUCHED_2,
    title: 'Module 5: Quadratic Graphs',
    description: 'Rough placeholder.',
    whyThisOrder: null,
    position: 4,
    isEdited: false,
    topics: [
      {
        id: '80000000-0000-4000-8000-000000000005',
        title: 'Turning points',
        objectives: ['Plot intercepts'],
        hasAnyStudentStatus: false,
        hasLinkedLesson: false,
      },
    ],
  },
]

describe('Phase 4: Course plan drafts & untouched-module regeneration (CRS-06, CRS-04, NTF-305)', () => {
  let store: InMemoryKaviStore
  let dataSource: InMemoryCoursePlanDataSource
  let fakeWriter: FakeWritingProvider
  let backgroundNotifications: Array<{
    schoolId: string
    recipientPersonId: string
    feature: string
    draftId: string
    relatedId: string
    targetLabel: string
  }>
  let service: KaviService
  let app: Hono

  beforeEach(() => {
    authState.user = { id: ADMIN_A, role: 'admin' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-admin', role: 'admin' }

    store = new InMemoryKaviStore()
    dataSource = new InMemoryCoursePlanDataSource()
    fakeWriter = new FakeWritingProvider({ tickMs: 2 })
    backgroundNotifications = []

    dataSource.seedTeachingContext(SCHOOL_A, {
      teachingMode: 'team',
      audience: 'children_teens',
      classFormat: 'small_groups',
      subjects: ['Mathematics', 'Physics'],
    })

    dataSource.seedCourse({
      id: COURSE_ACTIVE,
      schoolId: SCHOOL_A,
      name: 'SS2 Further Mathematics',
      subject: 'Mathematics',
      description: 'Algebra, quadratics, and coordinate geometry for three SS2 students.',
      level: 'SS2',
      status: 'active',
    })
    dataSource.assignTutor(SCHOOL_A, COURSE_ACTIVE, TUTOR_ASSIGNED)
    dataSource.seedPlanModules(SCHOOL_A, COURSE_ACTIVE, SAMPLE_PLAN_MODULES)

    dataSource.seedCourse({
      id: COURSE_ARCHIVED,
      schoolId: SCHOOL_A,
      name: 'Archived 2025 Algebra',
      subject: 'Mathematics',
      description: null,
      level: 'SS1',
      status: 'archived',
    })

    dataSource.seedCourse({
      id: COURSE_OTHER_SCHOOL,
      schoolId: SCHOOL_B,
      name: 'Other Agency Secret Course',
      subject: 'Chemistry',
      description: null,
      level: 'Year 11',
      status: 'active',
    })

    service = new KaviService({
      config: loadKaviConfig({ NODE_ENV: 'test', KAVI_FAKE_TICK_MS: '2' }),
      store,
      writingProvider: fakeWriter,
      contextBuilders: {
        course_plan: createCoursePlanContextBuilder(dataSource),
        regenerate_untouched_modules: createRegenerateUntouchedModulesContextBuilder(dataSource),
      },
      onBackgroundDraftReady: async (payload) => {
        backgroundNotifications.push(payload)
      },
    })

    app = new Hono()
    app.use('/*', requestIdMiddleware)
    app.onError(mapApiError)
    app.route('/kavi', createKaviRouter(service))
  })

  it('enforces pre-stream HTTP 404 on cross-account courses, 403 on unassigned tutors, and 409 on archived courses', async () => {
    // 1. Cross-account course -> 404 NOT_FOUND (never discloses existence)
    const crossTenantRes = await app.request('/kavi/course_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_OTHER_SCHOOL,
        prompt: 'Ten-week chemistry course covering bonding and stoichiometry.',
      }),
    })
    expect(crossTenantRes.status).toBe(404)
    expect(await crossTenantRes.json()).toMatchObject({ code: 'NOT_FOUND' })
    expect(fakeWriter.recordedCalls).toHaveLength(0)

    // 2. Unassigned agency tutor -> 403 FORBIDDEN
    authState.user = { id: TUTOR_UNASSIGNED, role: 'tutor' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-tutor-unassigned', role: 'tutor' }
    const unassignedRes = await app.request('/kavi/course_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_ACTIVE,
        prompt: 'Ten-week algebra course covering simultaneous equations and quadratics.',
      }),
    })
    expect(unassignedRes.status).toBe(403)
    expect(await unassignedRes.json()).toMatchObject({ code: 'FORBIDDEN' })
    expect(fakeWriter.recordedCalls).toHaveLength(0)

    // 3. Archived course -> 409 COURSE_ARCHIVED
    authState.user = { id: ADMIN_A, role: 'admin' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-admin', role: 'admin' }
    const archivedRes = await app.request('/kavi/course_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_ARCHIVED,
        prompt: 'Ten-week algebra course covering simultaneous equations and quadratics.',
      }),
    })
    expect(archivedRes.status).toBe(409)
    expect(await archivedRes.json()).toMatchObject({ code: 'COURSE_ARCHIVED' })
  })

  it('allows an assigned tutor to stream course_plan enriched with course & onboarding context', async () => {
    authState.user = { id: TUTOR_ASSIGNED, role: 'tutor' }
    authState.account = { id: SCHOOL_A, membershipId: 'm-tutor-assigned', role: 'tutor' }

    const res = await app.request('/kavi/course_plan/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_ACTIVE,
        prompt: 'Ten-week SS2 algebra course moving from simultaneous equations to quadratic graphs.',
      }),
    })
    expect(res.status).toBe(200)
    const frames = parseSseFrames(await res.text())
    const done = frames.find((f) => f.event === 'done')
    expect(done).toBeDefined()
    expect(done!.data.draft.modules.length).toBeGreaterThanOrEqual(2)

    // Verify prompt assembled real course subject, description, level, and onboarding context
    expect(fakeWriter.recordedCalls).toHaveLength(1)
    const sentPrompt = fakeWriter.recordedCalls[0].userPrompt
    expect(sentPrompt).toContain('SS2 Further Mathematics')
    expect(sentPrompt).toContain('children_teens')
    expect(sentPrompt).toContain('small_groups')

    // Tutor stayed connected through done -> no background notification sent (18 NTF-305)
    expect(backgroundNotifications).toHaveLength(0)
  })

  it('completes course_plan in the background when the tutor leaves the dialog and triggers NTF-305', async () => {
    await service.runFeatureStream({
      actor: { personId: ADMIN_A, schoolId: SCHOOL_A, role: 'admin' },
      feature: 'course_plan',
      input: {
        course_id: COURSE_ACTIVE,
        prompt: 'Ten-week SS2 algebra course moving from simultaneous equations to quadratic graphs.',
        continue_in_background: true,
      },
      callbacks: {
        onStatus: () => {
          // Simulate tutor closing the dialog immediately after stream starts
          throw new Error('client_closed_dialog')
        },
        onItem: () => {},
        onDone: () => {},
        onError: () => {},
      },
    })

    // Draft was still saved and NTF-305 hook fired with the real course name!
    expect(backgroundNotifications).toHaveLength(1)
    expect(backgroundNotifications[0]).toMatchObject({
      schoolId: SCHOOL_A,
      recipientPersonId: ADMIN_A,
      feature: 'course_plan',
      relatedId: COURSE_ACTIVE,
      targetLabel: 'SS2 Further Mathematics',
    })

    const saved = await store.getLatestDraft({
      schoolId: SCHOOL_A,
      feature: 'course_plan',
      relatedType: 'course',
      relatedId: COURSE_ACTIVE,
    })
    expect(saved).not.toBeNull()
  })

  it('delivers NTF-305 ("Kavi’s plan is ready") through deliverNotification to the tutor only', async () => {
    const inAppCreated: any[] = []
    const pushDispatched: any[] = []
    const mockDeps: Parameters<typeof notifyKaviDraftReady>[1] = {
      repository: {
        resolveRecipients: async (_schoolId, selector) =>
          'recipientIds' in selector
            ? selector.recipientIds.map((id) => ({
                id,
                schoolId: SCHOOL_A,
                email: 'tutor@kanvise.test',
                firstName: 'Amaka',
              }))
            : [],
        createInApp: async (row) => {
          inAppCreated.push(row)
          return true
        },
        createDelivery: async () => {},
        getDelivery: async () => ({ status: 'pending', provider_message_id: null, attempt_count: 0 }),
        claimDelivery: async () => true,
        markDeliverySent: async () => {},
        markDeliveryFailed: async () => {},
      },
      sendEmail: vi.fn() as any,
      sendPush: vi.fn(async (payload) => {
        pushDispatched.push(payload)
        return { sent: 1, alreadySent: 0, skipped: 0, failed: 0, errors: [] }
      }) as any,
      logger: { info: vi.fn(), error: vi.fn() },
    }

    const res = await notifyKaviDraftReady(
      {
        schoolId: SCHOOL_A,
        recipientPersonId: TUTOR_ASSIGNED,
        feature: 'course_plan',
        relatedId: COURSE_ACTIVE,
        targetLabel: 'Algebra 1',
      },
      mockDeps,
    )

    expect(res.recipients).toBe(1)
    expect(res.emailsSent).toBe(0)
    expect(res.inAppCreated).toBe(1)
    expect(res.pushSent).toBe(1)
    expect(pushDispatched[0]).toMatchObject({
      event: 'kavi_draft_ready',
      userId: TUTOR_ASSIGNED,
      payload: {
        title: "Kavi's plan is ready",
        url: `/courses/${COURSE_ACTIVE}?tab=plan`,
      },
    })
    expect(inAppCreated).toHaveLength(1)
    expect(inAppCreated[0]).toMatchObject({
      recipientId: TUTOR_ASSIGNED,
      title: "Kavi's plan is ready",
      body: 'Kavi drafted a plan for Algebra 1. Review it before you use it.',
      relatedEntityType: 'course',
      relatedEntityId: COURSE_ACTIVE,
    })
  })

  it('partitions untouched vs in-use modules accurately and streams CRS-04 proposals only for untouched modules', async () => {
    const partitioned = partitionPlanModulesForRegeneration(SAMPLE_PLAN_MODULES)
    expect(partitioned.keptInUse.map((m) => m.id)).toEqual([
      MOD_STATUS_USED,
      MOD_LESSON_LINKED,
      MOD_EDITED,
    ])
    expect(partitioned.untouched.map((m) => m.id)).toEqual([
      MOD_UNTOUCHED_1,
      MOD_UNTOUCHED_2,
    ])

    const res = await app.request('/kavi/regenerate_untouched_modules/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course_id: COURSE_ACTIVE,
        guidance: 'Make quadratic objectives clearer and tie roots to graph intercepts.',
      }),
    })
    expect(res.status).toBe(200)
    const frames = parseSseFrames(await res.text())
    const done = frames.find((f) => f.event === 'done')
    expect(done).toBeDefined()

    const draft = done!.data.draft as RegenerateUntouchedModulesDraft
    expect(draft.kept_module_count).toBe(3)
    expect(draft.modules.map((m) => m.source_module_id)).toEqual([
      MOD_UNTOUCHED_1,
      MOD_UNTOUCHED_2,
    ])

    // Confirm helper: tutor replaces Module 4 and keeps Module 5 -> partly_used
    const merged = applyConfirmedModuleReplacements({
      currentModules: SAMPLE_PLAN_MODULES,
      draft,
      confirm: {
        draft_id: done!.data.draft_id,
        decisions: [
          { source_module_id: MOD_UNTOUCHED_1, decision: 'replace' },
          { source_module_id: MOD_UNTOUCHED_2, decision: 'keep' },
        ],
      },
    })
    expect(merged.replacedCount).toBe(1)
    expect(merged.keptProposalCount).toBe(1)
    expect(merged.draftStatus).toBe('partly_used')
    expect(merged.modules[3].kind).toBe('replaced_by_kavi')
    expect(merged.modules[4].kind).toBe('kept_existing')

    // Race-condition guard (F-60): if Module 4 gained a student status before confirm, reject!
    const mutatedModules = SAMPLE_PLAN_MODULES.map((m) =>
      m.id === MOD_UNTOUCHED_1
        ? {
            ...m,
            topics: m.topics.map((t) => ({ ...t, hasAnyStudentStatus: true })),
          }
        : m,
    )
    expect(() =>
      applyConfirmedModuleReplacements({
        currentModules: mutatedModules,
        draft,
        confirm: {
          draft_id: done!.data.draft_id,
          decisions: [
            { source_module_id: MOD_UNTOUCHED_1, decision: 'replace' },
            { source_module_id: MOD_UNTOUCHED_2, decision: 'keep' },
          ],
        },
      }),
    ).toThrow(KaviConflictError)
  })

  it('returns not_enough (no_untouched_modules) at $0 cost when every module is already in use or edited', async () => {
    dataSource.seedPlanModules(
      SCHOOL_A,
      COURSE_ACTIVE,
      SAMPLE_PLAN_MODULES.slice(0, 3), // Only the 3 in-use / edited modules
    )

    const res = await app.request('/kavi/regenerate_untouched_modules/stream', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ course_id: COURSE_ACTIVE }),
    })
    expect(res.status).toBe(200)
    const frames = parseSseFrames(await res.text())
    const errFrame = frames.find((f) => f.event === 'error')
    expect(errFrame?.data).toMatchObject({
      code: 'KAVI_NOT_ENOUGH',
      kind: 'not_enough',
      reason_code: 'no_untouched_modules',
    })
    expect(fakeWriter.recordedCalls).toHaveLength(0)
  })
})
