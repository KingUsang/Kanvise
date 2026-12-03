import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PeoplePreview } from './people-preview'

export const metadata: Metadata = {
  title: 'People preview | Kanvise',
  robots: { index: false, follow: false },
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Dev-only preview of the Students screens (06) with sample data, one URL per
 * state ID, for screenshots without a network. A 404 unless
 * NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW=1.
 *
 * Query: role=admin|independent|tutor, state=<state id>. State ids:
 * stu-01 stu-01-loading stu-01-error stu-01-no-results stu-01-invited (list);
 * stu-02 (empty); stu-03 stu-03-errors stu-03-duplicate (Add one);
 * stu-04-upload stu-04-match stu-04-check stu-04-importing stu-04-failed stu-04-done;
 * stu-05 stu-05-invited stu-05-no-email stu-05-loading stu-05-error stu-05-consent (student page);
 * stu-05-record stu-05-withdraw (consent dialogs); stu-06 (notes); stu-07 stu-07-email (edit);
 * stu-07-edit-joined-locked (student who has joined: details read-only, Close only), stu-07-edit-unjoined-email
 * (email changed, an invitation had been sent: new-invite line), stu-07-edit-unjoined-email-no-line (email changed,
 * nothing had been sent: no line), stu-07-edit-add-email (an address added to a student with none);
 * stu-08 (resend, blocked); stu-09 (remove); stu-10 (export menu); db-05 db-05-quiet (dashboard row).
 * stu-11 is started from Settings (FEAT-004), so it has no state here.
 *
 * Tutors and team (19), always as an agency admin: tm-01 tm-01-invited tm-01-removed (Tutors list);
 * tm-02-empty tm-02-loading tm-02-error tm-02-no-results; tm-03 (Add tutor); tm-04 tm-04-invited
 * tm-04-removed tm-04-loading tm-04-error (tutor page); tm-05 tm-05-invited (edit);
 * tm-06 tm-06-step2 (remove and reassign); tm-07 tm-07-loading tm-07-error (Team); tm-08 (Add team member);
 * tm-09 (Remove from team); tm-10 (Add me as a tutor) tm-10-stop (Stop teaching).
 * Dashboard (03): db-05-tutors (Tutors not joined yet), db-02-tutor and db-02-admin (Welcome banner).
 * The invitation page (AU-07) is /invite?token=...; its states need a link from the API.
 */
export default async function PeoplePreviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  if (process.env.NEXT_PUBLIC_ENABLE_DESIGN_PREVIEW !== '1') notFound()
  const params = await searchParams
  const role = one(params.role) === 'tutor' ? 'tutor' : one(params.role) === 'independent' ? 'independent' : 'admin'
  return <PeoplePreview role={role} state={one(params.state) ?? 'stu-01'} />
}
