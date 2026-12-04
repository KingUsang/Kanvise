'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import Link from 'next/link'

export function AuthHeading({ title, description }: { title: string; description: ReactNode }) {
  return <header className="mb-7 text-left">
    <h1 className="text-[1.75rem] font-medium leading-[1.15] tracking-[-.02em] text-[#1b1c1c] sm:text-[2rem]">{title}</h1>
    <p className="mt-2 max-w-md text-sm leading-6 text-[#625e6e]">{description}</p>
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


const PREVIEW_LESSONS = [
  { time: '16:00', title: 'Quadratic equations', who: 'Amara O.', dot: 'bg-[#a3e635]' },
  { time: '17:30', title: 'Essay structure', who: 'Leo M.', dot: 'bg-[#f59e0b]' },
  { time: '19:00', title: 'Organic chemistry', who: 'Priya S.', dot: 'bg-[#38bdf8]' },
]

/** A quiet, drawn preview of the product (a lesson card and the day's lessons). Decorative only. */
function AuthProductPreview() {
  return <div className="absolute inset-x-12 top-[12%] xl:inset-x-20">
    <div className="rounded-2xl border border-white/10 bg-white/[.06] p-5 text-white shadow-2xl backdrop-blur-sm">
      <div className="flex items-center justify-between">
        <p className="text-sm text-white/70">Today</p>
        <p className="text-xs text-white/50">3 lessons</p>
      </div>
      <div className="mt-4 rounded-xl bg-white p-4 text-[#1b1c1c]">
        <div className="flex items-center gap-3">
          <div className="flex size-11 shrink-0 flex-col items-center justify-center rounded-lg bg-[#efeefb] text-[#2e2877]">
            <span className="text-[10px] uppercase leading-none">Thu</span>
            <span className="text-base font-medium leading-tight">12</span>
          </div>
          <div className="min-w-0">
            <p className="text-xs text-[#625e6e]">Next lesson · in 25 min</p>
            <p className="truncate text-sm font-medium">Quadratic equations with Amara</p>
          </div>
          <span className="ml-auto rounded-md bg-[#2e2877] px-3 py-1.5 text-xs font-medium text-white">Join</span>
        </div>
      </div>
      <ul className="mt-3 divide-y divide-white/10">
        {PREVIEW_LESSONS.map((lesson) => <li key={lesson.time} className="flex items-center gap-3 py-2.5 text-sm">
          <span className="w-11 text-white/60">{lesson.time}</span>
          <span className={`size-2 shrink-0 rounded-full ${lesson.dot}`} />
          <span className="truncate">{lesson.title}</span>
          <span className="ml-auto text-xs text-white/50">{lesson.who}</span>
        </li>)}
      </ul>
    </div>
    <div className="ml-auto mt-4 w-64 rounded-xl border border-white/10 bg-white/[.06] p-4 text-white backdrop-blur-sm">
      <p className="text-xs text-white/60">Homework handed in</p>
      <p className="mt-1 text-2xl font-medium">18 of 21</p>
      <div className="mt-3 h-1.5 rounded-full bg-white/10"><div className="h-full w-[86%] rounded-full bg-white/70" /></div>
    </div>
  </div>
}

/**
 * Shared auth layout: a drawn product preview on the left (large screens) and the form on a
 * warm background on the right. On small screens only the form shows.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return <main className="grid min-h-screen bg-[#f7f5f2] text-[#1b1c1c] lg:grid-cols-[1.05fr_1fr]">
    <aside aria-hidden className="relative hidden overflow-hidden bg-[#1b1c1c] lg:block">
      <div className="absolute inset-0 bg-gradient-to-br from-[#2e2877] via-[#211969] to-[#1b1c1c]" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_80%_15%,rgba(255,255,255,.12),transparent_45%)]" />
      <AuthProductPreview />
      <div className="absolute inset-x-0 bottom-0 p-12 text-white">
        <p className="max-w-md text-4xl font-medium leading-[1.1] tracking-[-.02em]">Run your tutoring without the busywork.</p>
        <p className="mt-4 max-w-md text-base leading-6 text-white/80">Courses, lessons and homework in one place.</p>
      </div>
    </aside>
    <div className="flex items-center justify-center px-5 py-10 sm:px-10">
      <div className="w-full max-w-[400px]">
        <Link href="/" aria-label="Kanvise home" className="mb-8 flex w-fit items-center">
          <img src="/kanvise_logo_small_blue.png" alt="" className="h-10 w-10 object-contain" />
        </Link>
        {children}
      </div>
    </div>
  </main>
}
