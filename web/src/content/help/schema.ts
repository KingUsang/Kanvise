/**
 * Typed schema for the Kanvise Help Centre (/help).
 *
 * Structured as Collections -> Sub-articles with persistent left-sidebar
 * navigation, per-step full-context screenshots (with highlight overlays and
 * click-to-zoom), short 3-10s motion clips, real inline links, and CI-verified
 * UI label references (`uiRefs`).
 */

export const SUPPORT_EMAIL = 'support@kanvise.com'

export type HelpAudience = 'teaching' | 'agency' | 'student'

export type HelpCollectionId =
  | 'introduction'
  | 'people'
  | 'lessons'
  | 'payments'
  | 'courses'
  | 'classroom'
  | 'students'

export type HelpIconName =
  | 'compass'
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

/**
 * Focus box / pointer overlaid onto a full-context screenshot so the reader
 * immediately sees the exact sidebar item, button, or form control to click.
 * Coordinates are percentages (0-100) relative to the image.
 */
export type HelpMediaHighlight = {
  /** Left edge percentage (0-100) of the focus box, or centre X if width is omitted. */
  x: number
  /** Top edge percentage (0-100) of the focus box, or centre Y if height is omitted. */
  y: number
  /** Optional box width percentage (0-100). */
  width?: number
  /** Optional box height percentage (0-100). */
  height?: number
  /** Short pointer caption, e.g. "Click Tutors" or "Click Add tutor". */
  label?: string
  /** Optional step number badge (1, 2, 3). */
  number?: number
  /** Where to place the label pill relative to the box. Defaults to 'right'. */
  labelPosition?: 'top' | 'bottom' | 'left' | 'right'
}

export type HelpImageMedia = {
  kind: 'image'
  /** Public path under `web/public`, e.g. `/help/screenshots/v2/dashboard-tutors-nav.png`. */
  src: string
  /** Full descriptive alt text so the guide makes sense without images. */
  alt: string
  width: number
  height: number
  caption?: string
  frame?: 'desktop' | 'mobile'
  highlights?: HelpMediaHighlight[]
}

export type HelpVideoMedia = {
  kind: 'video'
  /** Public path under `web/public`, e.g. `/help/clips/add-tutor-flow.webm`. */
  src: string
  /** Crisp PNG poster frame shown before playback or when reduced motion is preferred. */
  poster: string
  alt: string
  width: number
  height: number
  /** Short duration label, e.g. "7 sec walkthrough". */
  durationLabel: string
  caption?: string
}

export type HelpMedia = HelpImageMedia | HelpVideoMedia

export type HelpStep = {
  /** Direct instruction. Supports **bold** and real links like [Tutors](/dashboard/tutors){external}. */
  text: string
  /** Optional explanation of what happens next or why this matters. */
  detail?: string
  /** Optional full-context screenshot or short walkthrough clip attached directly to this step. */
  media?: HelpMedia
}

export type HelpJumpLink = {
  label: string
  href: string
  /** Opens in a new tab with an external-link icon (use for in-app Kanvise links). */
  external?: boolean
  variant?: 'primary' | 'outline'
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

export type HelpSection = {
  id: string
  heading: string
  /** Plain explanation before steps or visuals. Supports **bold** and inline [links](href). */
  text?: string
  /** Optional section-level screenshot or short motion clip. */
  media?: HelpMedia
  /** Numbered step-by-step instructions (each step can include its own screenshot/clip). */
  steps?: HelpStep[]
  /** Clean clickable button links jumping into sub-guides or directly into Kanvise. */
  links?: HelpJumpLink[]
  callout?: HelpCallout
  comparison?: HelpComparison
  matrix?: HelpMatrix
  faqs?: Array<{ q: string; a: string }>
}

export type HelpUiRef = {
  /** Repo-relative path, e.g. 'web/src/components/dashboard/tutors/tutors-list-view.tsx'. */
  file: string
  /** Exact visible UI label referenced by the article. Checked automatically in tests. */
  label: string
}

export type HelpArticle = {
  slug: string
  title: string
  summary: string
  /** Plain 1-2 sentence opening explaining what the reader will accomplish. */
  intro: string
  /** Optional short prerequisites shown at the top of the guide. */
  prerequisites?: string[]
  audience: HelpAudience
  collection: HelpCollectionId
  icon: HelpIconName
  minutes: number
  owner: string
  /** ISO date YYYY-MM-DD. */
  lastVerified: string
  /** Shows a Copy / WhatsApp share bar for sending directly to a student. */
  shareable?: boolean
  /** Search terms and legacy words mapped to this guide (never displayed in prose). */
  synonyms: string[]
  /** Verified UI file + label references checked in CI. */
  uiRefs: HelpUiRef[]
  sections: HelpSection[]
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
    id: 'introduction',
    title: 'Introduction to Kanvise',
    description: 'Take a visual tour of every section of Kanvise, follow a starter checklist for your role, and see who can see what.',
    icon: 'compass',
  },
  {
    id: 'people',
    title: 'Students, Tutors & Team',
    description: 'Add tutors and admins, switch roles, add or import students, and manage classroom recording consent.',
    icon: 'team',
  },
  {
    id: 'lessons',
    title: 'Lessons, Booking & Summaries',
    description: 'Schedule single or repeating lessons, share free or paid booking links, sync Calendly, and complete summaries.',
    icon: 'calendar',
  },
  {
    id: 'payments',
    title: 'Payments & Payouts',
    description: 'Connect your Nigerian bank account via Paystack, send payment links, and understand currencies and fees.',
    icon: 'money',
  },
  {
    id: 'courses',
    title: 'Courses, Homework & Quizzes',
    description: 'Organise ongoing students into courses with Course plans, Starting Check, homework, quizzes, and resources.',
    icon: 'course',
  },
  {
    id: 'classroom',
    title: 'Classroom & Troubleshooting',
    description: 'Test your setup, manage personal and open join links, and fix audio, camera, or browser issues fast.',
    icon: 'wrench',
  },
  {
    id: 'students',
    title: 'For Students',
    description: 'Plain guides students can read without signing in — joining lessons and handing in homework.',
    icon: 'join',
  },
]

export const AUDIENCE_LABELS: Record<HelpAudience, string> = {
  teaching: 'Tutors',
  agency: 'Tutoring agency',
  student: 'Students',
}
