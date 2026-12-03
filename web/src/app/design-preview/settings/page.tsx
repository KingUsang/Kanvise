import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SettingsPreview } from './settings-preview'

export const metadata: Metadata = {
  title: 'Settings preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of Settings (12) with sample data, one URL per state ID,
 * for screenshots without a network. A 404 unless NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=admin|independent|tutor, state=<state id>. State ids:
 * cfg-list (phone: the section list is the first screen), cfg-loading, cfg-error;
 * cfg-p (My profile), cfg-s (Sign-in and security), cfg-s-email (Change your email),
 * cfg-s-email-wrong (wrong password), cfg-s-email-sent (link sent line);
 * cfg-n (Notifications), cfg-n-blocked, cfg-n-unsupported, cfg-n-enabled,
 * cfg-n-loading, cfg-n-error and cfg-n-save-error; cfg-t (How you teach), cfg-l (Lessons and classroom), cfg-a (General),
 * cfg-d (Data and privacy), cfg-d-delete (Delete a student's data, STU-11),
 * cfg-d-delete-typed (name typed), cfg-d-delete-error;
 * cfg-search ("record"), cfg-search-empty ("zoom"), cfg-highlight (a row found by search).
 * An agency tutor (role=tutor) sees only the PERSONAL group.
 */
export default async function SettingsPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const role = one(params.role) === 'tutor' ? 'tutor' : one(params.role) === 'independent' ? 'independent' : 'admin'
  return <SettingsPreview role={role} state={one(params.state) ?? 'cfg-p'} />
}
