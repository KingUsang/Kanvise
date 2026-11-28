'use client'

import { UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PageHeader } from '@/components/ui/page-header'
import { ErrorState } from '@/components/dashboard/async-states'
import { staffName, type StaffRow } from '@/lib/team-api'
import { StaffChips, StaffNameCell } from '@/components/dashboard/tutors/staff-parts'

export type TeamState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; rows: StaffRow[] }

export type TeamAction = 'resend' | 'invite-again' | 'remove'

/** Which plain text actions a Team row has (TM-07). Your own row and the only admin's row have no Remove. */
export function teamRowActions(row: StaffRow, adminCount: number): TeamAction[] {
  const actions: TeamAction[] = []
  if (row.status === 'invited') actions.push('resend')
  if (row.status === 'declined') actions.push('invite-again')
  const canRemove = row.kind === 'invitation' || (!row.is_you && adminCount > 1)
  if (canRemove) actions.push('remove')
  return actions
}

const ACTION_LABEL: Record<TeamAction, string> = { resend: 'Resend invite', 'invite-again': 'Invite again', remove: 'Remove' }

/** Team (TM-07): the admins who run the agency. */
export function TeamView({ state, agencyName, onAdd, onRetry, onAction }: {
  state: TeamState
  agencyName: string
  onAdd: () => void
  onRetry: () => void
  onAction: (action: TeamAction, row: StaffRow) => void
}) {
  const rows = state.kind === 'ready' ? state.rows : []
  const adminCount = rows.filter((row) => row.kind === 'person').length
  return (
    <div className="space-y-4">
      <PageHeader
        title="Team"
        description={`The admins who run ${agencyName || 'your agency'}. Admins can see and change everything in the agency.`}
        primaryAction={<Button variant="primary" onClick={onAdd}><UserPlus aria-hidden="true" className="size-4" />Add team member</Button>}
        phonePrimary="full-width"
      />
      {state.kind === 'loading' ? (
        <div role="status" aria-busy="true" aria-label="Loading team" className="space-y-2">
          {[0, 1, 2].map((index) => <div key={index} className="h-14 animate-pulse rounded-dashboard-control bg-dashboard-surface-subtle" />)}
        </div>
      ) : state.kind === 'error' ? (
        <ErrorState message="Couldn't load your team. Try again." onRetry={onRetry} />
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface md:block">
            <table className="w-full border-collapse text-left text-dashboard-small">
              <caption className="sr-only">Team</caption>
              <thead className="border-b border-dashboard-outline bg-dashboard-surface-subtle text-dashboard-secondary font-semibold text-dashboard-muted">
                <tr><th scope="col" className="px-4 py-3">Name</th><th scope="col" className="px-4 py-3">Email</th><th scope="col" className="px-4 py-3 text-right">Actions</th></tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-dashboard-outline last:border-b-0">
                    <td className="px-4 py-3 font-semibold"><StaffNameCell row={{ ...row, email: '' }} page="team" /></td>
                    <td className="px-4 py-3 text-dashboard-muted">{row.email}</td>
                    <td className="px-4 py-3 text-right">
                      <span className="inline-flex flex-wrap justify-end gap-2">
                        {teamRowActions(row, adminCount).map((action) => (
                          <Button key={action} variant="quiet" onClick={() => onAction(action, row)} aria-label={`${ACTION_LABEL[action]} ${staffName(row)}`}>{ACTION_LABEL[action]}</Button>
                        ))}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="space-y-2 md:hidden" aria-label="Team">
            {rows.map((row) => (
              <li key={row.id} className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface p-4">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">{staffName(row)}<StaffChips row={row} page="team" /></p>
                <p className="truncate text-dashboard-small text-dashboard-muted">{row.email}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {teamRowActions(row, adminCount).map((action) => (
                    <Button key={action} variant="quiet" onClick={() => onAction(action, row)} aria-label={`${ACTION_LABEL[action]} ${staffName(row)}`}>{ACTION_LABEL[action]}</Button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
