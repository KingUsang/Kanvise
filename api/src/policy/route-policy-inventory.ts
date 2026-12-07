import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export const REQUIRED_PROTECTED_MIDDLEWARE = [
  'jwtVerificationMiddleware',
  'profileResolutionMiddleware',
  'tenantMiddleware',
] as const

export type RoutePolicy =
  | 'protected-account'
  | 'authenticated-pre-account'
  | 'public'
  | 'webhook'
  | 'internal-service'
  | 'mixed'

export type RoutePolicyFamily = {
  policy: RoutePolicy
  paths: readonly string[]
  observedMiddleware: readonly string[]
  knownGap?: string
  exception?: string
}

export type RoutePolicyEntry = {
  key: string
  kind: 'router' | 'inline'
  mount: string
  router?: string
  source: string
  policy: RoutePolicy
  observedMiddleware: readonly string[]
  knownGap?: string
  exception?: string
  families?: readonly RoutePolicyFamily[]
}

const router = (
  mount: string,
  routerName: string,
  source: string,
  policy: RoutePolicy,
  observedMiddleware: readonly string[],
  details: Pick<RoutePolicyEntry, 'knownGap' | 'exception' | 'families'> = {},
): RoutePolicyEntry => ({
  key: `router:${mount}|${routerName}`,
  kind: 'router',
  mount,
  router: routerName,
  source,
  policy,
  observedMiddleware,
  ...details,
})

const inline = (method: string, path: string, source = 'src/index.ts'): RoutePolicyEntry => ({
  key: `inline:${method} ${path}`,
  kind: 'inline',
  mount: path,
  source,
  policy: 'public',
  observedMiddleware: [],
})

const fullSequence = REQUIRED_PROTECTED_MIDDLEWARE
const jwtAndProfile = ['jwtVerificationMiddleware', 'profileResolutionMiddleware'] as const
const membershipSequence = ['jwtVerificationMiddleware', 'profileResolutionMiddleware', 'accountContextMiddleware'] as const

/**
 * Source-of-truth inventory for every API route mount in src/index.ts.
 *
 * Existing route-specific gaps are recorded instead of repaired here. The
 * conformance test makes those exceptions visible and prevents an unrecorded
 * omission from entering the assembly.
 */
export const routePolicyInventory: readonly RoutePolicyEntry[] = [
  router('/auth', 'publicRegistrationRouter', 'src/routes/public-registration.ts', 'public', []),
  router('/auth', 'authRouter', 'src/routes/auth.ts', 'mixed', fullSequence, {
    families: [
      {
        policy: 'public',
        paths: ['/invitation/preview', '/invitation/start'],
        observedMiddleware: [],
        exception: 'Durable invitation-token flows intentionally precede router authentication.',
      },
      {
        policy: 'authenticated-pre-account',
        paths: ['/profile/init'],
        observedMiddleware: fullSequence,
      },
    ],
  }),
  router('/avatars', 'avatarsRouter', 'src/routes/avatars.ts', 'protected-account', membershipSequence),
  router('/schools', 'schoolsRouter', 'src/routes/schools.ts', 'mixed', membershipSequence, {
    families: [
      {
        policy: 'authenticated-pre-account',
        paths: ['/'],
        observedMiddleware: jwtAndProfile,
        exception: 'First-account creation happens before any membership exists. It requires an Admin profile with no configured account.',
      },
      {
        policy: 'protected-account',
        paths: ['/me', '/me/*'],
        observedMiddleware: membershipSequence,
      },
    ],
  }),
  router('/live-classes', 'liveClassesRouter', 'src/routes/live-classes.ts', 'protected-account', membershipSequence),
  router('/public/live-classes', 'publicLiveClassesRouter', 'src/routes/public-live-classes.ts', 'public', []),
  router('/live-classes', 'slidesRouter', 'src/routes/slides.ts', 'protected-account', membershipSequence),
  router('/webhooks', 'webhooksRouter', 'src/routes/webhooks.ts', 'webhook', [], {
    exception: 'Provider signatures and webhook-specific verification own this boundary.',
  }),
  router('/dashboard', 'dashboardRouter', 'src/routes/dashboard.ts', 'protected-account', membershipSequence, {
    exception: 'Student home and progress use standaloneAwareAccountContext: with no header a single active membership is resolved, and only a student with no membership and no profile account continues without a tenant. Every other dashboard request uses accountContextMiddleware.',
  }),
  router('/programmes', 'programmesRouter', 'src/routes/programmes.ts', 'protected-account', membershipSequence),
  router('/classes', 'classesRouter', 'src/routes/classes.ts', 'protected-account', membershipSequence),
  router('/sub-programmes', 'subProgrammesRouter', 'src/routes/sub-programmes.ts', 'protected-account', membershipSequence),
  router('/courses', 'coursesRouter', 'src/routes/courses.ts', 'protected-account', membershipSequence),
  router('/course-hub', 'courseHubRouter', 'src/routes/course-hub.ts', 'protected-account', membershipSequence),
  router('/course-hub', 'coursePlansRouter', 'src/routes/course-plans.ts', 'protected-account', membershipSequence),
  router('/lesson-hub', 'lessonHubRouter', 'src/routes/lesson-hub.ts', 'protected-account', membershipSequence),
  router('/lesson-classroom', 'lessonClassroomRouter', 'src/routes/lesson-classroom.ts', 'protected-account', membershipSequence),
  router('/public/lesson-links', 'publicLessonLinksRouter', 'src/routes/lesson-classroom.ts', 'public', [], {
    exception: 'The personal join link in the path is the credential (hashed, replaceable, expires with the lesson). It only opens that one lesson for that one person.',
  }),
  router('/recordings', 'recordingsRouter', 'src/routes/recordings.ts', 'protected-account', membershipSequence),
  router('/resources', 'resourcesRouter', 'src/routes/resources.ts', 'protected-account', membershipSequence),
  router('/courses', 'courseAssignmentsRouter', 'src/routes/assignments.ts', 'protected-account', membershipSequence),
  router('/assignments', 'assignmentsRouter', 'src/routes/assignments.ts', 'protected-account', membershipSequence),
  router('/direct-assignments', 'directAssignmentsRouter', 'src/routes/direct-assignments.ts', 'protected-account', membershipSequence),
  router('/public/direct-assignments', 'publicDirectAssignmentsRouter', 'src/routes/direct-assignments.ts', 'public', []),
  router('/users', 'usersRouter', 'src/routes/users.ts', 'protected-account', membershipSequence),
  router('/student-roster', 'studentRosterRouter', 'src/routes/student-roster.ts', 'protected-account', membershipSequence),
  router('/team-roster', 'teamRosterRouter', 'src/routes/team-roster.ts', 'protected-account', membershipSequence),
  router('/settings', 'settingsRouter', 'src/routes/settings.ts', 'protected-account', membershipSequence),
  router('/mocks', 'mocksRouter', 'src/routes/mocks.ts', 'protected-account', membershipSequence),
  router('/question-banks', 'questionBanksRouter', 'src/routes/question-banks.ts', 'protected-account', membershipSequence),
  router('/enrolments', 'enrolmentsRouter', 'src/routes/enrolments.ts', 'protected-account', membershipSequence),
  router('/payments', 'paymentsRouter', 'src/routes/payments.ts', 'protected-account', membershipSequence),
  router('/payment-links', 'paymentLinksRouter', 'src/routes/payment-links.ts', 'protected-account', membershipSequence),
  router('/availability', 'availabilityRouter', 'src/routes/availability.ts', 'protected-account', membershipSequence),
  router('/booking-pages', 'bookingPagesRouter', 'src/routes/booking-pages.ts', 'protected-account', membershipSequence),
  router('/calendly', 'calendlyRouter', 'src/routes/calendly.ts', 'protected-account', membershipSequence),
  router('/calendly/callback', 'calendlyCallbackRouter', 'src/routes/calendly.ts', 'public', [], {
    exception: 'Calendly redirects the browser here. The signed, 15-minute state value names the tutor and account; nothing is trusted without it.',
  }),
  router('/public/pay', 'publicPaymentsRouter', 'src/routes/public-payments.ts', 'public', [], {
    exception: 'The payment link token in the path is the credential (hashed, revocable, closes with the lesson). It opens one checkout only.',
  }),
  router('/public/booking-page', 'publicBookingPagesRouter', 'src/routes/public-booking-pages.ts', 'public', [], {
    exception: 'A booking link is meant to be shared. It shows free times and takes a free booking, rate limited and capped per email.',
  }),
  router('/public/book', 'publicBookingRouter', 'src/routes/public-booking.ts', 'public', [], {
    exception: 'The booking token in the path is the credential (hashed). It can only book or change that one paid lesson.',
  }),
  router('/public/calendly', 'publicCalendlyRouter', 'src/routes/public-calendly.ts', 'public', [], {
    exception: 'Calendly webhooks are authenticated by the per-tutor signature key and a timestamp window, not by a user.',
  }),
  router('/attendance', 'attendanceRouter', 'src/routes/attendance.ts', 'protected-account', membershipSequence),
  router('/public', 'publicRouter', 'src/routes/public.ts', 'public', []),
  router('/storage', 'storageRouter', 'src/routes/storage.ts', 'protected-account', membershipSequence),
  router('/notes', 'notesRouter', 'src/routes/notes.ts', 'protected-account', membershipSequence),
  router('/internal/payments', 'internalPaymentsRouter', 'src/routes/internal-payments.ts', 'internal-service', [], {
    exception: 'Shared-secret verification owns this service-to-service boundary.',
  }),
  router('/submissions', 'submissionsRouter', 'src/routes/submissions.ts', 'protected-account', membershipSequence),
  router('/mock-answers', 'mockAnswersRouter', 'src/routes/mock-answers.ts', 'protected-account', membershipSequence),
  router('/health', 'healthRouter', 'src/routes/health.ts', 'public', []),
  router('/feedback', 'feedbackRouter', 'src/routes/feedback.ts', 'protected-account', membershipSequence),
  router('/search', 'searchRouter', 'src/routes/search.ts', 'protected-account', membershipSequence),
  router('/held-messages', 'heldMessagesRouter', 'src/routes/held-messages.ts', 'protected-account', membershipSequence),
  router('/onboarding', 'onboardingRouter', 'src/routes/onboarding.ts', 'protected-account', membershipSequence),
  router('/unsubscribe', 'unsubscribeRouter', 'src/routes/unsubscribe.ts', 'public', [], {
    exception: 'Unsubscribe links work without signing in (18 NTF-04). The hashed token from the email allows only switching that one email row off or back on.',
  }),
  router('/support/feedback', 'feedbackResolutionRouter', 'src/routes/feedback.ts', 'public', [], {
    exception: 'Signed support-token verification owns this public resolution boundary.',
  }),
  router('/support', 'supportRouter', 'src/routes/support.ts', 'authenticated-pre-account', ['jwtVerificationMiddleware'], {
    exception: 'Signs only the caller\'s own sign-in id for the PostHog Support widget. It reads no account data, so it needs no profile or account context and works during setup.',
  }),
  router('/users/me/push', 'pushRouter', 'src/routes/push.ts', 'protected-account', membershipSequence),
  router('/', 'waitlistRouter', 'src/routes/waitlist.ts', 'public', []),
  router('/', 'suggestionsRouter', 'src/routes/suggestions.ts', 'public', []),
  router('/homework', 'homeworkRouter', 'src/routes/homework.ts', 'protected-account', membershipSequence),
  router('/courses', 'courseHomeworkRouter', 'src/routes/homework.ts', 'protected-account', membershipSequence),
  router('/quizzes', 'quizzesRouter', 'src/routes/quizzes.ts', 'protected-account', membershipSequence),
  router('/courses', 'courseQuizzesRouter', 'src/routes/quizzes.ts', 'protected-account', membershipSequence),
  router('/schools/me/promos', 'promosRouter', 'src/routes/promos.ts', 'protected-account', membershipSequence),
  router('/admin/jobs', 'jobOpsRouter', 'src/routes/job-ops.ts', 'protected-account', membershipSequence),
  router('/kavi', 'kaviRouter', 'src/routes/kavi.ts', 'protected-account', membershipSequence),
  router('/starting-checks', 'startingChecksRouter', 'src/routes/starting-checks.ts', 'protected-account', membershipSequence, {
    exception: 'Student attempt routes additionally require the active Student membership and current course access; staff routes require Admin or assigned Tutor course management.',
  }),
  router('/public/starting-checks', 'publicStartingChecksRouter', 'src/routes/starting-checks.ts', 'public', [], {
    exception: 'The opaque personal token is the credential; it is hashed at rest, expires, is revocable, and is scoped to one Starting Check attempt.',
  }),
  router('/students/me/courses', 'studentCoursesRouter', 'src/routes/student-courses.ts', 'authenticated-pre-account', jwtAndProfile, {
    exception: 'Spans every tutoring account the person is an active student of, so it names no account. Each course is checked against the person\'s own enrolment and answers 404 otherwise.',
  }),
  router('/students/me/lessons', 'studentLessonsRouter', 'src/routes/student-lessons.ts', 'authenticated-pre-account', jwtAndProfile, {
    exception: 'Spans every tutoring account the person is an active student of, so it names no account. Each lesson is checked against the person\'s own lesson rows (or, for older lessons, their course enrolment) and answers 404 otherwise.',
  }),
  router('/students/me', 'studentMembershipsRouter', 'src/routes/student-memberships.ts', 'authenticated-pre-account', jwtAndProfile),
  router('/', 'retiredQuizRouter', 'src/routes/retired-quiz.ts', 'public', [], {
    exception: 'Answers 410 Gone for the retired /mock, /my-mocks, /guest and /mocks/:id/offers URLs. It reads no data.',
  }),
  router('/', 'studentMocksRouter', 'src/routes/student-mocks.ts', 'protected-account', membershipSequence, {
    exception: 'Centre mock list, preflight and attempt start resolve the selected active membership (standalone-mock students with no account bypass it, as on the dashboard). Attempt routes are owner-scoped by student_id and read the tenant from the attempt record.',
  }),
  router('/', 'studentSettingsRouter', 'src/routes/student-settings.ts', 'protected-account', membershipSequence),
  inline('POST', '/analytics/landing-events'),
  inline('GET', '/waitlist/count'),
]

export function discoverMountedRouteKeys(source: string): string[] {
  const keys: string[] = []
  const routerMountPattern = /^\s*app\.route\(\s*(['"])([^'"]+)\1\s*,\s*([A-Za-z_$][\w$]*)\s*\)/gm
  for (const match of source.matchAll(routerMountPattern)) {
    keys.push(`router:${match[2]}|${match[3]}`)
  }

  const inlineRoutePattern = /^\s*app\.(get|post|put|patch|delete)\(\s*(['"])([^'"]+)\2/gim
  for (const match of source.matchAll(inlineRoutePattern)) {
    keys.push(`inline:${match[1].toUpperCase()} ${match[3]}`)
  }
  return keys
}

function hasRequiredMiddleware(observed: readonly string[]): boolean {
  const hasJwtAndProfile = REQUIRED_PROTECTED_MIDDLEWARE.slice(0, 2).every((middleware) => observed.includes(middleware))
  return hasJwtAndProfile && (observed.includes('tenantMiddleware') || observed.includes('accountContextMiddleware'))
}

function validateProtectedEntry(entry: RoutePolicyEntry, label: string, errors: string[]): void {
  if (entry.policy === 'protected-account' && !hasRequiredMiddleware(entry.observedMiddleware) && !entry.knownGap) {
    errors.push(`${label} is protected-account but lacks the required JWT/profile plus tenant or account-context sequence or a recorded knownGap`)
  }
  for (const [index, family] of (entry.families || []).entries()) {
    if (family.policy !== 'protected-account') continue
    if (!hasRequiredMiddleware(family.observedMiddleware) && !family.knownGap) {
      errors.push(`${label} family ${index} is protected-account but lacks the required JWT/profile plus tenant or account-context sequence or a recorded knownGap`)
    }
  }
}

export function validateRoutePolicyInventory(
  discoveredKeys: readonly string[],
  inventory: readonly RoutePolicyEntry[] = routePolicyInventory,
): string[] {
  const errors: string[] = []
  const discovered = new Set<string>()
  const registered = new Map<string, RoutePolicyEntry>()

  for (const key of discoveredKeys) {
    if (discovered.has(key)) errors.push(`duplicate mounted route: ${key}`)
    discovered.add(key)
  }
  for (const entry of inventory) {
    if (registered.has(entry.key)) errors.push(`duplicate inventory entry: ${entry.key}`)
    registered.set(entry.key, entry)
    if (!entry.policy) errors.push(`missing policy: ${entry.key}`)
    validateProtectedEntry(entry, entry.key, errors)
  }

  for (const key of discovered) {
    if (!registered.has(key)) errors.push(`unclassified mounted route: ${key}`)
  }
  for (const key of registered.keys()) {
    if (!discovered.has(key)) errors.push(`stale inventory entry: ${key}`)
  }
  return errors
}

export function validateCurrentRoutePolicyInventory(indexSource = readFileSync(resolve(process.cwd(), 'src/index.ts'), 'utf8')): string[] {
  return validateRoutePolicyInventory(discoverMountedRouteKeys(indexSource))
}
