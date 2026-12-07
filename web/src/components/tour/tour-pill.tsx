'use client'

import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { ProgressRing } from './progress-ring'

/** TOUR-04: always shows how far along they are, and goes back to the card. */
export function TourPill({ completed, total, onNavigate, className = '' }: { completed: number; total: number; onNavigate?: () => void; className?: string }) {
  return (
    <Link
      href="/dashboard"
      onClick={onNavigate}
      className={`flex min-h-11 items-center gap-3 rounded-dashboard-panel border border-[#dedbec] bg-[#f4f3fa] px-3 py-2.5 hover:bg-dashboard-surface-hover focus-visible:outline-2 focus-visible:outline-dashboard-focus ${className}`}
    >
      <ProgressRing completed={completed} total={total} size={28} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-dashboard-small font-medium text-dashboard-foreground">Getting started</span>
        <span className="block truncate text-dashboard-secondary text-dashboard-muted">{completed} of {total} done</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 text-dashboard-muted" />
    </Link>
  )
}
