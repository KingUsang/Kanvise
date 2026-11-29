import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { StudentPreview } from './student-preview'

export const metadata: Metadata = {
  title: 'Student app preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the student app frame (09) with sample data, one URL per
 * state ID, for screenshots without a network. A 404 unless
 * NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: state=<state id>. State ids:
 * SA-01 invitation: sa-01-invite (landing), sa-01-password (Set your password), sa-01-password-error,
 * sa-01-expired, sa-01-welcome (Kavi welcome with Let's go);
 * SA-03 Home: sa-03-home (empty first day with the reminder card), sa-03-home-answered (no reminder card),
 * sa-03-home-loading, sa-03-home-error;
 * SA-09 notifications: sa-09-list, sa-09-empty, sa-09-loading, sa-09-error;
 * SA-10 Me: sa-10-me (with a phone number), sa-10-me-phone (no phone number yet), sa-10-me-tutors (several tutors, D-05), sa-10-me-install, sa-10-me-iphone,
 * sa-10-me-device-on, sa-10-me-device-blocked.
 * SA-02a (students without an email) has no screen of its own: they have no account, so nothing is shown.
 */
export default async function StudentPreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  return <StudentPreview state={one(params.state) ?? 'sa-03-home'} />
}
