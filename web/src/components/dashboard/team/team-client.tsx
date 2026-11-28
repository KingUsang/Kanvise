'use client'

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PageLoadingState } from '@/components/dashboard/async-states'
import { NotAvailable } from '@/components/shell/not-available'
import { RemoveStaffDialog } from '@/components/dashboard/tutors/remove-staff-dialog'
import { useRefreshPeople } from '@/components/dashboard/tutors/tutors-client'
import { useActiveAccountId } from '@/lib/account-preference'
import { useDashboardSession } from '@/lib/dashboard-session'
import { fetchTeam, fetchTutors, resendInvite, staffName, type StaffRow } from '@/lib/team-api'
import { toast } from '@/lib/toast'
import { AddTeamMemberDialog } from './add-team-member-dialog'
import { TeamView, type TeamAction } from './team-view'

/** The Team page (TM-07 to TM-09): agency admins only. */
export function TeamClient() {
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const refresh = useRefreshPeople()
  const caps = session.data?.capabilities
  const allowed = Boolean(caps?.isAdmin && caps.organisationType === 'centre')
  const team = useQuery({ queryKey: ['team-roster', accountId, 'team'], queryFn: fetchTeam, enabled: allowed })
  const tutors = useQuery({ queryKey: ['team-roster', accountId, 'tutors', 'all', ''], queryFn: () => fetchTutors({ status: 'all', q: '' }), enabled: allowed })
  const [adding, setAdding] = useState(false)
  const [removing, setRemoving] = useState<StaffRow | null>(null)
  const agencyName = session.data?.account.name ?? ''

  async function onAction(action: TeamAction, row: StaffRow) {
    if (action === 'remove') { setRemoving(row); return }
    try {
      await resendInvite('team', row.id, action === 'invite-again')
      toast.success(`Invite sent to ${row.email}.`)
      refresh()
    } catch (error) {
      toast.info(error instanceof Error ? error.message : "We couldn't send the invitation. Try again.")
    }
  }

  if (session.isPending) return <PageLoadingState label="Loading team" />
  if (!allowed) return <NotAvailable reason={caps?.isAdmin ? 'unavailable' : 'admin'} />

  const state = team.data ? { kind: 'ready' as const, rows: team.data } : team.isError ? { kind: 'error' as const } : { kind: 'loading' as const }
  return (
    <>
      <TeamView state={state} agencyName={agencyName} onAdd={() => setAdding(true)} onRetry={() => void team.refetch()} onAction={(action, row) => void onAction(action, row)} />
      <AddTeamMemberDialog open={adding} agencyName={agencyName} onClose={() => setAdding(false)} onAdded={() => { toast.success("Team member added and invited. They'll get access once they accept."); refresh() }} />
      {removing ? (
        <RemoveStaffDialog
          open
          row={removing}
          mode="team"
          tutors={tutors.data?.rows ?? []}
          agencyName={agencyName}
          onClose={() => setRemoving(null)}
          onDone={() => { toast.success(`${staffName(removing)} removed from the team.`); refresh() }}
        />
      ) : null}
    </>
  )
}
