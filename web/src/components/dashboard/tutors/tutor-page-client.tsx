'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { PageLoadingState } from '@/components/dashboard/async-states'
import { NotAvailable } from '@/components/shell/not-available'
import { useActiveAccountId } from '@/lib/account-preference'
import { useDashboardSession } from '@/lib/dashboard-session'
import { ApiRequestError } from '@/lib/api-request'
import { fetchTutor, fetchTutors, removedMessage, resendInvite, staffName, type StaffRow } from '@/lib/team-api'
import { toast } from '@/lib/toast'
import { EditTutorDialog } from './tutor-dialogs'
import { RemoveStaffDialog } from './remove-staff-dialog'
import { TutorPageView } from './tutor-page-view'
import { useRefreshPeople } from './tutors-client'
import type { TutorRowAction } from './tutors-list-view'

/** /dashboard/tutors/[id] (TM-04): loads the tutor and wires Edit, Resend and Remove. */
export function TutorPageClient({ id }: { id: string }) {
  const router = useRouter()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const refresh = useRefreshPeople()
  const caps = session.data?.capabilities
  const allowed = Boolean(caps?.isAdmin && caps.organisationType === 'centre')
  const tutor = useQuery({
    queryKey: ['team-roster', accountId, 'tutor', id],
    queryFn: () => fetchTutor(id),
    enabled: allowed,
    retry: (count, error) => !(error instanceof ApiRequestError && error.status === 404) && count < 2,
  })
  const everyone = useQuery({ queryKey: ['team-roster', accountId, 'tutors', 'all', ''], queryFn: () => fetchTutors({ status: 'all', q: '' }), enabled: allowed })
  const [editing, setEditing] = useState<StaffRow | null>(null)
  const [removing, setRemoving] = useState<{ row: StaffRow; mode: 'remove' | 'stop' } | null>(null)

  async function onAction(action: TutorRowAction, row: StaffRow) {
    if (action === 'edit') setEditing(row)
    else if (action === 'remove' || action === 'stop-teaching') setRemoving({ row, mode: action === 'stop-teaching' ? 'stop' : 'remove' })
    else {
      try {
        await resendInvite('tutors', row.id, action === 'invite-again')
        toast.success(`Invite sent to ${row.email}.`)
        refresh()
        void tutor.refetch()
      } catch (error) {
        toast.info(error instanceof Error ? error.message : "We couldn't send the invitation. Try again.")
      }
    }
  }

  if (session.isPending) return <PageLoadingState label="Loading tutor" />
  if (!allowed) return <NotAvailable reason={caps?.isAdmin ? 'unavailable' : 'admin'} />
  // A tutor who is not in this agency looks the same as one that never existed (SH-14a).
  if (tutor.error instanceof ApiRequestError && tutor.error.status === 404) return <NotAvailable />

  const state = tutor.data ? { kind: 'ready' as const, row: tutor.data } : tutor.isError ? { kind: 'error' as const } : { kind: 'loading' as const }
  return (
    <>
      <TutorPageView state={state} onAction={(action, row) => void onAction(action, row)} onRetry={() => void tutor.refetch()} />
      {editing ? <EditTutorDialog open row={editing} onClose={() => setEditing(null)} onSaved={() => { toast.success('Changes saved.'); refresh(); void tutor.refetch() }} /> : null}
      {removing ? (
        <RemoveStaffDialog
          open
          row={removing.row}
          mode={removing.mode}
          tutors={everyone.data?.rows ?? []}
          agencyName={session.data?.account.name ?? ''}
          onClose={() => setRemoving(null)}
          onDone={(result) => {
            toast.success(removedMessage(staffName(removing.row), result))
            refresh()
            if (result.removed) router.push('/dashboard/tutors')
            else void tutor.refetch()
          }}
        />
      ) : null}
    </>
  )
}
