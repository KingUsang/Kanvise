'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import Link from 'next/link'

export function AuthHeading({ title, description }: { title: string; description: ReactNode }) {
  return <header className="mb-7 text-center">
    <h1 className="text-[1.75rem] font-medium leading-[1.15] tracking-[-.02em] text-[#1b1c1c] sm:text-[2rem]">{title}</h1>
    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#625e6e]">{description}</p>
  </header>
}

export function AuthAlert({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'info' | 'success' }) {
  const alertRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (tone === 'error') alertRef.current?.focus()
  }, [tone])
  const styles = tone === 'error' ? 'border-[#efc9c4] bg-[#fff7f6] text-[#8d2f22]' : tone === 'success' ? 'border-[#bfe0cc] bg-[#f3fbf6] text-[#17653a]' : 'border-[#cbc8ed] bg-[#f6f5ff] text-[#342d78]'
  return <div ref={alertRef} tabIndex={tone === 'error' ? -1 : undefined} role={tone === 'error' ? 'alert' : 'status'} className={`mb-5 rounded-xl border px-4 py-3 text-sm leading-5 outline-none ${styles}`}>{children}</div>
}

export const authInputClass = 'min-h-12 w-full rounded-lg border border-[#d7d5df] bg-white px-4 text-[16px] text-[#1b1c1c] outline-none transition placeholder:text-[#a09ca8] focus:border-[#2e2877] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e2877]'
export const authPrimaryButtonClass = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#2e2877] px-5 text-sm font-medium text-white transition hover:bg-[#211969] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2e2877] disabled:cursor-not-allowed disabled:opacity-60'

export function AuthLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return <label htmlFor={htmlFor} className="mb-2 block text-sm font-medium text-[#302c39]">{children}</label>
}


/**
 * Shared auth layout: a navy panel on the left (large screens) and the form on a
 * warm background on the right. On small screens only the form shows. Sign-in,
 * sign-up, password and every invitation screen use it, so moving between them
 * never changes the page (redesign Phase 3). `panel` replaces the panel's words,
 * for an invitation's details.
 */
export function AuthShell({ children, panel }: { children: ReactNode; panel?: ReactNode }) {
  return <main className="grid min-h-screen bg-[#f7f5f2] text-[#1b1c1c] lg:grid-cols-[1.05fr_1fr]">
    <aside aria-hidden={panel ? undefined : true} className="relative hidden overflow-hidden bg-[#2e2877] lg:sticky lg:top-0 lg:block lg:h-screen lg:self-start">
      <div className="absolute inset-0 bg-gradient-to-br from-[#2e2877] via-[#211969] to-[#171250]" />
      <div className="absolute inset-x-0 bottom-0 p-12 text-white">
        {panel ?? <>
          <p className="max-w-md text-4xl font-medium leading-[1.1] tracking-[-.02em]">Run your tutoring without the busywork.</p>
          <p className="mt-4 max-w-md text-base leading-6 text-white/80">Courses, lessons and homework in one place.</p>
        </>}
      </div>
    </aside>
    <div className="flex items-center justify-center px-5 py-10 sm:px-10">
      <div className="w-full max-w-[400px]">
        <Link href="/" aria-label="Kanvise home" className="mx-auto mb-8 flex w-fit items-center">
          <img src="/brand/kanvise-symbol-indigo.svg" alt="" className="h-10 w-auto object-contain" />
        </Link>
        {children}
      </div>
    </div>
  </main>
}
