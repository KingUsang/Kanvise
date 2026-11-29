import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { InvitePreview } from './invite-preview'

export const metadata: Metadata = {
  title: 'Invitation preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the invitation screens for a person who must sign in to
 * answer (fix/second-invitations), with sample data, one URL per state ID, for screenshots without a network. A 404
 * unless NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=<who sees it>, state=<state id>.
 * Invitation page (21 AU-07, 09 SA-01, 19 TM-11), role=tutor|admin|student is the invited role:
 * au-07-signed-in-tutor, au-07-signed-in-team, au-07-signed-in-student (signed in as the invited email);
 * au-07-signed-out-sign-in, au-07-signed-out-student (Sign in to accept, no password form);
 * au-07-wrong-account; au-07-accepting; au-07-accept-error; au-07-conflict;
 * au-07-declined, au-07-expired, au-07-withdrawn, au-07-already-accepted (link problems);
 * au-07-suspended, au-07-agency-unavailable, au-07-profile-not-ready, au-07-link-gone (Accept failures that retrying cannot fix).
 * Account switcher (01 SH-07), role=admin|tutor|student: sh-07-two-accounts (switcher open).
 * Roster (06 STU-01, STU-04), role=admin|independent: stu-01-waiting (a student who has not accepted yet), stu-04-check-phone (import check; cards show below 640 px, the table from 640 px).
 */
export default async function InvitePreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  return <InvitePreview role={one(params.role) ?? 'tutor'} state={one(params.state) ?? 'au-07-signed-in-tutor'} />
}
