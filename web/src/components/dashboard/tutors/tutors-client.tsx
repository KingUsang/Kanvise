'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { PageLoadingState } from '@/components/dashboard/async-states'
import { NotAvailable } from '@/components/shell/not-available'
import { useActiveAccountId } from '@/lib/account-preference'
import { useDashboardSession, dashboardQueryKeys } from '@/lib/dashboard-session'
import { onboardingQueryKeys } from '@/lib/onboarding-api'
import { browserTimezone } from '@/lib/student-format'
import {
  addMeAsTutor, fetchCourseChoices, fetchTutors, removedMessage, resendInvite, staffName,
  type StaffRow, type TutorStatusFilter,
} from '@/lib/team-api'
import { toast } from '@/lib/toast'
import { withSearchParams } from '@/lib/use-url-state'
import { AddMeDialog, AddTutorDialog, EditTutorDialog } from './tutor-dialogs'
import { RemoveStaffDialog } from './remove-staff-dialog'
import { TutorsListView, type TutorRowAction } from './tutors-list-view'

const STATUSES: TutorStatusFilter[] = ['all', 'active', 'invited', 'removed']

/** Everything that changes after a tutor is added, removed or edited. */
export function useRefreshPeople() {
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['team-roster', accountId] })
    void queryClient.invalidateQueries({ queryKey: onboardingQueryKeys.setup })
    void queryClient.invalidateQueries({ queryKey: dashboardQueryKeys.capabilities })
  }
}

/** The Tutors page (TM-01): agency admins only. Status and search stay in the URL. */
export function TutorsClient() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const refresh = useRefreshPeople()
  const search = searchParams.toString()
  const requested = searchParams.get('status') as TutorStatusFilter | null
  const status = requested && STATUSES.includes(requested) ? requested : 'all'
  const q = searchParams.get('q') ?? ''
  const caps = session.data?.capabilities
  const allowed = Boolean(caps?.isAdmin && caps.organisationType === 'centre')

  const [typed, setTyped] = useState<string | null>(null)
  const lastQ = useRef(q)
  useEffect(() => {
    if (typed === null || typed === lastQ.current) return
    const timer = setTimeout(() => {
      lastQ.current = typed
      const next = withSearchParams(search, { q: typed })
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
    }, 300)
    return () => clearTimeout(timer)
  }, [typed, pathname, router, search])

  const list = useQuery({
    queryKey: ['team-roster', accountId, 'tutors', status, q],
    queryFn: () => fetchTutors({ status, q }),
    enabled: allowed,
    placeholderData: (previous) => previous,
  })
  const everyone = useQuery({ queryKey: ['team-roster', accountId, 'tutors', 'all', ''], queryFn: () => fetchTutors({ status: 'all', q: '' }), enabled: allowed })
  const courses = useQuery({ queryKey: ['team-roster', accountId, 'courses'], queryFn: fetchCourseChoices, enabled: allowed })

  const add = searchParams.get('add')
  const [adding, setAdding] = useState(add === 'tutor')
  const [addingMe, setAddingMe] = useState(add === 'me')
  const [editing, setEditing] = useState<StaffRow | null>(null)
  const [removing, setRemoving] = useState<{ row: StaffRow; mode: 'remove' | 'stop' } | null>(null)
  const [pendingMe, setPendingMe] = useState(false)
  const agencyName = session.data?.account.name ?? ''

  // The dashboard row "Tutors not joined yet" and Setup open Add tutor or the Invited chip.
  useEffect(() => {
    if (allowed && (add === 'tutor' || add === 'me')) {
      const next = withSearchParams(search, { add: null })
      router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false })
    }
  }, [allowed, add, pathname, router, search])

  const tutors = useMemo(() => everyone.data?.rows ?? list.data?.rows ?? [], [everyone.data, list.data])

  async function onAction(action: TutorRowAction, row: StaffRow) {
    if (action === 'edit') setEditing(row)
    else if (action === 'remove' || action === 'stop-teaching') setRemoving({ row, mode: action === 'stop-teaching' ? 'stop' : 'remove' })
    else {
      try {
        await resendInvite('tutors', row.id, action === 'invite-again')
        toast.success(action === 'invite-again' ? `Invitation sent to ${row.email}.` : `Invite sent to ${row.email}.`)
        refresh()
      } catch (error) {
        toast.info(error instanceof Error ? error.message : "We couldn't send the invitation. Try again.")
      }
    }
  }

  async function confirmAddMe() {
    setPendingMe(true)
    try {
      await addMeAsTutor()
      setAddingMe(false)
      toast.success("You're now a tutor too. Use Switch role in your account menu to see what your tutors see.")
      refresh()
    } catch (error) {
      toast.info(error instanceof Error ? error.message : "We couldn't add you as a tutor. Try again.")
    } finally {
      setPendingMe(false)
    }
  }

  if (session.isPending) return <PageLoadingState label="Loading tutors" />
  if (!allowed) return <NotAvailable reason={caps?.isAdmin ? 'unavailable' : 'admin'} />

  const state = list.isError && !list.data ? { kind: 'error' as const } : list.data ? { kind: 'ready' as const, list: list.data } : { kind: 'loading' as const }
  return (
    <>
      <TutorsListView
        state={state}
        status={status}
        q={q}
        agencyName={agencyName}
        onStatusChange={(next) => { const params = withSearchParams(search, { status: next }, { status: 'all' }); router.replace(params ? `${pathname}?${params}` : pathname, { scroll: false }) }}
        onSearch={setTyped}
        onAdd={() => setAdding(true)}
        onAddMe={() => setAddingMe(true)}
        onRetry={() => void list.refetch()}
        onClear={() => { setTyped(null); lastQ.current = ''; router.replace(pathname, { scroll: false }) }}
        onAction={(action, row) => void onAction(action, row)}
      />
      <AddTutorDialog
        open={adding}
        courses={courses.data ?? []}
        defaultTimezone={browserTimezone()}
        agencyName={agencyName}
        onClose={() => setAdding(false)}
        onOpenPerson={(id) => { setAdding(false); router.push(`/dashboard/tutors/${id}`) }}
        onAdded={(result, name) => {
          refresh()
          if (result.invited) { toast.success("Tutor added and invited. They'll see their courses once they accept."); router.push(`/dashboard/tutors/${result.id}`) }
          else toast.success(result.is_self ? "You're now a tutor too. Use Switch role in your account menu to see what your tutors see." : `${name || 'They'} can now teach.`)
        }}
      />
      <AddMeDialog open={addingMe} pending={pendingMe} onCancel={() => setAddingMe(false)} onConfirm={() => void confirmAddMe()} />
      {editing ? <EditTutorDialog open row={editing} onClose={() => setEditing(null)} onSaved={() => { toast.success('Changes saved.'); refresh() }} /> : null}
      {removing ? (
        <RemoveStaffDialog
          open
          row={removing.row}
          mode={removing.mode}
          tutors={tutors}
          agencyName={agencyName}
          onClose={() => setRemoving(null)}
          onAddTutor={() => setAdding(true)}
          onDone={(result) => { toast.success(removedMessage(staffName(removing.row), result)); refresh() }}
        />
      ) : null}
    </>
  )
}
