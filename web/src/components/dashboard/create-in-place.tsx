'use client'

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { NewCourseWizardContainer } from './courses/new-course-wizard-container'
import { NewLessonWizardContainer } from './lessons/new-lesson-wizard-container'
import { AddStudentDialog, type AddStudentTab } from './students/add-student-dialog'
import { AddTutorDialog } from './tutors/tutor-dialogs'
import { useActiveAccountId } from '@/lib/account-preference'
import { useDashboardSession } from '@/lib/dashboard-session'
import { browserTimezone, dialCodeFor } from '@/lib/student-format'
import { fetchCourseChoices } from '@/lib/team-api'
import { toast } from '@/lib/toast'

export type Creating =
  | { kind: 'lesson'; courseId?: string; who?: 'student' }
  | { kind: 'course' }
  | { kind: 'student'; tab: AddStudentTab }
  | { kind: 'tutor' }

/** The addresses that mean "make a new one". Each page still opens its own from the same address. */
export function creatingFrom(url: URL): Creating | null {
  const query = url.searchParams
  if (url.pathname === '/dashboard/lessons' && query.get('new') === '1') return { kind: 'lesson', courseId: query.get('course') ?? undefined, ...(query.get('who') === 'student' ? { who: 'student' as const } : {}) }
  if (url.pathname === '/dashboard/courses' && query.get('new') === '1') return { kind: 'course' }
  const add = query.get('add')
  if (url.pathname === '/dashboard/students' && (add === 'one' || add === 'import')) return { kind: 'student', tab: add }
  if (url.pathname === '/dashboard/tutors' && add === 'tutor') return { kind: 'tutor' }
  return null
}

const CreateContext = createContext<((href: string) => void) | null>(null)

/** Opens what an address would make, without leaving the page. Outside the dashboard it simply goes there. */
export function useCreate() {
  const open = useContext(CreateContext)
  const router = useRouter()
  return useCallback((href: string) => (open ? open(href) : router.push(href)), [open, router])
}

/**
 * Starting a new lesson, course, student or tutor never moves you to another page first. Links keep their
 * address (so opening one in a new tab still works); a plain click opens the form right here instead.
 */
export function CreateInPlace({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const router = useRouter()
  const [creating, setCreating] = useState<Creating | null>(null)

  const open = useCallback((href: string) => {
    const wanted = enabled ? creatingFrom(new URL(href, window.location.origin)) : null
    if (wanted) setCreating(wanted)
    else router.push(href)
  }, [enabled, router])

  useEffect(() => {
    if (!enabled) return
    // Capture phase, so this runs before the link's own handler, which leaves a prevented click alone.
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.target === '_blank') return
      const url = new URL(anchor.href, window.location.origin)
      const wanted = url.origin === window.location.origin ? creatingFrom(url) : null
      // Already on that page: it opens its own.
      if (!wanted || url.pathname === window.location.pathname) return
      event.preventDefault()
      setCreating(wanted)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [enabled])

  return (
    <CreateContext.Provider value={open}>
      {children}
      {creating ? <CreateForm creating={creating} onChange={setCreating} /> : null}
    </CreateContext.Provider>
  )
}

function CreateForm({ creating, onChange }: { creating: Creating; onChange: (next: Creating | null) => void }) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const accountId = useActiveAccountId()
  const session = useDashboardSession()
  const independent = session.data?.capabilities.organisationType === 'independent'
  const [courses, setCourses] = useState<Awaited<ReturnType<typeof fetchCourseChoices>>>([])
  const needsCourses = creating.kind === 'student' || creating.kind === 'tutor'
  useEffect(() => {
    if (!needsCourses) return
    let live = true
    void queryClient.fetchQuery({ queryKey: ['team-roster', accountId, 'courses'], queryFn: fetchCourseChoices })
      .then((list) => { if (live) setCourses(list) })
      .catch(() => undefined)
    return () => { live = false }
  }, [needsCourses, accountId, queryClient])

  const close = () => onChange(null)
  // Whatever the page behind shows may now be out of date.
  const refresh = () => void queryClient.invalidateQueries()

  if (creating.kind === 'lesson') return <NewLessonWizardContainer open lockedCourseId={creating.courseId} startWho={creating.who} onClose={close} onCreated={() => { close(); refresh() }} />
  if (creating.kind === 'course') return <NewCourseWizardContainer open onClose={close} onCreated={(course) => { close(); refresh(); router.push(`/dashboard/courses/${course.id}`) }} />
  if (creating.kind === 'student') {
    return <AddStudentDialog
      open tab={creating.tab} onTabChange={(tab) => onChange({ kind: 'student', tab })}
      onClose={() => { close(); refresh() }} onAdded={refresh} courses={courses}
      defaultTimezone={browserTimezone()} defaultDialCode={dialCodeFor(browserTimezone())} independent={independent}
    />
  }
  return <AddTutorDialog
    open courses={courses} defaultTimezone={browserTimezone()} agencyName={session.data?.account.name ?? ''}
    onClose={close}
    onOpenPerson={(id) => { close(); router.push(`/dashboard/tutors/${id}`) }}
    onAdded={(result, name) => {
      refresh()
      toast.success(result.invited ? "Tutor added and invited. They'll see their courses once they accept." : `${name || 'They'} can now teach.`)
    }}
  />
}
