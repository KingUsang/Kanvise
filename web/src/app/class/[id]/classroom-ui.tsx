import type { ButtonHTMLAttributes, ReactNode } from 'react'

/*
 * The pieces the classroom screens share (07). The classroom is light only, before, during and after the room.
 * Every control is at least 44px tall, and spinners and pulses stop when the person asks for reduced motion.
 */

export const SUPPORT_HREF = 'mailto:hello@kanvise.com'

/**
 * Times in the classroom are in the device's own zone, with no label
 * (redesign, Phase 3). The lesson's zone is accepted and not used.
 */
export function clock(iso: string | null | undefined, _timeZone?: string | null) {
  if (!iso) return ''
  try {
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(iso))
  } catch {
    return ''
  }
}

export function dayWord(iso: string, _timeZone?: string | null, now = new Date()) {
  const zone = undefined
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

export function Spinner() {
  return <span aria-hidden="true" className={`inline-block h-5 w-5 shrink-0 animate-spin rounded-full border-2 motion-reduce:animate-none border-[#d9d5e8] border-t-[#312783]`} />
}

export function PulseDot() {
  return <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#1f9d57] motion-reduce:animate-none" />
}

export const buttonBase = 'dashboard-press inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a9a2f0] disabled:cursor-not-allowed disabled:opacity-60'
export const lightPrimary = `${buttonBase} bg-[#312783] text-white hover:bg-[#3a2f95]`
export const lightSecondary = `${buttonBase} border border-[#d8d3d0] bg-white text-[#312783] hover:bg-[#f2f0f4]`
export const lightDanger = `${buttonBase} border border-[#e5b4b4] bg-[#fff3f3] text-[#ba1a1a] hover:bg-[#ffe5e5]`

export function ActionButton({ className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { className: string }) {
  // Full width on phones; from sm it keeps its own width unless the caller asked for full width.
  const width = /(^|\s)w-full(\s|$)/.test(className) ? '' : ' w-full sm:w-auto'
  return <button type="button" {...props} className={`${className}${width}`}>{children}</button>
}

/** The full-page screen: optional top link on the right, a centred card. */
export function Screen({ top, children, label }: { top?: ReactNode; children: ReactNode; label: string }) {
  return (
    <main aria-label={label} className="flex min-h-[100dvh] flex-col bg-[#fbf9f8] font-sans text-[#27242d]">
      {top ? <header className="flex min-h-14 items-center justify-end gap-3 px-4 sm:px-6">{top}</header> : null}
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">{children}</div>
    </main>
  )
}

export function Card({ children, ariaLive = true }: { children: ReactNode; ariaLive?: boolean }) {
  return (
    <section aria-live={ariaLive ? 'polite' : undefined} className="w-full max-w-md rounded-2xl border border-[#e5e1dd] bg-white p-6 shadow-sm sm:p-8">
      {children}
    </section>
  )
}

/** The lesson card inside a pre-entry or waiting card. */
export function LessonCard({ when, title, children }: { when: string; title: string; children?: ReactNode }) {
  return (
    <div className="rounded-xl border border-[#e5e1dd] bg-[#fbf9f8] p-4 text-left">
      <p className="text-sm text-[#66616c]">{when}</p>
      <p className="mt-1 break-words text-base font-medium text-[#27242d]">{title}</p>
      {children ? <div className="mt-4">{children}</div> : null}
    </div>
  )
}

/** After a lesson nothing else has to happen here, so the page says it can be closed. */
export function CloseTabNote({ children = 'You can close this page now.' }: { children?: string }) {
  return <p className="mt-5 border-t border-[#eeeae6] pt-4 text-sm font-medium text-[#27242d]">{children}</p>
}
