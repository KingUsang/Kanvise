export type DashboardCapabilities = {
  isAdmin: boolean
  isTutor: boolean
  setupRequired?: boolean
  organisationType?: 'centre' | 'independent'
  /** The setup checklist has rows to show and is not finished (02 SET-01). */
  setupVisible?: boolean
}

export type DashboardAccess = 'all' | 'admin' | 'tutor' | 'shared'

/** Group labels from 01-app-shell SH-02 item 4. `top` is the ungrouped section. */
export type DashboardNavGroupId = 'top' | 'people' | 'work' | 'library' | 'account'

/** Icon names; the shell maps them to Lucide outline icons. */
export type DashboardNavIcon =
  | 'dashboard' | 'calendar' | 'lessons' | 'timetable' | 'courses' | 'students' | 'tutors' | 'team'
  | 'homework' | 'quizzes' | 'questionBanks' | 'recordings' | 'resources' | 'settings' | 'payments' | 'setup'

/** Phone bottom bar areas (R-02). Everything else lives behind More. */
export type BottomBarArea = 'today' | 'calendar' | 'lessons' | 'students' | 'more'

export type DashboardNavItem = {
  label: string
  href: string
  icon: DashboardNavIcon
  group: DashboardNavGroupId
  access: DashboardAccess
  /** Hidden for independent tutors (agency-only pages). */
  agencyOnly?: boolean
  keywords: string[]
  /** "Something needs you" count (SH-02). Never a total. */
  badge?: 'ungradedQuizzes' | 'toMarkHomework'
}

export type DashboardNavGroup = {
  id: DashboardNavGroupId
  /** Small-caps label; the top section has none. */
  label: string | null
  items: DashboardNavItem[]
}

export const dashboardNavGroupLabels: Record<DashboardNavGroupId, string | null> = {
  top: null,
  people: 'People',
  work: 'Work',
  library: 'Library',
  account: 'Account',
}

/*
 * Build step 1 navigation (01-app-shell SH-02 item 4). Each spec item maps to
 * the page that exists on this branch, with today's access rules. Items whose
 * screens ship in a later build step are HIDDEN, not disabled (HANDOFF.md
 * "Build order"): nothing links to them.
 *
 * | Spec item  | Step 1 target            | Shown to                                         |
 * |------------|--------------------------|--------------------------------------------------|
 * | Setup      | /dashboard/setup         | account owner, while the checklist has rows to do |
 * | Dashboard  | /dashboard               | all staff                                        |
 * | Calendar   | /dashboard/schedule      | shared (the new calendar replaces the page at this address in step 4b) |
 * | Lessons    | /dashboard/lessons       | shared: admins see all, agency tutors their own (05) |
 * | Courses    | /dashboard/courses       | shared: admins see all, agency tutors their own (04) |
 * | Students   | /dashboard/students      | shared: admins see all, agency tutors their own (06) |
 * | Tutors     | /dashboard/tutors        | agency admins only, as today                     |
 * | Team       | /dashboard/team          | agency admins only                               |
 * | Homework   | /homework                | shared (step 7, spec 10), badge: toMarkHomework  |
 * | Quizzes    | /quizzes                 | shared (step 7, spec 11)                         |
 * | Question banks | HIDDEN (owner, step 4b) | still reachable by URL, see retiredNavItems   |
 * | Recordings | /dashboard/recordings    | shared: admins see every lesson, agency tutors their own (17) |
 * | Resources  | /dashboard/resources     | shared: admins see every file, agency tutors their own and the team's (15) |
 * | Settings   | /dashboard/settings      | shared: admins see every section, agency tutors only PERSONAL (12) |
 * | Payments   | /dashboard/payments      | transitional, ACCOUNT, admins (payments on hold) |
 * | Timetable  | HIDDEN (owner, step 4b)  | still reachable by URL, see retiredNavItems      |
 *
 * Profile (/dashboard/profile, from the account menu) and tutoring agency
 * setup stay reachable as today through dashboardRouteRules.
 */
export const dashboardNavItems: DashboardNavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: 'dashboard', group: 'top', access: 'all', keywords: ['home', 'overview', 'today'] },
  { label: 'Calendar', href: '/dashboard/schedule', icon: 'calendar', group: 'top', access: 'shared', keywords: ['schedule', 'calendar', 'lessons'] },
  { label: 'Lessons', href: '/dashboard/lessons', icon: 'lessons', group: 'top', access: 'shared', keywords: ['lessons', 'schedule', 'upcoming', 'new lesson'] },
  { label: 'Courses', href: '/dashboard/courses', icon: 'courses', group: 'top', access: 'shared', keywords: ['courses', 'subjects'] },
  { label: 'Students', href: '/dashboard/students', icon: 'students', group: 'people', access: 'shared', keywords: ['students', 'enrolments', 'invitations'] },
  { label: 'Tutors', href: '/dashboard/tutors', icon: 'tutors', group: 'people', access: 'admin', agencyOnly: true, keywords: ['tutors', 'invites'] },
  { label: 'Team', href: '/dashboard/team', icon: 'team', group: 'people', access: 'admin', agencyOnly: true, keywords: ['team', 'admins'] },
  { label: 'Homework', href: '/dashboard/homework', icon: 'homework', group: 'work', access: 'shared', keywords: ['homework', 'submissions', 'marking', 'hand in'], badge: 'toMarkHomework' },
  { label: 'Quizzes', href: '/dashboard/quizzes', icon: 'quizzes', group: 'work', access: 'shared', keywords: ['quizzes', 'tests', 'multiple choice'] },
  { label: 'Recordings', href: '/dashboard/recordings', icon: 'recordings', group: 'library', access: 'shared', keywords: ['recordings', 'attendance', 'who came', 'watch'] },
  { label: 'Resources', href: '/dashboard/resources', icon: 'resources', group: 'library', access: 'shared', keywords: ['resources', 'notes', 'materials'] },
  { label: 'Settings', href: '/dashboard/settings', icon: 'settings', group: 'account', access: 'shared', keywords: ['settings', 'profile', 'password', 'timezone'] },
  { label: 'Payments', href: '/dashboard/payments', icon: 'payments', group: 'account', access: 'admin', keywords: ['payments', 'payouts'] },
]

/**
 * Old pages the owner took out of the sidebar in step 4b (04a open items):
 * nothing links to them, but the URLs still open with today's access rules
 * and phone titles. Question banks keeps its old URL.
 */
export const retiredNavItems: DashboardNavItem[] = [
  { label: 'Timetable', href: '/dashboard/timetable', icon: 'timetable', group: 'top', access: 'admin', agencyOnly: true, keywords: ['timetable', 'recurring', 'weekly'] },
  { label: 'Question banks', href: '/dashboard/question-banks', icon: 'questionBanks', group: 'work', access: 'shared', keywords: ['question banks', 'questions'] },
]

/** The only item a new agency admin sees until the agency exists. */
export const setupNavItem: DashboardNavItem = {
  label: 'Set up tutoring agency',
  href: '/dashboard/school-setup',
  icon: 'setup',
  group: 'top',
  access: 'admin',
  keywords: ['setup', 'agency'],
}

/** Setup sits above Dashboard while the checklist is unfinished (01 SH-02). */
export const setupChecklistNavItem: DashboardNavItem = {
  label: 'Setup',
  href: '/dashboard/setup',
  icon: 'setup',
  group: 'top',
  access: 'admin',
  keywords: ['setup', 'checklist', 'get started'],
}

type RouteRule = { href: string; access: DashboardAccess; agencyOnly?: boolean; title: string }

/** Access rules and phone titles for every staff route, linked or not. */
export const dashboardRouteRules: RouteRule[] = [
  ...[...dashboardNavItems, ...retiredNavItems].map(({ href, access, agencyOnly, label }) => ({ href, access, agencyOnly, title: label })),
  { href: '/dashboard/lessons/live', access: 'admin', title: 'Live lessons' },
  { href: '/dashboard/setup', access: 'admin', title: 'Setup' },
  { href: '/dashboard/profile', access: 'shared', title: 'My profile' },
  { href: '/dashboard/school-setup', access: 'admin', title: 'Set up tutoring agency' },
  // The older Classes pages leave the sidebar but stay reachable by URL until the old flows are cleaned up (04, DM-20).
  { href: '/dashboard/classes', access: 'shared', title: 'Classes' },
  // The old course files page redirects to Resources (15); the rule keeps its phone title and access.
  { href: '/dashboard/notes', access: 'shared', title: 'Resources' },
  // Old Homework URL redirects to /homework; old Quizzes URL redirects to /quizzes.
  { href: '/dashboard/assignments', access: 'shared', title: 'Homework' },
  { href: '/dashboard/mocks', access: 'shared', title: 'Quizzes' },
]

function matchRule(pathname: string) {
  return dashboardRouteRules
    .filter((rule) => pathname === rule.href || (rule.href !== '/dashboard' && pathname.startsWith(`${rule.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0]
}

function hasAccess(access: DashboardAccess, capabilities: DashboardCapabilities) {
  if (access === 'admin') return capabilities.isAdmin
  if (access === 'tutor') return capabilities.isTutor
  return capabilities.isAdmin || capabilities.isTutor
}

export function canAccessDashboardItem(item: Pick<DashboardNavItem, 'access' | 'agencyOnly'>, capabilities: DashboardCapabilities) {
  if (item.agencyOnly && capabilities.organisationType === 'independent') return false
  return hasAccess(item.access, capabilities)
}

export function getDashboardNavItems(capabilities: DashboardCapabilities) {
  if (capabilities.setupRequired) return [setupNavItem]
  const items = dashboardNavItems.filter((item) => canAccessDashboardItem(item, capabilities))
  return capabilities.setupVisible && capabilities.isAdmin ? [setupChecklistNavItem, ...items] : items
}

/** Visible items in SH-02 groups. A group with no visible items is left out. */
export function getDashboardNavGroups(capabilities: DashboardCapabilities): DashboardNavGroup[] {
  const items = getDashboardNavItems(capabilities)
  return (Object.keys(dashboardNavGroupLabels) as DashboardNavGroupId[])
    .map((id) => ({ id, label: dashboardNavGroupLabels[id], items: items.filter((item) => item.group === id) }))
    .filter((group) => group.items.length > 0)
}

export type BottomBarTab = { area: BottomBarArea; label: string; href?: string; icon: DashboardNavIcon | 'more' }

/**
 * Phone bottom bar (R-02): Today, Calendar, Lessons, Students, More. Every
 * staff role sees all five; a tab appears only when its page is in the sidebar.
 */
export function getBottomBarTabs(capabilities: DashboardCapabilities): BottomBarTab[] {
  if (capabilities.setupRequired) return [{ area: 'today', label: setupNavItem.label, href: setupNavItem.href, icon: 'setup' }]
  const visible = new Set(getDashboardNavItems(capabilities).map((item) => item.href))
  const tabs: BottomBarTab[] = [{ area: 'today', label: 'Today', href: '/dashboard', icon: 'dashboard' }]
  if (visible.has('/dashboard/schedule')) tabs.push({ area: 'calendar', label: 'Calendar', href: '/dashboard/schedule', icon: 'calendar' })
  if (visible.has('/dashboard/lessons')) tabs.push({ area: 'lessons', label: 'Lessons', href: '/dashboard/lessons', icon: 'lessons' })
  if (visible.has('/dashboard/students')) tabs.push({ area: 'students', label: 'Students', href: '/dashboard/students', icon: 'students' })
  tabs.push({ area: 'more', label: 'More', icon: 'more' })
  return tabs
}

/** Which bottom bar tab a page belongs to. Pages without a tab belong to More. */
export function getBottomBarArea(pathname: string): BottomBarArea {
  if (pathname === '/dashboard' || pathname === '/dashboard/school-setup') return 'today'
  if (pathname === '/dashboard/schedule' || pathname.startsWith('/dashboard/schedule/')) return 'calendar'
  if (pathname === '/dashboard/lessons' || pathname.startsWith('/dashboard/lessons/')) return 'lessons'
  if (pathname === '/dashboard/students' || pathname.startsWith('/dashboard/students/')) return 'students'
  return 'more'
}

/** Title for the phone top bar. On the dashboard it reads Today (SH-16). */
export function getDashboardPageTitle(pathname: string) {
  if (pathname === '/dashboard') return 'Today'
  return matchRule(pathname)?.title ?? 'Kanvise'
}

export function isActiveNavHref(pathname: string, href: string) {
  return pathname === href || (href !== '/dashboard' && pathname.startsWith(`${href}/`))
}

export function getDashboardAccess(pathname: string): DashboardAccess | null {
  return matchRule(pathname)?.access ?? null
}

export function canAccessDashboardPath(pathname: string, capabilities: DashboardCapabilities) {
  if (capabilities.setupRequired) {
    return pathname === '/dashboard/school-setup'
  }
  const rule = matchRule(pathname)
  if (!rule) return true
  return canAccessDashboardItem(rule, capabilities)
}

/**
 * Why a page is not available, for the Not available page (SH-14a): `admin`
 * when only admins may use it and this person is not one.
 */
export function deniedReason(pathname: string, capabilities: DashboardCapabilities): 'admin' | 'unavailable' {
  const rule = matchRule(pathname)
  if (rule?.access === 'admin' && !capabilities.isAdmin && !(rule.agencyOnly && capabilities.organisationType === 'independent')) return 'admin'
  return 'unavailable'
}
