import Link from 'next/link'
import type { ReactNode } from 'react'
import { Bell, BookMarked, CalendarDays, House, UserRound, type LucideIcon } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { PhoneBrand } from '@/components/shell/phone-chrome'

export type StudentTab = { label: string; href: string; icon: LucideIcon; bottom?: boolean }

/**
 * The student's tabs (09 SA-03). Spec 09 has four: Home, Lessons, Homework and
 * Courses, with Me from the avatar. A tab appears only when its page ships, so
 * Lessons (step 4b) and Courses (4a) are here and Homework is left out, not
 * disabled. Me sits at the bottom of the desktop sidebar.
 */
export const STUDENT_TABS: StudentTab[] = [
  { label: 'Home', href: '/dashboard/student', icon: House },
  { label: 'Lessons', href: '/dashboard/student/lessons', icon: CalendarDays },
  { label: 'Courses', href: '/dashboard/student/courses', icon: BookMarked },
  { label: 'Me', href: '/dashboard/student/me', icon: UserRound, bottom: true },
]

export function isStudentTabActive(href: string, pathname: string) {
  if (href === '/dashboard/student') return pathname === href
  return pathname === href || pathname.startsWith(`${href}/`)
}

const focusRing = 'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dashboard-focus'

export function StudentBell({ unread, active }: { unread: number; active: boolean }) {
  const label = unread > 0 ? `Notifications, ${unread} new` : 'Notifications'
  return (
    <Link href="/dashboard/student/notifications" aria-label={label} aria-current={active ? 'page' : undefined} className={`relative inline-flex size-11 items-center justify-center rounded-full text-dashboard-foreground hover:bg-dashboard-surface-hover ${focusRing}`}>
      <Bell aria-hidden="true" className="size-5" />
      {unread > 0 ? <span aria-hidden="true" className="absolute right-1 top-1 flex min-w-5 items-center justify-center rounded-full bg-dashboard-primary px-1 text-[11px] font-semibold leading-5 text-white">{unread > 9 ? '9+' : unread}</span> : null}
    </Link>
  )
}

function SideLink({ tab, active }: { tab: StudentTab; active: boolean }) {
  const Icon = tab.icon
  return (
    <Link href={tab.href} aria-current={active ? 'page' : undefined} className={`relative flex min-h-11 items-center gap-3 rounded-dashboard-control px-3 text-sm ${active ? 'bg-dashboard-surface-hover font-semibold text-dashboard-foreground' : 'font-medium text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground'} ${focusRing}`}>
      {active ? <span data-location-bar="" aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-dashboard-location" /> : null}
      <Icon aria-hidden="true" className="size-5" />{tab.label}
    </Link>
  )
}

/**
 * The student shell (09 SA-03): top bar with the tutor's or agency's name, the
 * bell and the avatar (which opens Me); a bottom bar on phones and a light
 * sidebar on desktop with the same orange "you are here" marker.
 */
export function StudentShellFrame({ accountName, personName, unread, pathname, accountSwitcher, children }: {
  accountName: string
  personName: string
  unread: number
  pathname: string
  /** The account switcher, for a person who belongs to more than one tutoring account. */
  accountSwitcher?: ReactNode
  children: ReactNode
}) {
  const top = STUDENT_TABS.filter((tab) => !tab.bottom)
  const bottom = STUDENT_TABS.filter((tab) => tab.bottom)
  const onMe = isStudentTabActive('/dashboard/student/me', pathname)
  return (
    <div className="min-h-dvh bg-dashboard-page font-sans text-dashboard-foreground">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-dashboard-outline bg-dashboard-surface md:flex">
        <div className="border-b border-dashboard-outline px-5 py-5">
          <p className="text-lg font-bold tracking-tight text-dashboard-foreground">Kanvise</p>
        </div>
        <nav aria-label="Student navigation" className="flex flex-1 flex-col justify-between px-3 py-4">
          <div className="space-y-1">{top.map((tab) => <SideLink key={tab.href} tab={tab} active={isStudentTabActive(tab.href, pathname)} />)}</div>
          <div className="space-y-1">{bottom.map((tab) => <SideLink key={tab.href} tab={tab} active={isStudentTabActive(tab.href, pathname)} />)}</div>
        </nav>
      </aside>
      <div className="min-w-0 md:pl-64">
        <header className="sticky top-0 z-30 flex h-dashboard-topbar items-center gap-2 border-b border-dashboard-outline bg-dashboard-page px-dashboard-gutter">
          <PhoneBrand href="/dashboard/student" className="md:hidden" />
          <p className="hidden min-w-0 flex-1 truncate text-dashboard-section-title font-semibold text-dashboard-foreground md:block" title={accountName}>{accountName}</p>
          {accountSwitcher}
          <StudentBell unread={unread} active={pathname.startsWith('/dashboard/student/notifications')} />
          <Link href="/dashboard/student/me" aria-label="Open Me" aria-current={onMe ? 'page' : undefined} className={`inline-flex size-11 items-center justify-center rounded-full ${focusRing}`}>
            <Avatar name={personName} size="sm" />
          </Link>
        </header>
        <main className="min-w-0 max-w-full pb-24 md:pb-8">{children}</main>
      </div>
      <nav aria-label="Student bottom bar" className="fixed inset-x-0 bottom-0 z-40 border-t border-dashboard-outline bg-dashboard-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="mx-auto flex h-16 max-w-lg items-stretch">
          {STUDENT_TABS.map((tab) => {
            const active = isStudentTabActive(tab.href, pathname)
            const Icon = tab.icon
            return (
              <li key={tab.href} className="flex-1">
                <Link href={tab.href} aria-current={active ? 'page' : undefined} className={`relative flex h-full w-full flex-col items-center justify-center gap-1 text-xs ${active ? 'font-bold text-dashboard-foreground' : 'font-medium text-dashboard-muted'} ${focusRing}`}>
                  {active ? <span data-location-bar="" aria-hidden="true" className="absolute inset-x-6 top-0 h-[3px] rounded-b-full bg-dashboard-location" /> : null}
                  <Icon aria-hidden="true" className="size-5" />{tab.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </div>
  )
}
