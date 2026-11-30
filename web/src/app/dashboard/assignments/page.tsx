import { redirect } from 'next/navigation'

/**
 * Old Homework URL (I12). Redirects to the new Homework page (spec 10, step 7).
 * The /dashboard/assignments/:id URLs do not map cleanly to the new /dashboard/homework/:id
 * because the old assignment IDs differ, so individual assignment URLs land on the list.
 */
export default function AssignmentsRedirectPage() {
  redirect('/dashboard/homework')
}
