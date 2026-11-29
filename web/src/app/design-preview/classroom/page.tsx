import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ClassroomPreview } from './classroom-preview'

export const metadata: Metadata = {
  title: 'Classroom preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the classroom screens (07) with sample data and no PlugNMeet, one URL per state, for screenshots
 * without a login. A 404 unless NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=independent|admin|tutor|student, state=<state id>, open=1 (opens the tools sheet on narrow screens).
 * State ids:
 * - Pre-entry (CR-01, CR-06): cr-01 cr-01-loading cr-01-offline cr-01-unavailable cr-01-not-found cr-01-opens-later cr-01-consent
 *   cr-01-consent-why cr-01-no-recording cr-01-ended cr-01-cancelled cr-01-auto-ended (Restart this lesson).
 * - Student waiting (CR-02): cr-02 cr-02-late cr-02-opens-later cr-02-loading cr-02-offline cr-02-error cr-02-link-replaced cr-02-elsewhere
 *   cr-02-going-in cr-02-left cr-02-ended cr-02-cancelled cr-02-sign-in.
 * - Lesson tools (CR-03), inside the docked or drawer layout: cr-03 (not started) cr-03-running cr-03-welcome cr-03-end-confirm
 *   cr-03-notes cr-03-notes-saved cr-03-notes-offline cr-03-notes-error cr-03-plan cr-03-plan-empty cr-03-last cr-03-last-empty
 *   cr-03-last-no-summary cr-03-last-loading cr-03-last-error cr-03-loading cr-03-error cr-03-offline cr-03-empty cr-03-elsewhere
 *   cr-03-alerts cr-03-consent cr-03-admin-lead cr-03-admin-watch cr-03-admin-present (an admin is in the room).
 * - Students in the room (CR-04): cr-04 cr-04-admin cr-04-consent. Reconnecting (CR-05): cr-05 cr-05-back.
 * - Ended (CR-07, CR-08): cr-07 cr-07-late cr-07-nobody cr-07-loading cr-07-error cr-07-no-summary (SM-07 dialog) cr-07-complete cr-08.
 * - Admin and concern: cr-09 (Join as an admin?, tutor in the room) cr-09-no-watch (tutor not in) cr-13 (Report a concern).
 */
export default async function ClassroomPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const raw = one(params.role)
  const role = raw === 'admin' || raw === 'tutor' || raw === 'student' ? raw : 'independent'
  return <ClassroomPreview role={role} state={one(params.state) ?? 'cr-01'} open={one(params.open) === '1'} />
}
