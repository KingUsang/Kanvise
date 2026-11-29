import type { DashboardCapabilities } from '@/config/dashboard-navigation'
import type { ChangelogEntry } from '@/content/changelog'

export type ShellAccount = {
  id: string
  name: string
  logoUrl?: string | null
  /** The person's role in that account. */
  role: 'admin' | 'tutor' | 'learner'
}

/**
 * Everything the shell shows, loaded by DashboardShell (or a fixture in the
 * design preview). The shell itself never fetches.
 */
export type ShellData = {
  person: { id: string; name: string; email: string; photoUrl: string | null }
  capabilities: DashboardCapabilities
  /** The selected account. Null before an agency exists (setup). */
  account: { id: string | null; name: string; logoUrl: string | null } | null
  /** Every account this person belongs to; the switcher shows with two or more. */
  accounts: ShellAccount[]
  /**
   * "Needs you" counts. Null while loading: nothing is shown. When the count
   * could not load, `ungradedQuizzesUnavailable` is true and the sidebar shows
   * an "unavailable" marker instead of hiding the badge (DEV-QUIZ-034).
   */
  badges: { ungradedQuizzes: number | null; ungradedQuizzesUnavailable?: boolean; toMarkHomework?: number | null }
  /**
   * The roles this person holds in the selected account (SH-06). With both
   * admin and tutor the account menu shows Switch role; `active` is the view
   * the page is working in.
   */
  roles?: { active: 'admin' | 'tutor'; available: Array<'admin' | 'tutor'> }
  /** Setup card progress (SH-02 item 3). Null or missing hides the card. */
  setup?: { completed: number; total: number; label: string } | null
  /** Capabilities still loading: the nav shows skeleton rows. */
  loading?: boolean
}

export type ShellActions = {
  switchAccount: (account: ShellAccount) => Promise<void>
  /** Switch role (SH-06): remembers the view on this device and reloads in it. */
  switchRole?: (view: 'admin' | 'tutor') => Promise<void>
  /** Create another account (SH-07, ONB-12). Left out where it is not offered. */
  createAccount?: () => void
  signOut: () => Promise<void>
  sendFeedback: (message: string) => Promise<void>
  getPendingUploadCount: () => Promise<number>
  /** Called after "Sign out anyway", before signing out: drops the waiting changes (SH-06). */
  discardPendingUploads?: () => Promise<void>
}

export type ShellLinks = {
  /** Help site; the Help guide item is hidden without it. */
  helpUrl?: string
  /** Full changelog; the link is hidden without it. */
  changelogUrl?: string
  changelog: ChangelogEntry[]
}

/** Overlays the design preview can open on first render. */
export type ShellOverlay =
  | 'more'
  | 'help'
  | 'account-menu'
  | 'switcher'
  | 'whats-new'
  | 'feedback'
  | 'sign-out-confirm'
  | 'phone-menu'
