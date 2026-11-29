import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { CoursesPreview } from './courses-preview'

export const metadata: Metadata = {
  title: 'Courses preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the Courses screens (04) with sample data, one URL per
 * state ID, for screenshots without a login. A 404 unless
 * NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=admin|independent|tutor, state=<state id>, connection=offline|reconnecting.
 * State ids:
 * - List (CRS-01, CRS-02): crs-01 crs-01-loading crs-01-error crs-01-no-results crs-01-stale crs-01-sample
 *   crs-01-archived crs-01-sorted, crs-02 (empty) crs-02-sample (empty with the sample banner).
 * - Wizard (CW-1 to CW-3): cw-1 cw-1-errors cw-1-trial cw-2 cw-2-errors cw-2-search cw-2-add-student cw-2-loading cw-2-error
 *   cw-2-one-to-one cw-2-group cw-3 cw-3-trial cw-3-failed cw-3-offline cw-discard.
 * - Course page (CRS-03): crs-03 crs-03-trial crs-03-archived crs-03-sample crs-03-bare (no description, students, tutors)
 *   crs-03-loading crs-03-spinner (the first 300 ms) crs-03-error crs-03-not-found crs-03-plan (Course plan tab)
 *   crs-03-actions crs-03-actions-blocked (Delete course off, with its reason).
 * - Course plan (CRS-04, CRS-06, CRS-08): crs-04 crs-04-student crs-04-one-to-one crs-04-empty crs-04-read-only crs-04-draft crs-04-archived
 *   crs-04-loading crs-04-error crs-04-removal crs-04-review crs-04-summary, crs-06 crs-06-tab crs-06-copy crs-06-copy-empty crs-06-copy-loading
 *   crs-06-copy-error, crs-08 crs-08-loading crs-08-error crs-08-empty. Add connection=offline for the offline variants.
 * - Dialogs: crs-edit crs-edit-trial crs-archive crs-archive-blocked crs-delete crs-delete-sample crs-remove-student crs-remove-tutor
 *   crs-add-tutors crs-add-tutors-empty crs-add-students crs-add-students-empty.
 * - Dashboard banner (03 DB-02): db-02-sample. Setup's card is /design-preview/setup?sample=1.
 *
 * The wizard states open over the list, as they do in the app.
 */
export default async function CoursesPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const role = one(params.role) === 'tutor' ? 'tutor' : one(params.role) === 'independent' ? 'independent' : 'admin'
  return <CoursesPreview role={role} state={one(params.state) ?? 'crs-01'} connection={one(params.connection)} />
}
