/**
 * Typed schema for the Kanvise Help Centre (/help).
 *
 * Every article declares an owner, a visible `lastVerified` date (YYYY-MM-DD),
 * search synonyms so everyday phrasing matches, and `uiRefs` pointing at real
 * component files and labels so CI catches UI drift automatically.
 */

export const SUPPORT_EMAIL = 'support@kanvise.com'

export type HelpAudience = 'teaching' | 'agency' | 'student'

export type HelpCollectionId =
  | 'getting-started'
  | 'classroom'
  | 'lessons'
  | 'courses'
  | 'people'
  | 'money-and-privacy'

export type HelpIconName =
  | 'calendar'
  | 'camera'
  | 'money'
  | 'summary'
  | 'course'
  | 'students'
  | 'team'
  | 'join'
  | 'shield'
  | 'wrench'

export type HelpStep = {
  /** Short, direct instruction. Wrap real button/tab names in **double asterisks**. */
  text: string
  /** Optional context explaining why this step matters or what happens next. */
  detail?: string
}

export type HelpCallout = {
  tone: 'tip' | 'info' | 'warning'
  title?: string
  body: string
}

export type HelpComparison = {
  caption: string
  columns: [string, string]
  rows: Array<[string, string]>
}

export type HelpMatrixCell = {
  state: 'yes' | 'own' | 'no'
  label: string
}

export type HelpMatrix = {
  caption: string
  columns: string[]
  rows: Array<{
    capability: string
    detail?: string
    values: HelpMatrixCell[]
  }>
}

/**
 * Product-native visual walkthrough frame. Uses semantic Kanvise UI primitives
 * with crisp HTML callout pins (1, 2, 3) so visuals stay razor-sharp at every
 * screen size, respect reduced motion, and remain translatable.
 */
export type HelpVisualKind =
  | 'summary-complete-flow'
  | 'payout-flow'
  | 'student-join-flow'
  | 'browser-permissions'

export type HelpVisual = {
  kind: HelpVisualKind
  title: string
  caption: string
  callouts: Array<{ number: number; label: string; detail: string }>
}

export type HelpSection = {
  id: string
  heading: string
  /** Explains what the feature is for or when to use it, before any button steps. */
  text?: string
  steps?: HelpStep[]
  tip?: string
  callout?: HelpCallout
  comparison?: HelpComparison
  matrix?: HelpMatrix
  visual?: HelpVisual
  faqs?: Array<{ q: string; a: string }>
}

export type HelpUiRef = {
  /** Path relative to repo root, e.g. 'web/src/components/dashboard/lessons/lessons-list-view.tsx' */
  file: string
  /** Exact visible UI label referenced by the article. Checked in CI to catch drift. */
  label: string
}

export type HelpArticle = {
  slug: string
  title: string
  summary: string
  /** Colleague-style 1-2 sentence opening explaining why this matters. */
  whyThisMatters: string
  audience: HelpAudience
  collection: HelpCollectionId
  icon: HelpIconName
  minutes: number
  owner: string
  /** ISO date YYYY-MM-DD shown to readers. */
  lastVerified: string
  /** True for the Stage 2 full showcase articles; false/omitted for baseline guides. */
  featured?: boolean
  /** Shows a "Share with a student" Copy/WhatsApp bar at the top of the guide. */
  shareable?: boolean
  /** Everyday search phrases and legacy words mapped to this guide (never shown in prose). */
  synonyms: string[]
  /** Verified references to real UI files and button/tab labels for automated drift detection. */
  uiRefs: HelpUiRef[]
  sections: HelpSection[]
  action?: { label: string; href: string }
  related: string[]
}

export type HelpGuide = HelpArticle

export type HelpCollection = {
  id: HelpCollectionId
  title: string
  description: string
  icon: HelpIconName
}

export const helpCollections: HelpCollection[] = [
  {
    id: 'classroom',
    title: 'Classroom & troubleshooting',
    description: 'Joining lessons, testing your setup, and fixing audio, camera or link issues fast.',
    icon: 'wrench',
  },
  {
    id: 'lessons',
    title: 'Lessons & scheduling',
    description: 'Single lessons, weekly hours, booking links, and writing lesson summaries with Kavi.',
    icon: 'calendar',
  },
  {
    id: 'money-and-privacy',
    title: 'Payments, payouts & privacy',
    description: 'Getting paid through Paystack, payment links, and who can see what in your account.',
    icon: 'shield',
  },
  {
    id: 'courses',
    title: 'Courses & learning work',
    description: 'Course plans, homework, quizzes and resources for ongoing students.',
    icon: 'course',
  },
  {
    id: 'people',
    title: 'Students & agency team',
    description: 'Adding or importing students, inviting tutors and admins, and switching roles.',
    icon: 'team',
  },
]

export const helpGroups: Array<{ id: HelpAudience; title: string; description: string }> = [
  { id: 'teaching', title: 'Independent Tutors & teaching', description: 'Scheduling, teaching, summaries and getting paid.' },
  { id: 'agency', title: 'Running a tutoring agency', description: 'Admins, tutors, roles and who can see what.' },
  { id: 'student', title: 'For students', description: 'Joining lessons and handing in homework.' },
]

export const AUDIENCE_LABELS: Record<HelpAudience, string> = {
  teaching: 'Tutors',
  agency: 'Tutoring agency',
  student: 'Students',
}
