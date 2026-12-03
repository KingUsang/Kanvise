import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { LessonsPreview } from './lessons-preview'

export const metadata: Metadata = {
  title: 'Lessons preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the Lessons screens (05) with sample data, one URL per
 * state ID, for screenshots without a login. A 404 unless
 * NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=admin|independent|tutor, state=<state id>, connection=offline|reconnecting.
 * State ids:
 * - List (LL-01): ll-01 ll-01-loading ll-01-error ll-01-no-results ll-01-stale ll-01-truncated ll-01-sorted ll-01-tab-awaiting
 *   (an empty tab) ll-01-tab-not-held ll-01-empty (no lessons at all) ll-01-empty-no-course (no courses either).
 * - Wizard (LW-1 to LW-3): lw-1 lw-1-errors lw-1-locked lw-1-loading lw-1-error lw-1-no-courses lw-2 lw-2-errors lw-2-plan lw-2-no-plan
 *   lw-2-repeat lw-2-clash lw-2-clash-checking lw-2-overnight lw-3 lw-3-overnight lw-3-zones lw-3-clocks lw-duplicate lw-3-series lw-3-failed lw-3-offline lw-discard.
 * - Lesson page (LP-01, LP-02): lp-01 lp-01-notes lp-01-objectives lp-01-series lp-01-zones lp-02-starting lp-02-live lp-02-not-held
 *   lp-02-awaiting lp-02-cancelled lp-02-cancelled-undo lp-02-complete lp-loading lp-error lp-not-found lp-offline.
 * - Lesson summary (SM-01, SM-04, SM-05): sm-01 sm-01-loading sm-01-error sm-04-preview sm-04-complete sm-05.
 * - Session tab (LP-02, 17): lp-02-session lp-02-session-loading lp-02-session-error lp-02-session-not-recorded.
 * - Join links (LP-05), shown on lp-01 and lp-02-live too: lp-05 lp-05-loading lp-05-error lp-05-offline lp-05-other-device.
 * - Dialogs: lp-03 (Reschedule) lp-03-overnight lp-03-series lp-03-clash lp-03-failed lp-03-offline, lp-04 (Cancel) lp-04-not-held (Mark as cancelled) lp-04-series lp-04-failed,
 *   lp-students (Edit students) lp-tutor (Change tutor) lp-handoff (move a leaving tutor's lessons).
 *
 * The wizard states open over the list, as they do in the app.
 */
export default async function LessonsPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const role = one(params.role) === 'tutor' ? 'tutor' : one(params.role) === 'independent' ? 'independent' : 'admin'
  return <LessonsPreview role={role} state={one(params.state) ?? 'll-01'} connection={one(params.connection)} />
}
