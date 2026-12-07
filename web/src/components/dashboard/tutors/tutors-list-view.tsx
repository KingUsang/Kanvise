'use client'

import { useEffect, useRef, useState } from 'react'
import { Ellipsis, Search, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ResponsiveTable } from '@/components/ui/data-list'
import { fieldControlClassName } from '@/components/ui/field'
import { Menu, type MenuItem } from '@/components/ui/menu'
import { PageHeader } from '@/components/ui/page-header'
import { TabPanel, UnderlineTabs } from '@/components/ui/tabs'
import { EmptyState, ErrorState } from '@/components/dashboard/async-states'
import { staffName, type StaffRow, type TutorList, type TutorStatusFilter } from '@/lib/team-api'
import { CoursesCell, StaffChips, StaffNameCell } from './staff-parts'

export type TutorsListState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; list: TutorList }

const TABS: Array<{ id: TutorStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'invited', label: 'Invited' },
  { id: 'removed', label: 'Removed' },
]

export type TutorRowAction = 'resend' | 'invite-again' | 'edit' | 'remove' | 'stop-teaching'

/** The ⋯ menu of a Tutors row (TM-01). An admin who teaches gets Stop teaching, never Remove from agency. */
export function tutorRowActions(row: StaffRow, onAction: (action: TutorRowAction, row: StaffRow) => void): MenuItem[] {
  const item = (label: string, action: TutorRowAction, tone?: 'danger'): MenuItem => ({ label, tone, onSelect: () => onAction(action, row) })
  if (row.status === 'removed') return [item('Invite again', 'invite-again')]
  if (row.status === 'declined') return [item('Invite again', 'invite-again'), item('Remove', 'remove', 'danger')]
  const items: MenuItem[] = []
  if (row.status === 'invited') items.push(item('Resend invite', 'resend'))
  items.push(item('Edit', 'edit'))
  if (row.is_admin && row.kind === 'person') items.push(item('Stop teaching', 'stop-teaching', 'danger'))
  else items.push(item(row.kind === 'invitation' ? 'Remove' : 'Remove from agency', 'remove', 'danger'))
  return items
}

export type TutorsListViewProps = {
  state: TutorsListState
  status: TutorStatusFilter
  q: string
  agencyName?: string
  onStatusChange: (status: TutorStatusFilter) => void
  onSearch: (q: string) => void
  onAdd: () => void
  onAddMe: () => void
  onRetry: () => void
  onClear: () => void
  onAction: (action: TutorRowAction, row: StaffRow) => void
}

/** Tutors list (TM-01) with its empty, loading, error and no-results states (TM-02). */
export function TutorsListView({ state, status, q, onStatusChange, onSearch, onAdd, onAddMe, onRetry, onClear, onAction }: TutorsListViewProps) {
  const [searchValue, setSearchValue] = useState(q)
  const searchInputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (document.activeElement !== searchInputRef.current) setSearchValue(q)
  }, [q])
  const ready = state.kind === 'ready' ? state.list : null
  const canAddMe = Boolean(ready && !ready.youTeach)
  const header = (
    <PageHeader
      title="Tutors"
      description="The tutors who teach your agency's courses."
      primaryAction={<Button variant="primary" onClick={onAdd}><UserPlus aria-hidden="true" className="size-4" />Add tutor</Button>}
      phonePrimary="full-width"
      secondaryActions={canAddMe ? [{ label: 'Add me as a tutor', onSelect: onAddMe }] : []}
    />
  )

  if (ready && !ready.hasTutors) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState
          entity="tutor"
          title="No tutors yet"
          body="Tutors teach your agency's courses. Add one so you can put them on a course."
          action={<div className="flex flex-wrap justify-center gap-3"><Button variant="primary" onClick={onAdd}>Add tutor</Button>{canAddMe ? <Button variant="outline" onClick={onAddMe}>Add me as a tutor</Button> : null}</div>}
        />
      </div>
    )
  }

  const counts = ready?.counts
  return (
    <div className="space-y-4">
      {header}
      <UnderlineTabs
        label="Tutor status"
        idPrefix="tutors"
        items={TABS.map((tab) => ({ ...tab, label: counts ? `${tab.label} ${counts[tab.id]}` : tab.label }))}
        value={status}
        onChange={(id) => onStatusChange(id as TutorStatusFilter)}
      />
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-dashboard-muted" />
        <input
          ref={searchInputRef}
          type="search"
          aria-label="Search tutors"
          placeholder="Search tutors…"
          value={searchValue}
          onChange={(event) => {
            const next = event.target.value
            setSearchValue(next)
            onSearch(next)
          }}
          className={`${fieldControlClassName} min-h-11 pl-9`}
        />
      </div>
      <TabPanel idPrefix="tutors" id={status} active>
        {state.kind === 'loading' ? (
          <div role="status" aria-busy="true" aria-label="Loading tutors" className="space-y-2">
            {[0, 1, 2, 3, 4].map((index) => <div key={index} className="h-14 animate-pulse rounded-dashboard-control bg-dashboard-surface-subtle" />)}
          </div>
        ) : state.kind === 'error' ? (
          <ErrorState message="Couldn't load tutors. Try again." onRetry={onRetry} />
        ) : state.list.rows.length === 0 ? (
          <section className="rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-4 py-14 text-center">
            <p className="font-medium text-dashboard-foreground">{q ? `No tutors match "${q}".` : 'No tutors here.'}</p>
            <Button className="mt-4" variant="outline" onClick={() => { setSearchValue(''); onClear() }}>Clear search</Button>
          </section>
        ) : (
          <ResponsiveTable<StaffRow>
            caption="Tutors"
            rows={state.list.rows}
            getKey={(row) => row.id}
            getHref={(row) => `/dashboard/tutors/${row.id}`}
            columns={[
              { key: 'name', header: 'Name', cell: (row) => <StaffNameCell row={row} page="tutors" /> },
              { key: 'courses', header: 'Courses', cell: (row) => <CoursesCell row={row} /> },
              {
                key: 'actions',
                header: 'Actions',
                align: 'end',
                cell: (row) => (
                  <Menu
                    label={`Actions for ${staffName(row)}`}
                    trigger={<Ellipsis aria-hidden="true" className="size-5" />}
                    items={tutorRowActions(row, onAction)}
                  />
                ),
              },
            ]}
            card={{
              title: (row) => <span className="flex flex-wrap items-center gap-x-2 gap-y-1">{staffName(row)}<StaffChips row={row} page="tutors" /></span>,
              details: (row) => [row.email, row.courses.length ? `${row.courses.length} ${row.courses.length === 1 ? 'course' : 'courses'}` : 'No courses'],
            }}
          />
        )}
      </TabPanel>
    </div>
  )
}
