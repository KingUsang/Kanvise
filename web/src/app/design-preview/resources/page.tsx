import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { ResourcesPreview } from './resources-preview'

export const metadata: Metadata = {
  title: 'Resources preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the Resources screens (15) with sample data, one URL per
 * state ID, for screenshots without a login. A 404 unless
 * NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=admin|independent|tutor, state=<state id>, connection=offline|reconnecting.
 * State ids:
 * - Library (RS-01): rs-01 rs-01-loading rs-01-error rs-01-stale rs-01-empty (no files, no folders) rs-01-empty-folders
 *   rs-01-no-results rs-01-folder (inside a folder) rs-01-nearly-full rs-01-full rs-01-deleted (Recently deleted)
 *   rs-01-not-shared (a file saved but not shared with its course; also crs-05-not-shared on the Resources tab).
 * - Dialogs: rs-02 (Upload files) rs-02-selected (files with problems) rs-02-full (storage full), rs-03 (New folder) rs-03-rename,
 *   rs-04 (Attach to a course) rs-04-loading rs-04-error, rs-06 (Delete this file?) rs-06-unshared rs-06-folder.
 * - Course Resources tab (CRS-05, RS-04): crs-05 crs-05-empty crs-05-loading crs-05-error crs-05-stale crs-05-read-only
 *   crs-05-add-menu crs-05-upload crs-05-pick-files crs-05-pick-folders crs-05-pick-empty. Add connection=offline for the offline variants.
 */
export default async function ResourcesPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const role = one(params.role) === 'tutor' ? 'tutor' : one(params.role) === 'independent' ? 'independent' : 'admin'
  return <ResourcesPreview role={role} state={one(params.state) ?? 'rs-01'} connection={one(params.connection)} />
}
