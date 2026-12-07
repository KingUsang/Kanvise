'use client'

import Link from 'next/link'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Bell, BookMarked, CalendarDays, ClipboardList, House, UserRound, type LucideIcon } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import { SkipLink } from '@/components/ui/live-region'
import { OfflineBanner, type OfflineBannerMode } from '@/components/ui/offline-banner'
import { PhoneBrand } from '@/components/shell/phone-chrome'
import { SupportChatButton } from '@/components/shell/support-chat-button'
import { SignedOutDialog } from '@/components/shell/signed-out-dialog'

export type StudentTab = { label: string; href: string; icon: LucideIcon; bottom?: boolean }

/**
 * The student's tabs (09 SA-03). Spec 09 has four: Home, Lessons, Homework and
 * Courses, with Me from the avatar / bottom of desktop sidebar.
 */
export const STUDENT_TABS: StudentTab[] = [
  { label: 'Home', href: '/dashboard/student', icon: House },
  { label: 'Lessons', href: '/dashboard/student/lessons', icon: CalendarDays },
  { label: 'Homework', href: '/dashboard/student/homework', icon: ClipboardList },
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
      {unread > 0 ? <span aria-hidden="true" className="absolute right-1 top-1 flex min-w-5 items-center justify-center rounded-full bg-dashboard-primary px-1 text-[11px] font-medium leading-5 text-white">{unread > 9 ? '9+' : unread}</span> : null}
    </Link>
  )
}

function SideLink({ tab, active }: { tab: StudentTab; active: boolean }) {
  const Icon = tab.icon
  return (
    <Link href={tab.href} aria-current={active ? 'page' : undefined} className={`relative flex min-h-11 items-center gap-3 rounded-dashboard-control px-3 text-sm ${active ? 'bg-dashboard-surface-hover font-medium text-dashboard-foreground' : 'font-medium text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground'} ${focusRing}`}>
      {active ? <span data-location-bar="" aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-dashboard-location" /> : null}
      <Icon aria-hidden="true" className="size-5" />{tab.label}
    </Link>
  )
}

const WIDE_QUERY = '(min-width: 768px)'
const KEYBOARD_THRESHOLD_PX = 140
function subscribeWide(listener: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined
  const query = window.matchMedia(WIDE_QUERY)
  query.addEventListener?.('change', listener)
  return () => query.removeEventListener?.('change', listener)
}
/** True from 768px, where the sidebar shows. True on the server and where matchMedia is missing. */
function useWide() {
  return useSyncExternalStore(
    subscribeWide,
    () => (typeof window === 'undefined' || !window.matchMedia ? true : window.matchMedia(WIDE_QUERY).matches),
    () => true,
  )
}
function isTextEntry(element: Element | null) {
  if (!element) return false
  if (element instanceof HTMLTextAreaElement) return true
  if (element instanceof HTMLInputElement) return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file'].includes(element.type)
  return (element as HTMLElement).isContentEditable === true
}
function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const check = () => setOpen(window.innerHeight - viewport.height > KEYBOARD_THRESHOLD_PX && isTextEntry(document.activeElement))
    viewport.addEventListener('resize', check)
    document.addEventListener('focusin', check)
    document.addEventListener('focusout', check)
    return () => {
      viewport.removeEventListener('resize', check)
      document.removeEventListener('focusin', check)
      document.removeEventListener('focusout', check)
    }
  }, [])
  return open
}

/**
 * The student shell (09 SA-03): top bar with the tutor's or agency's name, the
 * bell and the avatar (which opens Me); a bottom bar on phones and a light
 * sidebar on desktop with the same orange "you are here" marker.
 */
export function StudentShellFrame({
  accountName,
  personName,
  unread,
  pathname,
  accountSwitcher,
  offlineMode = null,
  offlineCount = 0,
  signedOut = false,
  signInHref = '/auth/login',
  children,
}: {
  accountName: string
  personName: string
  unread: number
  pathname: string
  /** The account switcher, for a person who belongs to more than one tutoring account. */
  accountSwitcher?: ReactNode
  offlineMode?: OfflineBannerMode
  offlineCount?: number
  signedOut?: boolean
  signInHref?: string
  children: ReactNode
}) {
  const top = STUDENT_TABS.filter((tab) => !tab.bottom)
  const onMe = isStudentTabActive('/dashboard/student/me', pathname)
  const onNotifications = pathname.startsWith('/dashboard/student/notifications')
  // The switcher holds its own open state and ids, so it renders once: in the sidebar from 768px, in the top bar below.
  const wide = useWide()
  const keyboardOpen = useKeyboardOpen()
  const showBottomBar = !wide && !keyboardOpen

  useEffect(() => {
    if (showBottomBar) document.documentElement.dataset.shellBottomBar = 'visible'
    else delete document.documentElement.dataset.shellBottomBar
    return () => { delete document.documentElement.dataset.shellBottomBar }
  }, [showBottomBar])

  return (
    <div className="min-h-dvh bg-dashboard-page font-sans text-dashboard-foreground">
      <SkipLink href="#main-content" />
      {/* Desktop: one sidebar carries the brand, the tutor's name, the tabs, notifications and Me. No second header. */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-dashboard-outline bg-dashboard-page md:flex">
        <div className="flex h-14 shrink-0 items-center px-4">
          <Link href="/dashboard/student" className={`flex min-h-11 items-center gap-2 rounded-dashboard-control ${focusRing}`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
            <img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-7 w-auto shrink-0" />
            <span className="text-lg font-medium tracking-tight text-dashboard-primary">Kanvise</span>
          </Link>
        </div>
        <div className="shrink-0 space-y-2 px-3">
          <div className="flex min-h-14 items-center gap-3 rounded-dashboard-panel border border-dashboard-outline bg-dashboard-surface px-3 py-2">
            <Avatar name={accountName} size="md" shape="square" />
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] font-medium uppercase tracking-[0.08em] text-dashboard-muted">Learning with</span>
              <span className="line-clamp-2 break-words text-dashboard-small font-medium leading-5 text-dashboard-foreground" title={accountName}>{accountName}</span>
            </span>
          </div>
          {accountSwitcher && wide ? <div className="flex justify-end">{accountSwitcher}</div> : null}
        </div>
        <nav aria-label="Student navigation" className="min-h-0 flex-1 flex flex-col justify-between overflow-y-auto px-3 py-4">
          <div className="space-y-1">{top.map((tab) => <SideLink key={tab.href} tab={tab} active={isStudentTabActive(tab.href, pathname)} />)}</div>
          <div className="space-y-1 border-t border-dashboard-outline pt-3">
            <Link href="/dashboard/student/notifications" aria-current={onNotifications ? 'page' : undefined} className={`relative flex min-h-11 items-center gap-3 rounded-dashboard-control px-3 text-sm font-medium ${onNotifications ? 'bg-dashboard-surface-hover text-dashboard-foreground' : 'text-dashboard-muted hover:bg-dashboard-surface-hover hover:text-dashboard-foreground'} ${focusRing}`}>
              {onNotifications ? <span data-location-bar="" aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-dashboard-location" /> : null}
              <Bell aria-hidden="true" className="size-5" />
              <span className="flex-1">Notifications</span>
              {unread > 0 ? <span className="min-w-5 rounded-full bg-dashboard-primary px-1.5 text-center text-[11px] font-medium leading-5 text-white">{unread > 9 ? '9+' : unread}<span className="sr-only"> new</span></span> : null}
            </Link>
            <SupportChatButton label="Chat with support" className="w-full px-3 text-sm font-medium" />
            <Link href="/dashboard/student/me" aria-current={onMe ? 'page' : undefined} className={`relative flex min-h-12 items-center gap-3 rounded-dashboard-control px-2 text-sm ${onMe ? 'bg-dashboard-surface-hover' : 'hover:bg-dashboard-surface-hover'} ${focusRing}`}>
              {onMe ? <span data-location-bar="" aria-hidden="true" className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-dashboard-location" /> : null}
              <Avatar name={personName} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-dashboard-foreground">{personName}</span>
                <span className="block text-dashboard-secondary text-dashboard-muted">Me</span>
              </span>
            </Link>
          </div>
        </nav>
      </aside>
      <div className="min-w-0 md:pl-64">
        <header className="sticky top-0 z-30 flex h-dashboard-topbar items-center gap-2 border-b border-dashboard-outline bg-dashboard-page px-dashboard-gutter md:hidden">
          <PhoneBrand href="/dashboard/student" />
          <span className="flex-1" />
          {wide ? null : accountSwitcher}
          <SupportChatButton />
          <StudentBell unread={unread} active={onNotifications} />
          <Link href="/dashboard/student/me" aria-label="Open Me" aria-current={onMe ? 'page' : undefined} className={`inline-flex size-11 items-center justify-center rounded-full ${focusRing}`}>
            <Avatar name={personName} size="sm" />
          </Link>
        </header>
        <OfflineBanner mode={offlineMode} count={offlineCount} />
        <main id="main-content" tabIndex={-1} className="min-w-0 max-w-full pb-24 outline-none md:pb-8">{children}</main>
      </div>
      <nav aria-label="Student bottom bar" hidden={keyboardOpen} className="fixed inset-x-0 bottom-0 z-40 border-t border-dashboard-outline bg-dashboard-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        <ul className="mx-auto flex h-16 max-w-lg items-stretch">
          {STUDENT_TABS.map((tab) => {
            const active = isStudentTabActive(tab.href, pathname)
            const Icon = tab.icon
            return (
              <li key={tab.href} className="flex-1">
                <Link href={tab.href} aria-current={active ? 'page' : undefined} className={`relative flex h-full w-full flex-col items-center justify-center gap-1 text-xs ${active ? 'font-medium text-dashboard-foreground' : 'font-medium text-dashboard-muted'} ${focusRing}`}>
                  {active ? <span data-location-bar="" aria-hidden="true" className="absolute inset-x-6 bottom-0 h-[3px] rounded-t-full bg-dashboard-location" /> : null}
                  <Icon aria-hidden="true" className="size-5" />{tab.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
      <SignedOutDialog open={signedOut} signInHref={signInHref} />
    </div>
  )
}
