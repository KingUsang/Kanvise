import Link from 'next/link'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

/*
 * The pieces the classroom screens share (07). The screens before and after the room are dark and calm, like the room.
 * Every control is at least 44px tall, and spinners and pulses stop when the person asks for reduced motion.
 */

export const SUPPORT_HREF = 'mailto:hello@kanvise.com'

export function clock(iso: string | null | undefined, timeZone?: string | null) {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: timeZone || undefined }).format(new Date(iso))
  } catch {
    return ''
  }
}

export function dayWord(iso: string, timeZone?: string | null, now = new Date()) {
  const zone = timeZone || undefined
  const key = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(date)
  if (key(new Date(iso)) === key(now)) return 'Today'
  if (key(new Date(iso)) === key(new Date(now.getTime() + 86_400_000))) return 'Tomorrow'
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone }).format(new Date(iso))
}

/** "58 minutes", "1 hour 5 minutes", "under a minute". */
export function minutesWords(seconds: number) {
  const total = Math.max(0, Math.round(seconds / 60))
  if (total < 1) return 'under a minute'
  if (total < 60) return `${total} ${total === 1 ? 'minute' : 'minutes'}`
  const hours = Math.floor(total / 60)
  const rest = total % 60
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}${rest ? ` ${rest} ${rest === 1 ? 'minute' : 'minutes'}` : ''}`
}

export function Spinner({ light = true }: { light?: boolean }) {
  return <span aria-hidden="true" className={`inline-block h-5 w-5 shrink-0 animate-spin rounded-full border-2 motion-reduce:animate-none ${light ? 'border-white/25 border-t-white' : 'border-[#d9d5e8] border-t-[#312783]'}`} />
}

export function PulseDot() {
  return <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#7be0a6] motion-reduce:animate-none" />
}

export const buttonBase = 'dashboard-press inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9a2f0] disabled:cursor-not-allowed disabled:opacity-60'
export const darkPrimary = `${buttonBase} bg-white text-[#14112e] hover:bg-[#ece9fb]`
export const darkSecondary = `${buttonBase} border border-[#4a4590] bg-transparent text-white hover:bg-white/10`
export const lightPrimary = `${buttonBase} bg-[#312783] text-white hover:bg-[#3a2f95] dark:bg-[#5b4fd6] dark:hover:bg-[#6b60e0]`
export const lightSecondary = `${buttonBase} border border-[#d8d3d0] bg-white text-[#312783] hover:bg-[#f2f0f4] dark:border-[#3a3580] dark:!bg-[#26225a] dark:text-[#ece9fb] dark:hover:!bg-[#312783]`
export const lightDanger = `${buttonBase} border border-[#e5b4b4] bg-[#fff3f3] text-[#ba1a1a] hover:bg-[#ffe5e5] dark:border-[#7a2e2e] dark:!bg-[#3a1d25] dark:text-[#ff9c9c] dark:hover:!bg-[#4c242e]`

export function ActionButton({ className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { className: string }) {
  // Full width on phones; from sm it keeps its own width unless the caller asked for full width.
  const width = /(^|\s)w-full(\s|$)/.test(className) ? '' : ' w-full sm:w-auto'
  return <button type="button" {...props} className={`${className}${width}`}>{children}</button>
}

/** The full-page dark screen: optional top link on the right, a centred card. */
export function DarkScreen({ top, children, label }: { top?: ReactNode; children: ReactNode; label: string }) {
  return (
    <main aria-label={label} className="flex min-h-[100dvh] flex-col bg-[#14112e] font-sans text-white">
      {top ? <header className="flex min-h-14 items-center justify-end gap-3 px-4 sm:px-6">{top}</header> : null}
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">{children}</div>
    </main>
  )
}

export function DarkCard({ children, ariaLive = true }: { children: ReactNode; ariaLive?: boolean }) {
  return (
    <section aria-live={ariaLive ? 'polite' : undefined} className="w-full max-w-md rounded-2xl border border-[#3a3580] bg-[#1d1a45] p-6 shadow-xl sm:p-8">
      {children}
    </section>
  )
}

export function DarkLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-[#cfcaf8] hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a9a2f0]">{children}</Link>
}

/** The lesson card inside a pre-entry or waiting card. */
export function LessonCard({ when, title, children }: { when: string; title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-[#3a3580] bg-[#14112e] p-4 text-left">
      <p className="text-sm text-[#cfcaf8]">{when}</p>
      <p className="mt-1 break-words text-base font-medium text-white">{title}</p>
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  )
}
